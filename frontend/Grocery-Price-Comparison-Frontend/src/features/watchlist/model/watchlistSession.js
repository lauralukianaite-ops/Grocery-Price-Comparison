import { createStore } from "zustand/vanilla";
import { classifyApiError, isTransientApiError } from "../../../shared/api/apiErrors.js";
import {
  addWatchlistItem, deleteWatchlistItem, getWatchlist, updateWatchlistItem,
} from "../api/watchlistApi.js";
import { indexWatches, positiveId } from "./watchlistOffers.js";
import { parseTargetPrice, snapshotWatch } from "./watchlistPrices.js";
import { canSaveTarget, createAlertSettings } from "./alertSettings.js";
import { createWatchlistAlerts } from "./watchlistAlerts.js";

const idle = { loading: false, error: null };
export const watchKey = (itemId, storeId) => `${positiveId(itemId)}:${positiveId(storeId)}`;

function validTarget(targetPrice) {
  return targetPrice === null ||
    (Number.isFinite(targetPrice) && !parseTargetPrice(String(targetPrice)).error);
}

function initialState(invalidated = false) {
  return { watches: undefined, byItem: undefined, required: idle, optional: idle, mutations: new Map(), invalidated };
}

// Abort the wait even if a token lookup has not settled. The account sender
// checks this signal again before dispatching the HTTP request.
async function send(connection, mode, request, operation) {
  const signal = AbortSignal.any([connection.controller.signal, AbortSignal.timeout(30_000)]);
  signal.throwIfAborted();
  let onAbort;
  const aborted = new Promise((_, reject) => {
    onAbort = () => reject(signal.reason);
    signal.addEventListener("abort", onAbort, { once: true });
  });
  try {
    return await Promise.race([connection[mode](request, signal, operation), aborted]);
  } catch (error) {
    // The account guard rejects a changed identity with AbortError while the
    // request is still live. Navigation and disposal abort our signal instead.
    if (error?.name === "AbortError" && !signal.aborted) connection.invalidate();
    throw error;
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}

export function createWatchlistSession(subject) {
  const store = createStore(() => initialState());
  const observers = { required: 0, optional: 0 };
  let connection;
  const alertSettings = createAlertSettings(() => connection, send);
  const alerts = createWatchlistAlerts(() => connection, send);
  let generation = 0;
  let sequence = 0;
  let lastApplied = 0;
  let listExpires = 0;
  let midnightTimer;

  function applyWatches(watches, mutations) {
    const previous = store.getState().watches;
    if (previous?.length) {
      const currentIds = new Set(watches.map((watch) => watch.id));
      const removed = previous.filter((watch) => !currentIds.has(watch.id));
      if (removed.length) alerts.removeWatches(removed.map((watch) => watch.id));
    }
    store.setState({ watches, byItem: indexWatches(watches), mutations });
  }

  function refresh(mode) {
    const owner = connection;
    if (!owner) return;
    const pending = owner.reads[mode];
    if (pending && pending.order >= lastApplied && Date.now() < pending.expires) return pending.promise;

    const order = ++sequence;
    const requestedAt = Date.now();
    const expires = new Date(requestedAt).setUTCHours(24, 0, 0, 0);
    const active = () => connection === owner && owner.reads[mode]?.order === order;
    store.setState({ [mode]: { loading: true, error: null } });
    const read = send(owner, mode, getWatchlist, "watchlist-read")
      .then((rows) => {
        if (!active() || order < lastApplied) return;
        const watches = rows.map((row) => snapshotWatch(row, requestedAt));
        lastApplied = order;
        listExpires = expires;
        const mutations = new Map(store.getState().mutations);
        for (const [key, mutation] of mutations) {
          if (mutation.status === "unconfirmed") mutations.delete(key);
        }
        if (mode === "required" && store.getState().optional.error) store.setState({ optional: idle });
        applyWatches(watches, mutations);
      })
      .catch((error) => {
        if (!active() || order < lastApplied || error.name === "AbortError") return;
        store.setState({ [mode]: { loading: false, error } });
      })
      .finally(() => {
        if (!active()) return;
        delete owner.reads[mode];
        if (store.getState()[mode].loading) store.setState({ [mode]: idle });
      });
    owner.reads[mode] = { order, expires, promise: read };
    return read;
  }

  function refreshVisible() {
    if (observers.required) return refresh("required");
    if (observers.optional) return refresh("optional");
  }

  function refreshExpired() {
    if (!document.hidden && Date.now() >= listExpires) refreshVisible();
  }

  function scheduleMidnight() {
    const next = new Date(Date.now());
    next.setUTCHours(24, 0, 0, 0);
    midnightTimer = setTimeout(() => {
      refreshExpired();
      scheduleMidnight();
    }, next.getTime() - Date.now());
  }

  function observe(mode) {
    if (!subject) return;
    if (!observers.required && !observers.optional) {
      scheduleMidnight();
      document.addEventListener("visibilitychange", refreshExpired);
    }
    observers[mode]++;
    if (observers[mode] === 1) {
      // Child layout effects can run before the owner has connected its senders.
      queueMicrotask(() => {
        if (!observers[mode]) return;
        if (mode === "required" || !store.getState().watches) refresh(mode);
        else refreshExpired();
      });
    }
    return () => {
      observers[mode]--;
      if (!observers.required && !observers.optional) {
        clearTimeout(midnightTimer);
        document.removeEventListener("visibilitychange", refreshExpired);
      }
    };
  }

  function connect(senders) {
    if (!subject || store.getState().invalidated) return;
    const owner = { ...senders, controller: new AbortController(), reads: {}, invalidate: () => reset(true) };
    connection = owner;
    alertSettings.reconnect();
    alerts.reconnect();
    for (const mode of ["required", "optional"]) {
      if (store.getState()[mode].loading) {
        if (observers[mode]) refresh(mode);
        else store.setState({ [mode]: idle });
      }
    }
    return () => {
      connection = undefined;
      owner.controller.abort();
    };
  }

  function reset(invalidated) {
    generation++;
    connection?.controller.abort();
    connection = undefined;
    alertSettings.dispose();
    alerts.dispose();
    listExpires = 0;
    store.setState(initialState(invalidated), true);
  }

  function verifySubject(currentSubject) {
    const invalidated = currentSubject !== subject;
    if (invalidated !== store.getState().invalidated) reset(invalidated);
  }

  function setMutation(key, result) {
    const mutations = new Map(store.getState().mutations);
    if (result) mutations.set(key, result);
    else mutations.delete(key);
    store.setState({ mutations });
    return result;
  }

  function applyMutation(key, saved, watchId) {
    const { watches, mutations } = store.getState();
    const position = watches.findIndex((row) => watchKey(row.itemId, row.storeId) === key);
    // A refresh may have loaded a new watch for this pair while DELETE was in flight.
    if (!saved && watches[position]?.id !== watchId) {
      setMutation(key, null);
      return;
    }
    const rows = watches.slice();
    if (position === -1) {
      if (saved) rows.unshift(saved);
    } else if (saved) {
      rows[position] = saved;
    } else {
      rows.splice(position, 1);
    }
    const next = new Map(mutations);
    next.delete(key);
    lastApplied = ++sequence;
    applyWatches(rows, next);
  }

  async function reconcile(action, item, key, error) {
    // A GET started before the uncertain write cannot unlock this pair.
    const account = generation;
    lastApplied = ++sequence;
    setMutation(key, { action, status: "unconfirmed", error });
    await refresh(observers.required ? "required" : "optional");
    if (generation !== account) return { status: "cancelled" };
    const { mutations, byItem } = store.getState();
    if (mutations.has(key)) return { status: "unconfirmed", error };
    const watch = byItem.get(item.itemId)?.get(item.storeId);
    const matches = action === "remove"
      ? watch?.id !== item.id
      : (action === "add" || watch?.id === item.id) && watch?.targetPrice === item.targetPrice;
    return matches ? { status: "success", watch } : { status: "error", error };
  }

  async function mutate(action, item, request) {
    const owner = connection;
    const account = generation;
    const key = watchKey(item.itemId, item.storeId);
    const { byItem, mutations } = store.getState();
    if (!owner || !byItem) return { status: "unavailable" };
    const previous = mutations.get(key);
    if (previous?.status === "pending" || previous?.status === "unconfirmed") return previous;
    const existing = byItem.get(item.itemId)?.get(item.storeId);
    if (action === "add" ? existing : !existing || existing.id !== item.id) {
      return { status: "conflict", watch: existing };
    }
    if (action !== "remove" && item.targetPrice !== null && !canSaveTarget(alertSettings.store.getState())) {
      return { status: "settings-unavailable" };
    }

    let dispatched = false;
    const requestedAt = Date.now();
    setMutation(key, { action, status: "pending" });
    try {
      const result = await send(owner, "required", (options) => {
        dispatched = true;
        return request(options);
      }, `watchlist-${action}`);
      if (generation !== account) return { status: "cancelled" };
      owner.controller.signal.throwIfAborted();
      if (action !== "remove" && (!positiveId(result?.id) || result.itemId !== item.itemId ||
          result.storeId !== item.storeId || (existing && result.id !== existing.id))) {
        return reconcile(action, item, key, new TypeError("Invalid watchlist response"));
      }
      const saved = action === "remove" ? null : snapshotWatch(result, requestedAt);
      applyMutation(key, saved, item.id);
      return { status: "success", watch: saved };
    } catch (error) {
      if (generation !== account) return { status: "cancelled" };
      const kind = classifyApiError(error);
      const uncertain = dispatched && (kind === "cancelled" || kind === "invalid-response" || isTransientApiError(kind));
      if (uncertain) return reconcile(action, item, key, error);
      if (kind === "cancelled") {
        setMutation(key, null);
        return { status: "cancelled" };
      }
      if (error.status === 404 || (action === "add" && error.status === 400)) {
        lastApplied = ++sequence;
        refresh(observers.required ? "required" : "optional");
      }
      return setMutation(key, { action, status: "error", error });
    }
  }

  async function add({ itemId, storeId, targetPrice = null }) {
    const item = { itemId: positiveId(itemId), storeId: positiveId(storeId), targetPrice };
    if (!item.itemId || !item.storeId || !validTarget(targetPrice)) return { status: "invalid" };
    return mutate("add", item, (options) => addWatchlistItem(item, options));
  }

  async function update(watch, targetPrice) {
    if (!validTarget(targetPrice)) return { status: "invalid" };
    return mutate("update", { ...watch, targetPrice }, (options) => updateWatchlistItem(watch.id, targetPrice, options));
  }

  return {
    subject, store, connect, dispose: () => reset(false), verifySubject, observe, alertSettings, alerts,
    refresh: { optional: () => refresh("optional"), required: () => refresh("required") },
    add, update,
    clearTarget: (watch) => update(watch, null),
    remove: (watch) => mutate("remove", watch, (options) => deleteWatchlistItem(watch.id, options)),
  };
}

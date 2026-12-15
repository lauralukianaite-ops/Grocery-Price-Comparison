import { createStore } from "zustand/vanilla";
import { classifyApiError, isTransientApiError } from "../../../shared/api/apiErrors.js";
import { getAlerts, markAlertRead, markAllAlertsRead } from "../api/watchlistApi.js";
import { positiveId } from "./watchlistOffers.js";

const STALE_AFTER_MS = 5 * 60_000;
const initialState = {
  alerts: undefined, unreadCount: null, refreshedAt: null, loading: false, errors: {},
  pending: null, mutationError: null, unconfirmed: false,
};

function validAlert(row) {
  return Number.isInteger(row?.id) && positiveId(row.id) &&
    Number.isInteger(row.watchlistItemId) && positiveId(row.watchlistItemId) &&
    typeof row.isRead === "boolean";
}

function history(alerts) {
  const unreadCount = alerts.reduce((count, alert) => count + Number(!alert.isRead), 0);
  return { alerts, unreadCount };
}

export function createWatchlistAlerts(getConnection, send) {
  const store = createStore(() => initialState);
  const observers = { required: 0, optional: 0 };
  const reads = new Map();
  const deletedWatches = new Set();
  let generation = 0;

  function refresh(mode) {
    const owner = getConnection();
    if (!owner) return;
    if (reads.has(mode)) return reads.get(mode);

    const active = () => owner === getConnection() && reads.get(mode) === read;
    store.setState(({ errors }) => ({ loading: true, errors: { ...errors, [mode]: null } }));
    const read = send(owner, mode, getAlerts, "watchlist-alerts-read")
      .then((rows) => {
        if (!active()) return;
        if (!Array.isArray(rows) || !rows.every(validAlert)) {
          throw new TypeError("Invalid watchlist alerts response");
        }
        // Keep the server's newest-first order and the original event amounts.
        const alerts = rows.filter((row) => !deletedWatches.has(row.watchlistItemId));
        if (mode === "required") reads.delete("optional");
        store.setState({
          ...history(alerts), refreshedAt: Date.now(), errors: {}, unconfirmed: false, mutationError: null,
        });
      })
      .catch((error) => {
        if (!active() || error.name === "AbortError") return;
        store.setState(({ errors }) => ({ errors: { ...errors, [mode]: error } }));
      })
      .finally(() => {
        if (reads.get(mode) !== read) return;
        reads.delete(mode);
        store.setState({ loading: reads.size > 0 });
      });
    reads.set(mode, read);
    return read;
  }

  function refreshCurrent() {
    return refresh(observers.required ? "required" : "optional");
  }

  function refreshIfStale() {
    const { refreshedAt, unconfirmed } = store.getState();
    if (!document.hidden && (unconfirmed || refreshedAt === null || Date.now() - refreshedAt >= STALE_AFTER_MS)) {
      refreshCurrent();
    }
  }

  function observe(mode) {
    if (!observers.required && !observers.optional) {
      document.addEventListener("visibilitychange", refreshIfStale);
      window.addEventListener("focus", refreshIfStale);
    }
    observers[mode]++;
    if (observers[mode] === 1) {
      queueMicrotask(() => {
        if (!observers[mode]) return;
        if (mode === "required") refresh(mode);
        else if (!observers.required) refreshIfStale();
      });
    }
    return () => {
      observers[mode]--;
      if (!observers.required && !observers.optional) {
        document.removeEventListener("visibilitychange", refreshIfStale);
        window.removeEventListener("focus", refreshIfStale);
      }
    };
  }

  function reconnect() {
    if (!reads.size) return;
    reads.clear();
    if (observers.required || observers.optional) refreshCurrent();
    else store.setState({ loading: false });
  }

  function removeWatches(ids) {
    // A GET started before the deletion may still contain the cascaded events.
    for (const id of ids) deletedWatches.add(id);
    const { alerts } = store.getState();
    if (alerts) store.setState(history(alerts.filter((alert) => !deletedWatches.has(alert.watchlistItemId))));
  }

  async function markRead(alertId) {
    const owner = getConnection();
    const { alerts, pending, unconfirmed } = store.getState();
    if (!owner || !alerts) return { status: "unavailable" };
    if (pending) return { status: "pending" };
    if (unconfirmed) return { status: "unconfirmed" };
    const all = alertId === null;
    const ids = new Set(alerts.filter((alert) => !alert.isRead && (all || alert.id === alertId))
      .map((alert) => alert.id));
    if (!ids.size) return { status: "unchanged" };

    const account = generation;
    let dispatched = false;
    store.setState({ pending: { all, alertId }, mutationError: null });
    try {
      await send(owner, "required", (options) => {
        dispatched = true;
        return all ? markAllAlertsRead(options) : markAlertRead(alertId, options);
      }, all ? "watchlist-read-all-alerts" : "watchlist-read-alert");
      if (account !== generation) return { status: "cancelled" };
      owner.controller.signal.throwIfAborted();
      // Only confirm the rows targeted at dispatch. New arrivals may still be unread.
      const current = store.getState().alerts;
      const updated = current.map((alert) => ids.has(alert.id) ? { ...alert, isRead: true } : alert);
      const reload = all || reads.size > 0;
      reads.clear();
      store.setState({ ...history(updated), pending: null, loading: false });
      if (reload) refreshCurrent();
      return { status: "success" };
    } catch (error) {
      if (account !== generation) return { status: "cancelled" };
      const kind = classifyApiError(error);
      if (dispatched && (kind === "cancelled" || kind === "invalid-response" || isTransientApiError(kind))) {
        // Verify a lost response with a new GET. Replaying a bulk PUT could
        // mark previously unseen alerts as read.
        reads.clear();
        store.setState({ pending: null, unconfirmed: true });
        await refreshCurrent();
        if (account !== generation) return { status: "cancelled" };
        const state = store.getState();
        if (state.unconfirmed) return { status: "unconfirmed", error };
        if (!state.alerts.some((alert) => ids.has(alert.id) && !alert.isRead)) return { status: "success" };
      } else if (kind === "cancelled") {
        store.setState({ pending: null });
        return { status: "cancelled" };
      }
      store.setState({ pending: null, mutationError: error });
      if (error.status === 404) {
        reads.clear();
        refreshCurrent();
      }
      return { status: "error", error };
    }
  }

  function dispose() {
    generation++;
    reads.clear();
    deletedWatches.clear();
    store.setState(initialState, true);
  }

  return {
    store, observe, reconnect, dispose, removeWatches,
    refresh: { optional: () => refresh("optional"), required: () => refresh("required") },
    markRead: (id) => positiveId(id) ? markRead(Number(id)) : Promise.resolve({ status: "invalid" }),
    markAllRead: () => markRead(null),
  };
}

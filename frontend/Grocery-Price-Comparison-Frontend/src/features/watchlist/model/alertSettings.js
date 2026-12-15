import { createStore } from "zustand/vanilla";
import { classifyApiError, isTransientApiError } from "../../../shared/api/apiErrors.js";
import { getAlertSettings, saveAlertSettings } from "../api/watchlistApi.js";

function flags(value) {
  const { emailAlertsEnabled, inAppAlertsEnabled } = value ?? {};
  if (typeof emailAlertsEnabled !== "boolean" || typeof inAppAlertsEnabled !== "boolean") return null;
  return { emailAlertsEnabled, inAppAlertsEnabled };
}

function sameSettings(a, b) {
  return a.emailAlertsEnabled === b.emailAlertsEnabled && a.inAppAlertsEnabled === b.inAppAlertsEnabled;
}

const initialState = {
  settings: null, loading: false, errors: {},
  saving: false, saveError: null, unconfirmed: false,
};

// A confirmed pair of false flags still permits a target. A failed refresh
// keeps the last values visible, but they cannot authorize a new target.
export function canSaveTarget(state) {
  return Boolean(state.settings && !state.loading && !state.errors.required && !state.errors.optional &&
    !state.saving && !state.unconfirmed);
}

export function createAlertSettings(getConnection, send) {
  const store = createStore(() => initialState);
  const observers = { required: 0, optional: 0 };
  const reads = new Map();
  let generation = 0;

  function refresh(mode) {
    const owner = getConnection();
    if (!owner || store.getState().saving) return;
    if (reads.has(mode)) return reads.get(mode);

    const active = () => owner === getConnection() && reads.get(mode) === read;
    store.setState(({ errors }) => ({ loading: true, errors: { ...errors, [mode]: null } }));
    const read = send(owner, mode, getAlertSettings, "watchlist-settings-read")
      .then((response) => {
        if (!active()) return;
        const settings = flags(response);
        if (!settings) throw new TypeError("Invalid alert settings response");
        // A confirmed account read supersedes any public preview still in flight.
        if (mode === "required") reads.delete("optional");
        store.setState({ settings, errors: {}, unconfirmed: false, saveError: null });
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

  function observe(mode) {
    observers[mode]++;
    if (observers[mode] === 1) {
      queueMicrotask(() => {
        if (observers[mode]) refresh(mode);
      });
    }
    return () => { observers[mode]--; };
  }

  function reconnect() {
    const interrupted = [...reads.keys()];
    reads.clear();
    for (const mode of interrupted) {
      if (observers[mode]) refresh(mode);
    }
    if (interrupted.length && !reads.size) store.setState({ loading: false });
  }

  async function save(input) {
    const owner = getConnection();
    const state = store.getState();
    if (state.saving) return { status: "pending" };
    if (state.unconfirmed) return { status: "unconfirmed" };
    if (!owner || !canSaveTarget(state)) return { status: "unavailable" };
    const next = flags(input);
    if (!next) return { status: "invalid" };
    if (sameSettings(next, state.settings)) return { status: "unchanged" };

    const account = generation;
    let dispatched = false;
    store.setState({ saving: true, saveError: null });
    try {
      await send(owner, "required", (options) => {
        dispatched = true;
        return saveAlertSettings(next, options);
      }, "watchlist-settings-save");
      if (account !== generation) return { status: "cancelled" };
      owner.controller.signal.throwIfAborted();
      store.setState({ settings: next, saving: false });
      return { status: "success", settings: next };
    } catch (error) {
      if (account !== generation) return { status: "cancelled" };
      const kind = classifyApiError(error);
      if (dispatched && (kind === "cancelled" || kind === "invalid-response" || isTransientApiError(kind))) {
        // A lost 204 may mean both flags changed. Verify without replaying the PUT.
        store.setState({ saving: false, unconfirmed: true });
        await refresh(observers.required ? "required" : "optional");
        if (account !== generation) return { status: "cancelled" };
        const current = store.getState();
        if (current.unconfirmed) return { status: "unconfirmed", error };
        if (sameSettings(next, current.settings)) return { status: "success", settings: next };
      }
      if (kind === "cancelled") {
        store.setState({ saving: false });
        return { status: "cancelled" };
      }
      store.setState({ saving: false, saveError: error });
      return { status: "error", error };
    }
  }

  function dispose() {
    generation++;
    reads.clear();
    store.setState(initialState, true);
  }

  return {
    store, observe, reconnect, dispose, save,
    refresh: { optional: () => refresh("optional"), required: () => refresh("required") },
  };
}

import { createContext, useContext, useLayoutEffect, useMemo } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import { useStore } from "zustand";
import { isAccountConfigured } from "../../account/authConfig.js";
import { useAccountApi } from "../../account/useAccountApi.js";
import { canSaveTarget } from "./alertSettings.js";
import { createWatchlistSession, watchKey } from "./watchlistSession.js";

export const WatchlistContext = createContext(null);

// Mount once above navigation and the outlet. Route changes replace the sender,
// while a different account gets a completely separate store on its first render.
export function useWatchlistSession() {
  const { isAuthenticated, isLoading, user } = useAuth0();
  const subject = isAccountConfigured && !isLoading && isAuthenticated ? user?.sub : null;
  const session = useMemo(() => createWatchlistSession(subject), [subject]);
  const required = useAccountApi();
  const optional = useAccountApi({ optional: true });

  useLayoutEffect(() => () => session.dispose(), [session]);
  useLayoutEffect(() => session.connect({ required, optional }), [session, required, optional]);
  return session;
}

export function useWatchlist({ optional = false } = {}) {
  const session = useContext(WatchlistContext);
  const mode = optional ? "optional" : "required";
  const state = useStore(session.store);
  // Remove departing subscribers before the shell reconnects its route-bound sender.
  useLayoutEffect(() => session.observe(mode), [session, mode]);

  const { loading, error } = state[mode];
  return {
    subject: session.subject,
    watches: state.watches,
    byItem: state.byItem,
    isLoading: Boolean(session.subject && !state.watches && !error),
    isRefreshing: loading && Boolean(state.watches),
    error,
    refresh: session.refresh[mode],
    mutationFor: (itemId, storeId) => state.mutations.get(watchKey(itemId, storeId)),
    add: session.add,
    update: session.update,
    clearTarget: session.clearTarget,
    remove: session.remove,
  };
}

export function useAlertSettings({ optional = false } = {}) {
  const { subject, alertSettings } = useContext(WatchlistContext);
  const mode = optional ? "optional" : "required";
  const state = useStore(alertSettings.store);
  const error = state.errors[mode];
  useLayoutEffect(() => {
    if (subject) return alertSettings.observe(mode);
  }, [alertSettings, subject, mode]);

  return {
    subject,
    settings: state.settings,
    isLoading: Boolean(subject && !state.settings && !error),
    isRefreshing: state.loading && Boolean(state.settings),
    error,
    isSaving: state.saving,
    saveError: state.saveError,
    unconfirmed: state.unconfirmed,
    canSaveTarget: canSaveTarget(state),
    refresh: alertSettings.refresh[mode],
    save: alertSettings.save,
  };
}

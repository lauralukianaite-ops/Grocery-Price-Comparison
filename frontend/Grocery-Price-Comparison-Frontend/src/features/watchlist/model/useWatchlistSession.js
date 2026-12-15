import { createContext, useContext, useLayoutEffect, useMemo } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import { useStore } from "zustand";
import { isAccountConfigured } from "../../account/authConfig.js";
import { useAccountApi } from "../../account/useAccountApi.js";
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

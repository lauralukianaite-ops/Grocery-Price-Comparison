import { useEffect, useState } from "react";
import { useWatchlist } from "../model/useWatchlistSession";

// Keep feedback local to this editor. The session owns the write and any read-back.
export function useWatchChange(watch, onClose, optional = false) {
  const list = useWatchlist({ optional });
  const [attempt, setAttempt] = useState(null);
  const current = watch && list.byItem?.get(watch.itemId)?.get(watch.storeId);
  const mutation = watch && list.mutationFor(watch.itemId, watch.storeId);
  const missing = watch?.id != null && (current?.id !== watch.id || attempt?.error?.status === 404);
  const duplicate = !watch?.id && current;
  const unconfirmed = mutation?.status === "unconfirmed";
  const pending = mutation?.status === "pending" || (unconfirmed && list.isRefreshing);

  async function submit(action, targetPrice) {
    if (!watch || pending || missing || unconfirmed || duplicate) return;
    setAttempt(null);
    let result;
    if (action === "add") {
      result = await list.add({ itemId: watch.itemId, storeId: watch.storeId, targetPrice });
    } else if (action === "remove") {
      result = await list.remove(watch);
    } else {
      result = targetPrice === null ? await list.clearTarget(watch) : await list.update(watch, targetPrice);
    }
    const message = action === "remove" ? "Removed from watchlist."
      : action === "add" ? `Now watching at ${watch.storeName}.`
      : `Target ${targetPrice === null ? "cleared" : "updated"} at ${watch.storeName}.`;
    if (result.status === "success") onClose(message, watch.storeId);
    else if (result.status !== "cancelled") setAttempt({ ...result, action, targetPrice, message });
  }

  // A manual "Check again" can confirm a write whose original response was lost.
  useEffect(() => {
    if (attempt?.status !== "unconfirmed" || unconfirmed) return;
    if (attempt.action === "remove" ? missing : !missing && current?.targetPrice === attempt.targetPrice) {
      onClose(attempt.message, watch.storeId);
    }
  }, [attempt, current, missing, onClose, unconfirmed, watch]);

  let problem;
  if (unconfirmed) problem = "We couldn’t confirm your changes.";
  else if (missing) problem = "This item has already been removed.";
  else if (duplicate) problem = "You’re already watching this offer.";
  else if (attempt?.action === "add" && attempt.error?.status === 400 && !list.isRefreshing) {
    problem = list.error ? "Couldn’t check this offer. Refresh your watchlist." : "This offer is no longer available.";
  } else if (attempt?.error?.status === 403) problem = "You don’t have permission to change this watch.";
  else if (attempt) problem = "Couldn’t save your changes. Please try again.";

  return {
    current: missing ? watch : current, pending, missing, duplicate, problem, submit,
    refreshing: list.isRefreshing,
    retryRefresh: list.error ? list.refresh : null,
    resetAttempt: () => setAttempt(null),
    checkAgain: unconfirmed ? list.refresh : null,
  };
}

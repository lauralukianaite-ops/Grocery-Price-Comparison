import { useEffect, useState } from "react";
import { useWatchlist } from "../model/useWatchlistSession";

// Keep feedback local to this editor. The session owns the write and any read-back.
export function useWatchChange(watch, onClose, optional = false) {
  const list = useWatchlist({ optional });
  const [attempt, setAttempt] = useState(null);
  const current = list.byItem?.get(watch.itemId)?.get(watch.storeId);
  const mutation = list.mutationFor(watch.itemId, watch.storeId);
  const missing = current?.id !== watch.id || attempt?.error?.status === 404;
  const unconfirmed = mutation?.status === "unconfirmed";
  const pending = mutation?.status === "pending" || (unconfirmed && list.isRefreshing);

  async function submit(action, targetPrice) {
    if (pending || missing || unconfirmed) return;
    setAttempt(null);
    const result = action === "remove" ? await list.remove(watch)
      : targetPrice === null ? await list.clearTarget(watch) : await list.update(watch, targetPrice);
    const message = action === "remove" ? "Removed from watchlist."
      : `Target ${targetPrice === null ? "cleared" : "updated"} at ${watch.storeName}.`;
    if (result.status === "success") onClose(message);
    else if (result.status !== "cancelled") setAttempt({ ...result, action, targetPrice, message });
  }

  // A manual "Check again" can confirm a write whose original response was lost.
  useEffect(() => {
    if (attempt?.status !== "unconfirmed" || unconfirmed) return;
    if (attempt.action === "remove" ? missing : !missing && current.targetPrice === attempt.targetPrice) {
      onClose(attempt.message);
    }
  }, [attempt, current, missing, onClose, unconfirmed]);

  let problem;
  if (unconfirmed) problem = "We couldn’t confirm your changes.";
  else if (missing) problem = "This item has already been removed.";
  else if (attempt?.error?.status === 403) problem = "You don’t have permission to change this watch.";
  else if (attempt) problem = "Couldn’t save your changes. Please try again.";

  return {
    current: missing ? watch : current, pending, missing, problem, submit,
    checkAgain: unconfirmed ? list.refresh : null,
  };
}

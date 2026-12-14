import { useEffect, useRef, useState } from "react";
import { classifyApiError, isTransientApiError } from "../../shared/api/apiErrors.js";

const SAVED_BASKET_REQUEST_TIMEOUT_MS = 30_000;

export async function withSavedBasketDeadline(execute, signal, timeoutMs = SAVED_BASKET_REQUEST_TIMEOUT_MS) {
  signal.throwIfAborted();
  const timeout = new AbortController();
  const requestSignal = AbortSignal.any([signal, timeout.signal]);
  const timer = setTimeout(() => {
    timeout.abort(new DOMException("The saved basket request timed out.", "TimeoutError"));
  }, timeoutMs);
  let onAbort;
  const aborted = new Promise((_, reject) => {
    onAbort = () => reject(requestSignal.reason);
    requestSignal.addEventListener("abort", onAbort, { once: true });
  });

  try {
    const operation = Promise.resolve().then(() => {
      requestSignal.throwIfAborted();
      return execute(requestSignal);
    });
    const result = await Promise.race([operation, aborted]);
    requestSignal.throwIfAborted();
    return result;
  } finally {
    clearTimeout(timer);
    requestSignal.removeEventListener("abort", onAbort);
  }
}

// A failed token lookup never sent a write. Once dispatched, a lost response
// needs a read-back before the user can safely decide whether to try again.
export function needsBasketCheck(action, error, dispatched) {
  if (!dispatched || action === "check") return false;
  // The recalculation endpoint returns 503 when prices or distances are unavailable.
  if (action === "recalculate" && error?.status === 503) return false;
  const kind = classifyApiError(error);
  return isTransientApiError(kind) || kind === "invalid-response";
}

export function useSavedBasketRequest(request) {
  const [pendingAction, setPendingAction] = useState(null);
  const [forbidden, setForbidden] = useState({});
  const pendingRequest = useRef(null);

  useEffect(() => () => pendingRequest.current?.abort(), []);

  async function run(action, execute, onSuccess, onError) {
    if (pendingRequest.current || forbidden[action]) return;

    const controller = new AbortController();
    pendingRequest.current = controller;
    setPendingAction(action);
    let dispatched = false;
    try {
      const result = await withSavedBasketDeadline((signal) => request((options) => {
        dispatched = true;
        return execute(options);
      }, signal, action), controller.signal);
      if (!controller.signal.aborted) onSuccess(result);
    } catch (error) {
      if (controller.signal.aborted || error?.name === "AbortError") return;
      if (error?.status === 403) setForbidden((previous) => ({ ...previous, [action]: true }));
      onError(error, needsBasketCheck(action, error, dispatched));
    } finally {
      pendingRequest.current = null;
      if (!controller.signal.aborted) setPendingAction(null);
    }
  }

  return { pendingAction, forbidden, run };
}

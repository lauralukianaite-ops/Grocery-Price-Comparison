import { useEffect, useRef, useState } from "react";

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

export function useSavedBasketRequest() {
  const [pendingAction, setPendingAction] = useState(null);
  const pendingRequest = useRef(null);

  useEffect(() => () => pendingRequest.current?.abort(), []);

  async function run(action, execute, onSuccess, onError) {
    if (pendingRequest.current) return;

    const controller = new AbortController();
    pendingRequest.current = controller;
    setPendingAction(action);
    try {
      const result = await withSavedBasketDeadline(execute, controller.signal);
      if (!controller.signal.aborted) onSuccess(result);
    } catch (error) {
      if (!controller.signal.aborted) onError(error);
    } finally {
      pendingRequest.current = null;
      if (!controller.signal.aborted) setPendingAction(null);
    }
  }

  return { pendingAction, run };
}

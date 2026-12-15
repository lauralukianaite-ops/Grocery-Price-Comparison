import { useCallback, useContext, useLayoutEffect, useRef } from "react";
import { AuthRecoveryContext } from "./AuthRecoveryContext";

export function useAccountApi({ optional = false, returnTo } = {}) {
  const send = useContext(AuthRecoveryContext);
  const lifetime = useRef(null);

  // Cover form submissions without a caller signal as well as cancellable reads.
  useLayoutEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller.signal;
    return () => controller.abort();
  }, [send]);

  return useCallback(async (request, signal, operation) => {
    if (!send) throw new Error("Sign-in is unavailable in this environment.");
    const active = signal ? AbortSignal.any([signal, lifetime.current]) : lifetime.current;
    return send(request, active, { optional, returnTo, operation });
  }, [send, optional, returnTo]);
}

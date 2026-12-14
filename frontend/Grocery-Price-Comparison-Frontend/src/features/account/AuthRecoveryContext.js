import { createContext } from "react";
import { classifyApiError } from "../../shared/api/apiErrors.js";

export const AuthRecoveryContext = createContext(null);

// All account requests on the current page share one recovery attempt.
export function createAccountRequest({ subject, getAccessTokenSilently, getIdTokenClaims, onSignIn, onVerified }) {
  let redirecting = false;

  async function checkAccount(signal, allowSignedOut = false) {
    signal.throwIfAborted();
    const claims = await getIdTokenClaims();
    signal.throwIfAborted();
    // Another tab can change the SDK's shared cache before React sees the new user.
    if (!claims && allowSignedOut) return;
    if (!subject || claims?.sub !== subject) {
      throw new DOMException("The signed-in account changed.", "AbortError");
    }
  }

  return async function send(request, signal, { optional = false, returnTo, operation = "read" } = {}) {
    signal.throwIfAborted();
    let source = "silent-token";
    try {
      const token = await getAccessTokenSilently();
      signal.throwIfAborted();
      if (!token) throw Object.assign(new Error("Sign-in required."), { error: "login_required" });
      await checkAccount(signal);
      source = "api";
      const result = await request({ signal, headers: { Authorization: `Bearer ${token}` } });
      await checkAccount(signal);
      if (!optional && !redirecting) onVerified?.(operation);
      return result;
    } catch (error) {
      signal.throwIfAborted();
      const kind = classifyApiError(error, source);
      if (!optional && (kind === "unauthorized" || kind === "session-expired")) {
        // Silent renewal can fail after the SDK clears its cache. A late API
        // response, however, must still belong to the signed-in account.
        await checkAccount(signal, source === "silent-token");
        signal.throwIfAborted();
        if (!redirecting) {
          redirecting = true;
          onSignIn(returnTo, operation);
        }
      }
      throw error;
    }
  };
}

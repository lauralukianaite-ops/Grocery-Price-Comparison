import { getSignInDestination } from "./signInDestination.js";
import { APP_ROUTES } from "../../router/routes.js";

const storageKey = "pricebasket.sign-in";
const lifetimeMs = 10 * 60 * 1000;

// Only retain a new account's email during its automatic sign-in. Never store passwords or tokens.
export function createSignInRecovery(browser) {
  let memory;

  function write(value) {
    try {
      if (value) browser.sessionStorage.setItem(storageKey, JSON.stringify(value));
      else browser.sessionStorage.removeItem(storageKey);
      memory = undefined;
    } catch {
      // Storage can be readable but reject writes. Prefer this tab's latest state.
      memory = value;
    }
  }

  function read() {
    let value;
    try {
      value = memory === undefined ? JSON.parse(browser.sessionStorage.getItem(storageKey)) : memory;
    } catch {
      return null;
    }
    if (!Number.isFinite(value?.expiresAt) || value.expiresAt <= Date.now()) {
      if (value) write(null);
      return null;
    }
    return value;
  }

  function destination(state, fallback) {
    const pending = read();
    const source = state?.returnTo ? state : (pending?.phase === "pending" ? pending : null);
    const returnTo = getSignInDestination(source?.returnTo, browser.location.origin, fallback);
    return source?.reauthenticate === true
      ? { returnTo, reauthenticate: true, operation: source.operation ?? "read" }
      : { returnTo };
  }

  return {
    start(state) {
      write({ ...destination(state, APP_ROUTES.account), phase: "pending", expiresAt: Date.now() + lifetimeMs });
    },
    rememberSignup(callbackState, email) {
      const pending = read();
      if (pending?.phase === "pending") write({ ...pending, callbackState, email });
    },
    signupEmail(callbackState) {
      const pending = read();
      if (!callbackState || pending?.phase !== "pending" || pending.callbackState !== callbackState) return undefined;
      return typeof pending.email === "string" ? pending.email : undefined;
    },
    failed: (state) => destination(state, APP_ROUTES.account),
    finish(state, subject) {
      const next = destination(state, APP_ROUTES.home);
      write(next.reauthenticate ? {
        phase: "verifying", subject, returnTo: next.returnTo,
        operation: next.operation, expiresAt: Date.now() + lifetimeMs,
      } : null);
      return next.returnTo;
    },
    verifying(returnTo, subject) {
      const attempt = read();
      return attempt?.phase === "verifying" && attempt.returnTo === returnTo &&
        (!subject || attempt.subject === subject);
    },
    verified(returnTo, subject, operation) {
      const attempt = read();
      if (attempt?.phase === "verifying" && attempt.subject === subject &&
          attempt.returnTo === returnTo && attempt.operation === operation) write(null);
    },
    clear() {
      write(null);
    },
  };
}

export const signInRecovery = createSignInRecovery(globalThis);

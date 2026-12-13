import { APP_ROUTES } from "../../router/routes.js";

export function getSignInDestination(returnTo, origin, fallback = APP_ROUTES.account) {
  if (typeof returnTo !== "string" || !returnTo) return fallback;

  try {
    const destination = new URL(returnTo, origin);
    const { pathname, search, hash } = destination;
    if (destination.origin !== origin || !pathname.startsWith("/") || pathname.startsWith("//")) {
      return fallback;
    }

    const route = decodeURI(pathname).replace(/\/+$/, "").toLowerCase();
    if (route === APP_ROUTES.signIn) return fallback;

    return pathname + search + hash;
  } catch {
    return fallback;
  }
}

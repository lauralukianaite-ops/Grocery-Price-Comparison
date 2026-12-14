// Pass the operation that failed so a credential rejection cannot start session recovery.
/** @param {"api" | "silent-token" | "sign-in"} [source] */
export function classifyApiError(error, source = "api") {
  if (error?.name === "AbortError") return "cancelled";
  if (error?.name === "TimeoutError") return "timeout";

  const status = error?.status;
  if (source === "api" && Number.isInteger(status)) {
    if (status === 401) return "unauthorized";
    if (status === 403) return "forbidden";
    if (status >= 400 && status < 500) return "client";
    if (status >= 500 && status < 600) return "server";
    if (status >= 200 && status < 300) return "invalid-response";
  }

  const code = error?.error ?? error?.code;
  if (code === "timeout") return "timeout";
  if (code === "network_error" || error instanceof TypeError) return "network";
  if (source === "sign-in") return "sign-in";
  if (code === "login_required" || code === "missing_refresh_token" ||
      (source === "silent-token" && code === "invalid_grant")) {
    return "session-expired";
  }
  return "unknown";
}

export function isTransientApiError(kind) {
  return kind === "server" || kind === "network" || kind === "timeout";
}

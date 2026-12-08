const env = import.meta.env ?? {};
const apiBaseUrl = env.VITE_TESTING_MODE === "true"
  ? env.VITE_LOCAL_API_URL
  : env.VITE_PRODUCTION_API_URL;

function getApiUrl(path) {
  const baseUrl = apiBaseUrl?.trim();
  if (!baseUrl) {
    throw new Error("The API URL is not configured.");
  }

  return `${baseUrl.replace(/\/$/, "")}${path}`;
}

async function request(path, options) {
  const response = await fetch(getApiUrl(path), options);

  if (!response.ok) {
    const body = await response.text();
    let details;
    try {
      details = JSON.parse(body);
    } catch {
      details = body;
    }
    const message = Array.isArray(details)
      ? details.join(" ")
      : typeof details === "string"
        ? details
        : Object.values(details?.errors ?? {}).flat().join(" ") || details?.detail || details?.title;
    throw new Error(message || details?.message || `Request failed (${response.status}).`);
  }

  if (response.status === 204) {
    return null;
  }

  return response.json();
}

export function get(path, options = {}) {
  return request(path, options);
}

export function put(path, body, options = {}) {
  return request(path, {
    ...options,
    method: "PUT",
    headers: { ...options.headers, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

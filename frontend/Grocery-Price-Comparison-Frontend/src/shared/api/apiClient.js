import { classifyApiError } from "./apiErrors.js";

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

function getMediaType(response) {
  return response.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
}

function readErrorBody(response) {
  return response.json().catch((error) => {
    const kind = classifyApiError(error);
    if (kind === "cancelled" || kind === "timeout") throw error;
    return null;
  });
}

async function readValidationMessage(response) {
  const mediaType = getMediaType(response);
  if (mediaType !== "application/json" && mediaType !== "application/problem+json") {
    return "";
  }

  const body = await readErrorBody(response);
  const messages = Array.isArray(body)
    ? body
    : Object.values(body?.errors ?? {}).filter(Array.isArray).flat();

  return messages
    .filter((message) => typeof message === "string")
    .map((message) => message.trim())
    .filter(Boolean)
    .join(" ");
}

export async function readApiResponse(response) {
  if (!response.ok) {
    const message = response.status === 400 ? await readValidationMessage(response) : "";
    const error = new Error(message || `Request failed (${response.status}).`);
    error.status = response.status;
    if (response.status === 503 && getMediaType(response) === "application/problem+json") {
      const problem = await readErrorBody(response);
      if (typeof problem?.type === "string") error.problemType = problem.type;
    }
    throw error;
  }

  if (response.status === 204) {
    return null;
  }

  try {
    return await response.json();
  } catch (error) {
    // A write may have succeeded even if its response body could not be read.
    error.status = response.status;
    throw error;
  }
}

async function request(path, options) {
  const response = await fetch(getApiUrl(path), options);
  return readApiResponse(response);
}

export function get(path, options = {}) {
  return request(path, options);
}

export function put(path, body, options = {}) {
  return sendJson(path, "PUT", body, options);
}

export function post(path, body, options = {}) {
  return sendJson(path, "POST", body, options);
}

export function remove(path, options = {}) {
  return request(path, { ...options, method: "DELETE" });
}

function sendJson(path, method, body, options) {
  return request(path, {
    ...options,
    method,
    headers: { ...options.headers, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

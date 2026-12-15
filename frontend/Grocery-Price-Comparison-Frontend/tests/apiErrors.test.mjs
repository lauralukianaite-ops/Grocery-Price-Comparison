import assert from "node:assert/strict";
import test from "node:test";
import { readApiResponse } from "../src/shared/api/apiClient.js";
import { classifyApiError } from "../src/shared/api/apiErrors.js";

test("HTTP classification depends on status regardless of the error body", async () => {
  const cases = [
    [400, "client"], [401, "unauthorized"], [403, "forbidden"], [404, "client"],
    [422, "client"], [500, "server"], [503, "server"], [599, "server"],
  ];
  for (const [status, kind] of cases) {
    for (const response of [
      new Response(null, { status }),
      new Response("Temporarily unavailable", { status }),
      Response.json({ error: "login_required" }, { status }),
      Response.json({ status: 401 }, { status, headers: { "Content-Type": "application/problem+json" } }),
    ]) {
      await assert.rejects(readApiResponse(response), (error) =>
        error.status === status && classifyApiError(error) === kind);
    }
  }
});

test("validation messages and the basket readiness problem type survive classification", async () => {
  const problem = { headers: { "Content-Type": "application/problem+json; charset=utf-8" } };
  const messages = ["Choose a starting point.", "Enter a distance."];
  for (const response of [
    Response.json(messages, { status: 400 }),
    Response.json({ errors: { travel: messages } }, { ...problem, status: 400 }),
  ]) {
    await assert.rejects(readApiResponse(response), { status: 400, message: messages.join(" ") });
  }
  const type = "urn:pricebasket:basket-catalog-unavailable";
  await assert.rejects(readApiResponse(Response.json({ type }, { ...problem, status: 503 })),
    { status: 503, problemType: type });
});

test("a broken response after creation retains the successful HTTP status", async () => {
  await assert.rejects(readApiResponse(new Response('{"id":', { status: 201 })), (error) =>
    error.status === 201 && classifyApiError(error) === "invalid-response");
  assert.deepEqual(await readApiResponse(Response.json({ id: 1 })), { id: 1 });
  assert.equal(await readApiResponse(new Response(null, { status: 204 })), null);
});

test("silent renewal failures and rejected sign-in credentials have separate outcomes", () => {
  for (const error of ["login_required", "missing_refresh_token", "invalid_grant"]) {
    assert.equal(classifyApiError({ error }, "silent-token"), "session-expired");
  }
  assert.equal(classifyApiError({ error: "invalid_grant" }), "unknown");
  assert.equal(classifyApiError({ code: "invalid_grant", status: 401 }, "sign-in"), "sign-in");
  assert.equal(classifyApiError({ error: "access_denied" }, "silent-token"), "unknown");
});

test("cancellation, timeouts and network failures remain distinct", () => {
  assert.equal(classifyApiError(new DOMException("Cancelled", "AbortError")), "cancelled");
  assert.equal(classifyApiError(new DOMException("Timed out", "TimeoutError")), "timeout");
  assert.equal(classifyApiError({ error: "timeout" }, "silent-token"), "timeout");
  assert.equal(classifyApiError({ error: "network_error" }, "silent-token"), "network");
  assert.equal(classifyApiError(new TypeError("Failed to fetch")), "network");
  assert.equal(classifyApiError(new Error("Request failed (401).")), "unknown");
});

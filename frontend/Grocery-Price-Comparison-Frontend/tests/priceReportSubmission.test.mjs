import assert from "node:assert/strict";
import test from "node:test";
import {
  getPriceReportSubmissionError,
  InvalidReportedPriceError,
  parseReportedPrice,
} from "../src/features/price-reports/model/priceReportSubmission.js";

test("reported prices accept whole euros, commas, periods and both limits", () => {
  for (const [input, price] of [
    ["0,01", 0.01], ["0.29", 0.29], [1.15, 1.15], ["2,89", 2.89],
    [" 2.5 ", 2.5], ["3,1", 3.1], ["42", 42], ["1000.00", 1000],
  ]) {
    assert.equal(parseReportedPrice(input), price, String(input));
  }
});

test("reported prices reject malformed, fractional-cent and out-of-range values without rounding", () => {
  for (const input of [
    "", " ", null, undefined, true, [2], NaN, Infinity, "0,00", "-1", "1000,01",
    "0.001", 1.235, "1e2", "2.89abc", "1,2.3", "1,000", "1 000", "2.",
  ]) {
    assert.equal(parseReportedPrice(input), null, String(input));
  }
});

test("submission messages explain price, account, store and duplicate errors", () => {
  const invalid = getPriceReportSubmissionError(new InvalidReportedPriceError());
  assert.match(invalid, /€0\.01.*€1,000/);
  assert.equal(getPriceReportSubmissionError({ status: 400 }), invalid);
  assert.match(getPriceReportSubmissionError({ status: 401 }), /Sign in/);
  assert.match(getPriceReportSubmissionError({ error: "login_required" }), /Sign in/);
  assert.match(getPriceReportSubmissionError({ error: "missing_refresh_token" }), /Sign in/);
  assert.match(getPriceReportSubmissionError({ error: "interaction_required" }), /Sign in/);
  assert.match(getPriceReportSubmissionError({ status: 403 }), /account cannot/);
  assert.match(getPriceReportSubmissionError({ status: 404 }), /unavailable.*store/);
  assert.match(getPriceReportSubmissionError({ status: 409 }), /already reported.*store today/);
  assert.match(getPriceReportSubmissionError({ status: 500 }), /try again later/);
});

test("cancellation stays silent and an uncertain submission prompts a check before retrying", () => {
  assert.equal(getPriceReportSubmissionError({ name: "AbortError" }), null);
  for (const error of [{ name: "TimeoutError" }, new TypeError("Failed to fetch")]) {
    assert.match(getPriceReportSubmissionError(error), /Check recent reports/);
  }
});

const invalidPriceMessage = "Enter a price from €0.01 to €1,000 with up to two decimal places.";

export class InvalidReportedPriceError extends Error {
  constructor() {
    super(invalidPriceMessage);
  }
}

export function parseReportedPrice(value) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const match = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(String(value).trim());
  if (!match) return null;

  // Build cents from digits so prices like 1.15 never fail a floating-point integer check.
  const [, euros, fraction = ""] = match;
  const cents = Number(euros) * 100 + Number(fraction.padEnd(2, "0"));
  return cents >= 1 && cents <= 100_000 ? cents / 100 : null;
}

export function needsReportSignIn(error) {
  return error?.status === 401 || ["login_required", "missing_refresh_token", "interaction_required"].includes(error?.error);
}

export function getPriceReportSubmissionError(error) {
  if (error?.name === "AbortError") return null;
  if (error instanceof InvalidReportedPriceError || error?.status === 400) return invalidPriceMessage;
  if (needsReportSignIn(error)) return "Sign in to report a price.";
  if (error?.status === 403) return "Your account cannot submit price reports.";
  if (error?.status === 404) return "This product is unavailable at the selected store.";
  if (error?.status === 409) return "You have already reported this product at this store today.";
  if (error?.name === "TimeoutError" || error instanceof TypeError) {
    return "We couldn't confirm your submission. Check recent reports before trying again.";
  }
  return "Could not submit your price report. Please try again later.";
}

import { useLayoutEffect, useRef, useState } from "react";
import { useAccountApi } from "../../account/useAccountApi";
import { submitPriceReport } from "../api/priceReportsApi";
import {
  getPriceReportSubmissionError,
  InvalidReportedPriceError,
  needsReportSignIn,
  parseReportedPrice,
} from "./priceReportSubmission";

const SUBMISSION_TIMEOUT_MS = 30_000;

export function useSubmitPriceReport({ itemId, storeId, refresh }) {
  const request = useAccountApi();
  const pending = useRef(null);
  const [input, setInput] = useState("");
  const [status, setStatus] = useState({ kind: "idle" });

  useLayoutEffect(() => () => pending.current?.abort(), []);

  function edit(value) {
    setInput(value);
    if (status.kind === "invalid") setStatus({ kind: "idle" });
  }

  async function submit() {
    if (pending.current || status.kind === "saved" || status.kind === "duplicate") return;
    const price = parseReportedPrice(input);
    if (price === null) {
      setStatus({ kind: "invalid", message: getPriceReportSubmissionError(new InvalidReportedPriceError()) });
      return;
    }

    const controller = new AbortController();
    pending.current = controller;
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(SUBMISSION_TIMEOUT_MS)]);
    setStatus({ kind: "pending" });
    signal.onabort = () => {
      if (controller.signal.aborted) return;
      pending.current = null;
      setStatus({ kind: "error", message: getPriceReportSubmissionError(signal.reason) });
      refresh();
    };

    try {
      await request((options) => submitPriceReport(itemId, storeId, price, options), signal);
      if (signal.aborted) return;
      setStatus({ kind: "saved" });
    } catch (error) {
      if (signal.aborted) return;
      const message = getPriceReportSubmissionError(error);
      if (error?.status === 409) {
        setStatus({ kind: "duplicate", message });
      } else if (needsReportSignIn(error)) {
        setStatus({ kind: "expired" });
        return;
      } else {
        setStatus({ kind: error?.status === 400 ? "invalid" : "error", message });
        if (!(error instanceof TypeError || error?.name === "TimeoutError")) return;
      }
    } finally {
      signal.onabort = null;
      if (pending.current === controller) pending.current = null;
    }

    // History owns its retry state. A failed GET must never turn a saved report into a failed POST.
    refresh();
  }

  return { input, edit, status, submit };
}

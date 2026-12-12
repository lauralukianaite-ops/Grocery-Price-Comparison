import { useEffect, useState } from "react";

export function useApiRead(load, enabled = true) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    load(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ load, attempt, data });
      },
      (error) => {
        if (!controller.signal.aborted) setResult({ load, attempt, error });
      },
    );
    return () => controller.abort();
  }, [load, enabled, attempt]);

  const current = enabled && result?.load === load && result.attempt === attempt ? result : null;
  return {
    data: current?.data,
    error: current?.error,
    isLoading: enabled && !current,
    retry: () => setAttempt((previous) => previous + 1),
  };
}

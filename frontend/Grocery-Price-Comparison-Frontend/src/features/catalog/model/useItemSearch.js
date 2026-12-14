import { useCallback, useEffect, useRef, useState } from "react";
import { searchItems } from "../api/catalogApi";

export function useItemSearch() {
  const [items, setItems] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [hasSearched, setHasSearched] = useState(false);
  const activeRequest = useRef(null);

  useEffect(() => () => activeRequest.current?.abort(), []);

  const dismiss = useCallback(() => {
    activeRequest.current?.abort();
    activeRequest.current = null;
    setHasSearched(false);
    setIsLoading(false);
  }, []);

  async function search(itemName) {
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    setItems([]);
    setIsLoading(true);
    setError("");
    setHasSearched(true);

    try {
      const similarItems = await searchItems(itemName, undefined, controller.signal);
      if (!controller.signal.aborted) setItems(similarItems);
    } catch (requestError) {
      if (!controller.signal.aborted) setError(requestError.message);
    } finally {
      if (activeRequest.current === controller) {
        activeRequest.current = null;
        setIsLoading(false);
      }
    }
  }

  return { search, dismiss, items, isLoading, error, hasSearched };
}

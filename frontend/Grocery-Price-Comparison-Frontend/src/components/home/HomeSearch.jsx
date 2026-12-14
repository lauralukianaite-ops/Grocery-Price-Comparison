import { useEffect, useRef, useState } from "react";
import { ItemSearchDropdown } from "../../features/catalog";
import { Button } from "../ui/button";
import { Card, CardContent } from "../ui/card";
import { Input } from "../ui/input";

export default function HomeSearch({ onSearch, onDismiss, onAddProduct, searchState }) {
  const [itemName, setItemName] = useState("");
  const { isLoading, items, error, hasSearched } = searchState;
  const container = useRef(null);
  const input = useRef(null);
  useEffect(() => {
    if (!hasSearched) return;

    function handleOutside(event) {
      if (!container.current?.contains(event.target)) onDismiss();
    }
    function handleEscape(event) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      onDismiss();
      if (container.current?.contains(event.target)) input.current?.focus();
    }

    document.addEventListener("pointerdown", handleOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("pointerdown", handleOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [hasSearched, onDismiss]);

  function handleSubmit(event) {
    event.preventDefault();
    const trimmedItemName = itemName.trim();

    if (trimmedItemName) {
      onSearch(trimmedItemName);
    }
  }

  return (
    <Card ref={container} className="relative mt-10 overflow-visible border-border/80 bg-background/95 py-2 text-left shadow-lg backdrop-blur">
      <CardContent className="px-3">
        <form className="flex gap-2" onSubmit={handleSubmit} role="search">
          <label className="sr-only" htmlFor="item-search">
            Search for an item
          </label>
          <Input
            ref={input}
            id="item-search"
            name="itemName"
            type="search"
            value={itemName}
            onChange={(event) => {
              const value = event.target.value;
              setItemName(value);
              if (!value.trim()) onDismiss();
            }}
            placeholder="Search groceries"
            aria-controls="item-search-results"
            aria-expanded={hasSearched}
            className="h-10 bg-background"
            required
          />
          <Button type="submit" size="lg" disabled={isLoading}>
            {isLoading ? "Searching" : "Search"}
          </Button>
        </form>

        <ItemSearchDropdown
          items={items}
          isLoading={isLoading}
          error={error}
          isOpen={hasSearched}
          onAddProduct={onAddProduct}
        />
      </CardContent>
    </Card>
  );
}

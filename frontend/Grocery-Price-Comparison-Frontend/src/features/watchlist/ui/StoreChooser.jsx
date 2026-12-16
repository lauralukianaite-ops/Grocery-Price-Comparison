import { Bookmark } from "lucide-react";
import { formatPrice } from "../../catalog/productFormatting";
import { resolveWatchPrice } from "../model/watchlistPrices";

export default function StoreChooser({ options, selected, onSelect, disabled, firstRadio }) {
  return (
    <fieldset className="min-w-0 space-y-2" disabled={disabled}>
      <legend className="sr-only">Choose a store</legend>
      {options.map((option, index) => {
        const { currentPrice } = resolveWatchPrice(option);
        return (
          <label key={option.storeId}
            className="flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border border-border p-3 hover:bg-muted/50 has-checked:border-foreground has-checked:bg-muted has-focus-visible:ring-2 has-focus-visible:ring-ring">
            <input type="radio" name="watch-store" className="size-4 shrink-0 accent-primary"
              ref={index === 0 ? firstRadio : undefined}
              checked={option.storeId === selected?.storeId}
              onChange={() => onSelect(option)} />
            <span className="min-w-0 flex-1 font-medium [overflow-wrap:anywhere]">
              {option.storeName}
              {option.watch && (
                <span className="mt-1 flex items-center gap-1 text-xs font-normal text-muted-foreground">
                  <Bookmark aria-hidden="true" className="size-3 fill-current" /> Watching
                </span>
              )}
            </span>
            <span className="text-right text-[13px] tabular-nums">
              {currentPrice == null ? "No recent price" : formatPrice(currentPrice)}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}

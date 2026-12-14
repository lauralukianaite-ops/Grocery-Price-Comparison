import { Link } from "react-router-dom";
import { Button } from "../../../components/ui/button";
import { getProductRoute } from "../../../router/routes";
import { formatPrice } from "../productFormatting";

export default function ItemSearchResultList({ items, onAddProduct }) {
  if (items.length === 0) {
    return null;
  }

  return (
    <ul className="m-0 list-none p-0">
      {items.map((item) => (
        <li
          key={`${item.id}-${item.store}`}
          className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 last:border-b-0"
        >
          <div>
            <Link className="font-medium underline-offset-2 hover:underline" to={getProductRoute(item.id)}>
              {item.name}
            </Link>
            <p className="mt-1 text-sm text-muted-foreground">{item.store}</p>
          </div>
          <div className="flex items-center gap-3">
            <p className="m-0 whitespace-nowrap font-medium">{formatPrice(item.cost)}</p>
            {onAddProduct && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                aria-label={`Add ${item.name} to basket`}
                onClick={() => onAddProduct(item.id)}
              >
                Add to basket
              </Button>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
}

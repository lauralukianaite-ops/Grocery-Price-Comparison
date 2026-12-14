import { Link } from "react-router-dom";
import { buttonVariants } from "../../../components/ui/button";
import { Card, CardContent } from "../../../components/ui/card";
import { Separator } from "../../../components/ui/separator";
import { cn } from "../../../lib/utils";
import { APP_ROUTES } from "../../../router/routes";
import { formatPrice } from "../../catalog";

export default function BasketSummary({ itemCount, estimatedTotal }) {
  return (
    <aside aria-label="Draft estimate">
      <Card className="sticky top-24">
        <CardContent>
          <h2 className="font-semibold">Draft estimate</h2>
          <p className="mt-4 text-sm text-muted-foreground">
            {itemCount} {itemCount === 1 ? "item" : "items"}
          </p>
          <Separator className="my-4" />
          <div className="flex items-baseline justify-between gap-4">
            <span className="font-medium">Groceries</span>
            <span className="text-2xl font-semibold">
              {formatPrice(estimatedTotal)}
            </span>
          </div>
          <p className="mt-3 text-xs leading-5 text-muted-foreground">
            Uses the lowest listed price for each item. Prices can come from different stores.
          </p>
          <Link
            className={cn(
              buttonVariants({ variant: "outline" }),
              "mt-5 w-full",
            )}
            to={APP_ROUTES.products}
          >
            Continue browsing
          </Link>
        </CardContent>
      </Card>
    </aside>
  );
}

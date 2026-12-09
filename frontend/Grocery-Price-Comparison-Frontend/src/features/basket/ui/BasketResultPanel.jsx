import { LoaderCircle, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "../../../components/ui/badge";
import { Button } from "../../../components/ui/button";
import { Card, CardContent, CardHeader } from "../../../components/ui/card";
import { getProductRoute } from "../../../router/routes";
import { formatPrice } from "../../catalog/productFormatting";

function BasketResultRow({ row }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-background p-3">
      <div className="min-w-0 flex-1">
        <Link className="text-sm font-medium hover:underline" to={getProductRoute(row.itemId)}>
          {row.itemName}
        </Link>
        <p className="mt-1 text-xs text-muted-foreground">{row.quantity} × {formatPrice(row.unitCost)}</p>
        {row.verdict === "Exaggerated" && <Badge variant="outline" className="mt-1">Exaggerated discount</Badge>}
        {row.verdict === "False" && <Badge variant="destructive" className="mt-1">False discount</Badge>}
      </div>
      <span className="text-sm font-semibold">{formatPrice(row.rowTotal)}</span>
    </li>
  );
}

export default function BasketResultPanel({
  result, isLoading, error, onCalculate,
}) {
  const calculateLabel = isLoading
    ? "Calculating…"
    : result ? "Recalculate basket" : "Calculate cheapest basket";

  return (
    <Card className="gap-0 border-primary/25 py-0 shadow-sm" aria-busy={isLoading}>
      <CardHeader className="flex flex-wrap items-center justify-between gap-4 rounded-t-xl bg-primary/[0.04] py-4">
        <div>
          <div className="flex items-center gap-2">
            <Sparkles className="size-4 text-primary" aria-hidden="true" />
            <h2 className="font-semibold">Basket result</h2>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {result?.storeName ?? "Compare current prices across stores."}
          </p>
        </div>
        <Button type="button" disabled={isLoading} onClick={onCalculate}>
          {isLoading && <LoaderCircle className="animate-spin" aria-hidden="true" />}
          {calculateLabel}
        </Button>
      </CardHeader>
      {(isLoading || error || result) && (
        <CardContent className="space-y-4 border-t py-4">
          {isLoading && <p role="status" className="text-sm text-muted-foreground">Checking current prices…</p>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {result && (
            <>
              <dl className="rounded-xl border border-primary/20 bg-primary/[0.04] p-4 text-sm">
                <dt className="text-muted-foreground">Basket total</dt>
                <dd className="mt-1 text-2xl font-semibold tracking-tight text-primary tabular-nums">
                  {formatPrice(result.grandTotal)}
                </dd>
              </dl>
              <ul className="space-y-2">
                {result.rows.map((row) => (
                  <BasketResultRow key={row.position} row={row} />
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">
                Alternatives are matched by product name. Check sizes and brands before shopping.
              </p>
            </>
          )}
        </CardContent>
      )}
    </Card>
  );
}

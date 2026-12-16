import { Clock3, Store } from "lucide-react";
import { Link } from "react-router-dom";
import { getProductRoute } from "../../../router/routes";
import { Badge } from "../../../components/ui/badge";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "../../../components/ui/card";
import { formatDiscountPercentage, formatPrice, formatUpdatedAt } from "../productFormatting";
import { getDiscountPercentage, getProductDiscountPercentage } from "../catalogProducts";
import { useProductWithReportCounts } from "../model/useProductWithReportCounts";
import DiscountVerdictBadge from "./DiscountVerdictBadge";
import OfferPriceReports from "./OfferPriceReports";
import ProductVisual from "./ProductVisual";

export default function ProductCard({ product, actions, discountCheck }) {
  const { bestOffer } = product;
  const linkProduct = useProductWithReportCounts(product);
  const bestPercentage = getDiscountPercentage(bestOffer);
  const flags = [...discountCheck.flags].sort((a, b) =>
    Number(b.storeId === bestOffer?.storeId) - Number(a.storeId === bestOffer?.storeId));
  const bestChecked = flags.some((flag) => flag.storeId === bestOffer?.storeId);
  const showSummary = flags.length === 0;
  const advertised = showSummary ? getProductDiscountPercentage(product) : bestPercentage;

  return (
    <Card className="flex h-full flex-col gap-0 p-2 transition-shadow hover:shadow-md">
      <Link
        className="block flex-1 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        to={getProductRoute(product.id)}
        state={{ product: linkProduct }}
        aria-label={`View ${product.name}`}
      >
        <ProductVisual product={product} />
        <CardHeader className="gap-1 px-3 pt-4 pb-3">
          <CardTitle className="line-clamp-2 text-[0.98rem]">{product.name}</CardTitle>
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <Clock3 className="size-3" aria-hidden="true" />
            {formatUpdatedAt(product.lastUpdated)}
          </p>
        </CardHeader>
        <CardContent className="px-3 pb-2">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-xs text-muted-foreground">Best price</p>
              <div className="mt-0.5 flex items-baseline gap-2">
                <span className="text-xl font-semibold tracking-tight">
                  {bestOffer ? formatPrice(bestOffer.cost) : "—"}
                </span>
                {bestPercentage > 0 && (
                  <span className="text-xs text-muted-foreground line-through">
                    {formatPrice(bestOffer.retailCost)}
                  </span>
                )}
              </div>
            </div>
            <div className="min-w-0 text-right text-xs text-muted-foreground">
              <p className="font-medium wrap-anywhere text-foreground">
                {bestOffer?.storeName ?? "No prices yet"}
              </p>
              <p className="mt-1 flex items-center justify-end gap-1">
                <Store className="size-3" aria-hidden="true" />
                {product.offers.length}{" "}
                {product.offers.length === 1 ? "store" : "stores"}
              </p>
            </div>
          </div>
        </CardContent>
      </Link>
      <CardFooter className="flex-col items-start gap-2 border-0 bg-transparent p-3 pt-0">
        {!bestChecked && advertised > 0 && (
          <Badge variant="outline" className="h-auto max-w-full whitespace-normal wrap-anywhere">
            Advertised {showSummary && product.offers.length > 1 ? "up to " : ""}
            {formatDiscountPercentage(advertised)}
            {!showSummary && ` at ${bestOffer.storeName}`}
          </Badge>
        )}
        {flags.map((flag) => (
          <DiscountVerdictBadge
            key={flag.storeId}
            verdict={flag.verdict}
            storeName={flag.storeName}
            percentage={getDiscountPercentage(flag)}
          />
        ))}
        <OfferPriceReports product={product} offer={bestOffer} />
        {actions}
      </CardFooter>
    </Card>
  );
}

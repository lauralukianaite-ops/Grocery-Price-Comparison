import { Clock3, Store } from "lucide-react";
import { Link } from "react-router-dom";
import { useStore } from "zustand";
import { getProductRoute } from "../../../router/routes";
import { Badge } from "../../../components/ui/badge";
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "../../../components/ui/card";
import { formatPrice, formatUpdatedAt } from "../productFormatting";
import { getDiscountPercentage, getProductDiscountPercentage } from "../catalogProducts";
import { getDiscountFlagLabel } from "../model/useDiscountChecks";
import { priceReportHistory, priceReportKey } from "../../price-reports/model/priceReportStore";
import OfferPriceReports from "./OfferPriceReports";
import ProductVisual from "./ProductVisual";

// Product details can reuse the link's snapshot even after a browser reload.
function useProductLinkState(product) {
  const key = priceReportKey(product.id, product.bestOffer?.storeId);
  const count = useStore(priceReportHistory.store, (state) => state[key]?.count);
  if (count == null || count === product.bestOffer?.priceReportCount) return { product };

  const bestOffer = { ...product.bestOffer, priceReportCount: count };
  const offers = product.offers.map((offer) => offer.storeId === bestOffer.storeId ? bestOffer : offer);
  return { product: { ...product, bestOffer, offers } };
}

export default function ProductCard({ product, actions, discountCheck }) {
  const { bestOffer } = product;
  const linkState = useProductLinkState(product);
  const hasDiscount = getDiscountPercentage(bestOffer) > 0;
  const discountPercentage = getProductDiscountPercentage(product);
  const flags = discountCheck.flags;
  const discountFlag = flags.find(({ storeId }) => storeId === bestOffer?.storeId)
    ?? flags.find(({ verdict }) => verdict === "False")
    ?? flags[0];

  return (
    <Card className="flex h-full flex-col gap-0 p-2 transition-shadow hover:shadow-md">
      <Link
        className="block flex-1 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        to={getProductRoute(product.id)}
        state={linkState}
        aria-label={`View ${product.name}`}
      >
        <ProductVisual product={product} />
        <CardHeader className="gap-2 px-3 pt-4 pb-3">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <CardTitle className="line-clamp-2 text-[0.98rem]">
                {product.name}
              </CardTitle>
              <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                <Clock3 className="size-3" aria-hidden="true" />
                {formatUpdatedAt(product.lastUpdated)}
              </p>
            </div>
            {discountPercentage > 0 && !discountFlag && (
              <Badge variant="outline" className="shrink-0">
                Advertised {product.offers.length > 1 ? "up to " : ""}−{Math.round(discountPercentage)}%
              </Badge>
            )}
          </div>
          {discountFlag && (
            <p className="text-xs font-medium text-destructive">
              {getDiscountFlagLabel(discountFlag)} at {discountFlag.storeName}
            </p>
          )}
        </CardHeader>
        <CardContent className="px-3 pb-2">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-xs text-muted-foreground">Best price</p>
              <div className="mt-0.5 flex items-baseline gap-2">
                <span className="text-xl font-semibold tracking-tight">
                  {bestOffer ? formatPrice(bestOffer.cost) : "—"}
                </span>
                {hasDiscount && (
                  <span className="text-xs text-muted-foreground line-through">
                    {formatPrice(bestOffer.retailCost)}
                  </span>
                )}
              </div>
            </div>
            <div className="text-right text-xs text-muted-foreground">
              <p className="font-medium text-foreground">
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
        <OfferPriceReports product={product} offer={bestOffer} />
        {actions}
      </CardFooter>
    </Card>
  );
}

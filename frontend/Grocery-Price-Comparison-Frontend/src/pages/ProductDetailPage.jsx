import { useEffect, useState } from "react";
import { ArrowLeft, Clock3, Store } from "lucide-react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { Badge } from "../components/ui/badge";
import { buttonVariants } from "../components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card";
import { Separator } from "../components/ui/separator";
import { BasketProductControls } from "../features/basket";
import WatchAction, { WatchActions } from "../features/watchlist/ui/WatchAction";
import {
  formatDiscountVerdict,
  formatPrice,
  formatUpdatedAt,
  getSeededProduct,
  ProductVisual,
} from "../features/catalog";
import { APP_ROUTES } from "../router/routes";
import { cn } from "../lib/utils";
import SimilarProducts from "../features/catalog/ui/SimilarProducts";
import ProductPriceHistory from "../features/catalog/ui/ProductPriceHistory";
import { getProductsByIds } from "../features/catalog/api/catalogApi";
import { useDiscountChecks } from "../features/catalog/model/useDiscountChecks";
import { useProductWithReportCounts } from "../features/catalog/model/useProductWithReportCounts";
import DiscountCheckNotice from "../features/catalog/ui/DiscountCheckNotice";
import OfferPriceReports from "../features/catalog/ui/OfferPriceReports";

function resolveProduct(productId, routeProduct) {
  const requestedId = String(productId);

  if (routeProduct && String(routeProduct.id) === requestedId) {
    return routeProduct;
  }

  return getSeededProduct(requestedId);
}

function StoreOfferCard({ product, offer, discountFlag }) {
  const discountLabel = formatDiscountVerdict(discountFlag?.verdict);

  return (
    <Card>
      <CardHeader className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle className="text-base">{offer.storeName}</CardTitle>
        <OfferPriceReports product={product} offer={offer} />
      </CardHeader>
      <CardContent>
        <div className="flex items-baseline gap-2">
          <span className="text-2xl font-semibold">{formatPrice(offer.cost)}</span>
          {offer.retailCost > offer.cost && (
            <span className="text-sm text-muted-foreground line-through">{formatPrice(offer.retailCost)}</span>
          )}
        </div>
        {discountLabel && (
          <p className="mt-1 text-xs font-medium text-destructive">{discountLabel}</p>
        )}
        <WatchAction offer={offer} />
      </CardContent>
    </Card>
  );
}

function StorePriceSection({ product, children }) {
  return (
    <section aria-labelledby="store-prices">
      <WatchActions key={product.id} product={product}>{children}</WatchActions>
    </section>
  );
}

export default function ProductDetailPage() {
  const { productId } = useParams();
  const navigate = useNavigate();
  const { pathname, search, hash, state } = useLocation();
  const initialProduct = resolveProduct(productId, state?.product);
  const snapshot = useProductWithReportCounts(initialProduct === state?.product ? initialProduct : null);
  const canLoad = /^\d+$/.test(productId) && Number(productId) > 0 && Number(productId) <= 2147483647;
  const [request, setRequest] = useState(null);
  const [attempt, setAttempt] = useState(0);
  const requestKey = `${productId}:${attempt}`;

  useEffect(() => {
    if (!snapshot || snapshot === state.product) return;
    navigate({ pathname, search, hash }, { replace: true, state: { ...state, product: snapshot } });
  }, [navigate, pathname, search, hash, state, snapshot]);

  useEffect(() => {
    if (initialProduct || !canLoad) return;
    const controller = new AbortController();
    getProductsByIds([productId], controller.signal)
      .then(([product]) => {
        if (!controller.signal.aborted) setRequest({ key: requestKey, product });
      })
      .catch(() => {
        if (!controller.signal.aborted) setRequest({ key: requestKey, failed: true });
      });
    return () => controller.abort();
  }, [productId, initialProduct, canLoad, requestKey]);

  const currentRequest = request?.key === requestKey ? request : null;
  const product = initialProduct ?? currentRequest?.product;
  const offers = product?.offers ?? [];
  const checks = useDiscountChecks([product]);

  if (!product) {
    const isLoading = canLoad && !currentRequest;
    return (
      <main
        id="main-content"
        tabIndex="-1"
        className="mx-auto w-full max-w-[var(--page-content-width)] px-4 py-16 text-center sm:px-6 lg:px-8 xl:px-10"
      >
        <h1 className="text-3xl font-semibold tracking-tight">
          {isLoading ? "Loading product…" : currentRequest?.failed ? "Could not load product" : "Product not found"}
        </h1>
        {currentRequest?.failed ? (
          <button type="button" className={cn(buttonVariants(), "mt-6 mr-2")}
            onClick={() => setAttempt((previous) => previous + 1)}>Retry</button>
        ) : !isLoading && <p className="mt-3 text-muted-foreground">This product is not available in the current catalog.</p>}
        <Link
          className={cn(buttonVariants(), "mt-6")}
          to={APP_ROUTES.products}
        >
          Browse all products
        </Link>
      </main>
    );
  }

  const flagsByStore = new Map(checks.getCheck(product.id).flags.map((flag) => [flag.storeId, flag]));
  return (
    <main
      id="main-content"
      tabIndex="-1"
      className="mx-auto w-full max-w-[var(--page-content-width)] px-4 py-8 sm:px-6 sm:py-12 lg:px-8 xl:px-10"
    >
      <Link
        className={cn(buttonVariants({ variant: "ghost" }), "mb-6")}
        to={APP_ROUTES.products}
      >
        <ArrowLeft aria-hidden="true" />
        All products
      </Link>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(22rem,0.8fr)]">
        <div>
          <ProductVisual product={product} />
        </div>

        <section aria-labelledby="product-name" className="flex flex-col">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline">Product</Badge>
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              <Clock3 className="size-3" aria-hidden="true" />
              {formatUpdatedAt(product.lastUpdated)}
            </span>
          </div>
          <h1
            id="product-name"
            className="mt-4 text-3xl font-semibold tracking-[-0.035em] sm:text-4xl"
          >
            {product.name}
          </h1>

          <div className="mt-7 rounded-xl border bg-muted/30 p-5">
            <p className="text-sm text-muted-foreground">Best available price</p>
            <p className="mt-1 text-3xl font-semibold tracking-tight">
              {formatPrice(product.bestOffer?.cost)}
            </p>
            <p className="mt-2 flex items-center gap-1.5 text-sm">
              <Store className="size-4 text-muted-foreground" aria-hidden="true" />
              {product.bestOffer?.storeName ?? "No store prices available"}
            </p>
          </div>

          <BasketProductControls
            className="mt-5"
            product={product}
            buttonSize="lg"
          />
        </section>
      </div>

      <Separator className="my-10" />

      <StorePriceSection product={product}>
        <div className="flex items-end justify-between gap-4">
          <div>
            <h2 id="store-prices" className="text-xl font-semibold">
              Store prices
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Compare every available offer for this product.
            </p>
          </div>
          <Badge variant="secondary">
            {offers.length} {offers.length === 1 ? "store" : "stores"}
          </Badge>
        </div>

        <DiscountCheckNotice checks={checks} />
        {offers.length > 0 ? (
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {offers.map((offer) => (
              <StoreOfferCard
                key={offer.storeId}
                product={product}
                offer={offer}
                discountFlag={flagsByStore.get(offer.storeId)}
              />
            ))}
          </div>
        ) : (
          <Card className="mt-5 border-dashed">
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              No store prices are available yet.
            </CardContent>
          </Card>
        )}
      </StorePriceSection>

      <SimilarProducts key={product.id} product={product} />

      <ProductPriceHistory key={product.id} product={product} />
    </main>
  );
}

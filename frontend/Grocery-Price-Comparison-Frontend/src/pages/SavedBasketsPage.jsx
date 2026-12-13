import { useCallback, useEffect, useState } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Button, buttonVariants } from "../components/ui/button";
import { Card, CardContent } from "../components/ui/card";
import { AccountRequired } from "../features/account/AccountAccess";
import SavedBasketPriceCheck from "../features/account/SavedBasketPriceCheck";
import { getSavedBaskets } from "../features/account/savedBasketsApi";
import { useAccountApi } from "../features/account/useAccountApi";
import { formatPrice } from "../features/catalog/productFormatting";
import { APP_ROUTES, getSavedBasketRoute } from "../router/routes";
import { useApiRead } from "../shared/api/useApiRead";

export default function SavedBasketsPage() {
  const { user } = useAuth0();
  return <AccountRequired><SavedBaskets key={user?.sub} accountSubject={user?.sub} /></AccountRequired>;
}

function SavedBaskets({ accountSubject }) {
  const navigate = useNavigate();
  const { pathname, search, hash, state } = useLocation();
  const [showDeleted] = useState(state?.basketDeleted === true);
  const request = useAccountApi();
  const load = useCallback((signal) => request(getSavedBaskets, signal), [request]);
  const { data: baskets, isLoading, error, retry } = useApiRead(load);

  useEffect(() => {
    if (state?.basketDeleted !== true) return;
    const remainingState = { ...state };
    delete remainingState.basketDeleted;
    navigate({ pathname, search, hash }, { replace: true, state: remainingState });
  }, [navigate, pathname, search, hash, state]);

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto min-h-screen max-w-[var(--page-content-width)] space-y-6 p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold">Saved baskets</h1>
        <Link to={APP_ROUTES.account} className={buttonVariants({ variant: "ghost" })}>Back to account</Link>
      </header>
      {showDeleted && (
        <p role="status" className="rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm">Basket deleted.</p>
      )}
      {isLoading && <p role="status">Loading saved baskets…</p>}
      {error && (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-destructive">Could not load saved baskets.</p>
          <Button type="button" variant="outline" onClick={retry}>Retry</Button>
        </div>
      )}
      {baskets?.length === 0 && (
        <Card className="py-8 text-center sm:py-12">
          <CardContent className="space-y-3">
            <h2 className="text-base font-semibold">No saved baskets yet</h2>
            <p className="text-sm text-muted-foreground">Calculate a basket, then choose Save basket to keep it here.</p>
            <Link to={APP_ROUTES.basket} className={buttonVariants()}>Go to basket</Link>
          </CardContent>
        </Card>
      )}
      {baskets?.length > 0 && (
        <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {baskets.map((basket) => (
            <li key={basket.id}>
              <Link
                to={getSavedBasketRoute(basket.id)}
                state={{ savedBasketId: String(basket.id), basketName: basket.name, accountSubject }}
                aria-label={`View basket ${basket.name}`}
                className="group block h-full rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                <Card className="h-full transition-colors group-hover:bg-muted/40">
                  <CardContent className="flex flex-1 flex-col items-start gap-2">
                    <h2 className="break-words font-semibold">{basket.name}</h2>
                    <p className="text-sm text-muted-foreground">
                      {basket.storeName} · <SavedBasketPriceCheck timestamp={basket.generatedAt} />
                    </p>
                    <p className="mb-1 font-semibold">{formatPrice(basket.grandTotal)}</p>
                    <span className={buttonVariants({ variant: "outline", className: "mt-auto" })}>View basket</span>
                  </CardContent>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

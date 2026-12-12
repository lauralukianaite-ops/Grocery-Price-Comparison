import { useCallback } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import { Link } from "react-router-dom";
import { Button, buttonVariants } from "../components/ui/button";
import { Card, CardContent } from "../components/ui/card";
import { AccountRequired } from "../features/account/AccountAccess";
import { getSavedBaskets } from "../features/account/savedBasketsApi";
import { useAccountApi } from "../features/account/useAccountApi";
import { formatPrice } from "../features/catalog/productFormatting";
import { APP_ROUTES, getSavedBasketRoute } from "../router/routes";
import { useApiRead } from "../shared/api/useApiRead";

const dateFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

export default function SavedBasketsPage() {
  const { user } = useAuth0();
  return <AccountRequired><SavedBaskets key={user?.sub} /></AccountRequired>;
}

function SavedBaskets() {
  const request = useAccountApi();
  const load = useCallback((signal) => request(getSavedBaskets, signal), [request]);
  const { data: baskets, isLoading, error, retry } = useApiRead(load);

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto min-h-screen max-w-[var(--page-content-width)] space-y-6 p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-semibold">Saved baskets</h1>
        <Link to={APP_ROUTES.account} className={buttonVariants({ variant: "ghost" })}>Back to account</Link>
      </header>
      {isLoading && <p role="status">Loading saved baskets…</p>}
      {error && (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-destructive">Could not load saved baskets.</p>
          <Button type="button" variant="outline" onClick={retry}>Retry</Button>
        </div>
      )}
      {baskets?.length === 0 && <p className="text-sm text-muted-foreground">You have no saved baskets yet.</p>}
      {baskets?.length > 0 && (
        <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {baskets.map((basket) => (
            <li key={basket.id}>
              <Card>
                <CardContent className="space-y-2">
                  <h2 className="break-words font-semibold">
                    <Link to={getSavedBasketRoute(basket.id)} className="underline-offset-4 hover:underline">
                      {basket.name}
                    </Link>
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    {basket.storeName} · <time dateTime={basket.generatedAt}>
                      {dateFormatter.format(new Date(basket.generatedAt))}
                    </time>
                  </p>
                  <p className="font-semibold">{formatPrice(basket.grandTotal)}</p>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

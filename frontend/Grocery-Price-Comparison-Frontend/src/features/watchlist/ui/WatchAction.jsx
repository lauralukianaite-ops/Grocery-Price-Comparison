import { createContext, useContext, useEffect, useState } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import { Bookmark } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Button, buttonVariants } from "../../../components/ui/button";
import { Skeleton } from "../../../components/ui/skeleton";
import { APP_ROUTES } from "../../../router/routes";
import { classifyApiError, isTransientApiError } from "../../../shared/api/apiErrors";
import ApiErrorState from "../../../shared/ui/ApiErrorState";
import { isAccountConfigured } from "../../account/authConfig";
import { useWatchlist } from "../model/useWatchlistSession";
import { getWatchOffers, positiveId } from "../model/watchlistOffers";
import WatchDialog from "./WatchDialog";

const Actions = createContext(null);

function signInReturn(location, itemId, storeId) {
  const params = new URLSearchParams(location.search);
  params.set("watchItem", itemId);
  if (storeId) params.set("watchStore", storeId);
  else params.delete("watchStore");
  return `${location.pathname}?${params}${location.hash}`;
}

// One public membership read and one recovery notice for the whole grid.
export function WatchActions(props) {
  const list = useWatchlist({ optional: true });
  return <WatchScope key={list.subject} list={list} {...props} />;
}

function WatchScope({ list, product, products, loading, children }) {
  const { isLoading, isAuthenticated } = useAuth0();
  const location = useLocation();
  const navigate = useNavigate();
  const { subject, byItem, error } = list;
  const errorKind = error && classifyApiError(error, error.status ? "api" : "silent-token");
  const [selection, setSelection] = useState(() => {
    const params = new URLSearchParams(location.search);
    const itemId = positiveId(params.get("watchItem"));
    return subject && itemId ? { itemId, storeId: positiveId(params.get("watchStore")) } : null;
  });
  const [notice, setNotice] = useState(null);
  const busy = isLoading || list.isLoading;
  const unavailable = isAccountConfigured && isAuthenticated && !subject && !isLoading;
  const catalog = product ? [product] : products;

  useEffect(() => {
    if (!subject || loading || !byItem || error) return;
    const params = new URLSearchParams(location.search);
    if (!params.has("watchItem")) return;
    params.delete("watchItem");
    params.delete("watchStore");
    navigate({ pathname: location.pathname, search: params.toString(), hash: location.hash },
      { replace: true, state: location.state });
  }, [subject, loading, byItem, error, location, navigate]);

  // Keep the draft and Check again action mounted if a write's read-back fails.
  const active = byItem && !loading ? selection : null;
  const selectedProduct = active && catalog.find((item) => positiveId(item.id) === active.itemId);
  const options = selectedProduct ? getWatchOffers(selectedProduct, byItem).offers : [];
  const selectedOffer = options.find((option) => option.storeId === active?.storeId);
  const unavailableOffer = Boolean(active?.storeId && !selectedOffer);

  function open(itemId, storeId, trigger) {
    setNotice(null);
    setSelection({ itemId, storeId, trigger });
  }

  function close(message, storeId) {
    setSelection(null);
    if (message) setNotice({ itemId: active.itemId, storeId, message });
  }

  function signInAgain() {
    const returnTo = location.pathname + location.search + location.hash;
    navigate(APP_ROUTES.signIn, {
      state: { returnTo, reauthenticate: true, operation: "watchlist-read" },
    });
  }

  return (
    <Actions.Provider value={{ product, byItem, busy, error, unavailable, subject, open, notice }}>
      {unavailable && <ApiErrorState kind="verification-failed" />}
      {error && !active && (
        <ApiErrorState kind={errorKind} onSignIn={signInAgain} onRetry={list.refresh}
          message={isTransientApiError(errorKind) ? "Couldn’t load your watchlist. You can still browse and use your basket." : undefined} />
      )}
      {active && !options.length && (
        <p role="status" className="my-3 rounded-xl bg-muted p-4 text-sm">This offer is no longer available.</p>
      )}
      {children}
      {active && options.length > 0 && (
        <WatchDialog key={`${subject}-${active.itemId}`} optional product={selectedProduct}
          options={product && selectedOffer ? [selectedOffer] : options}
          initialStoreId={selectedOffer?.storeId} unavailableOffer={unavailableOffer}
          finalFocus={() => active.trigger?.isConnected ? active.trigger
            : document.getElementById(actionId(active.itemId, product && active.storeId))}
          onClose={close} />
      )}
    </Actions.Provider>
  );
}

function actionId(itemId, storeId) {
  return `watch-${itemId}-${storeId ?? "catalog"}`;
}

export default function WatchAction({ product: card, offer }) {
  const { product, byItem, busy, error, unavailable, subject, open, notice } = useContext(Actions);
  const location = useLocation();
  const item = card ?? product;
  const itemId = positiveId(item.id);
  const storeId = positiveId(offer?.storeId);
  const { offers, watchedStoreCount } = getWatchOffers(item, byItem);
  if (!isAccountConfigured || !itemId || !offers.length || (offer && !storeId)) return null;
  if (busy) return <Skeleton className="mt-2 h-11 w-full" />;
  if (error || unavailable) return null;

  const fixed = storeId ?? (offers.length === 1 ? offers[0].storeId : null);
  const watched = fixed ? !!offers.find((option) => option.storeId === fixed)?.watch : watchedStoreCount > 0;
  const label = !subject ? "Sign in to watch" : !watched ? "Add to watchlist"
    : storeId ? "Watching" : `Watching at ${watchedStoreCount} ${watchedStoreCount === 1 ? "store" : "stores"}`;
  const name = `${label} — ${item.name}${offer ? ` at ${offer.storeName}` : ""}`;
  const icon = <Bookmark aria-hidden="true" fill={watched ? "currentColor" : "none"} />;
  const className = "mt-2 min-h-11 w-full";
  if (!subject) {
    return (
      <Link to={APP_ROUTES.signIn} state={{ returnTo: signInReturn(location, itemId, fixed) }}
        aria-label={name} className={buttonVariants({ variant: "outline", className })}>
        {icon}{label}
      </Link>
    );
  }
  return (
    <>
      <Button id={actionId(itemId, storeId)} variant="outline" type="button" className={className}
        aria-label={name} aria-haspopup="dialog" onClick={(event) => open(itemId, fixed, event.currentTarget)}>
        {icon}{label}
      </Button>
      {notice?.itemId === itemId && (!storeId || notice.storeId === storeId) && (
        <p role="status" className="mt-2 text-sm [overflow-wrap:anywhere]">
          {notice.message} <Link to={APP_ROUTES.watchlist} className="font-medium underline underline-offset-2">View watchlist</Link>
        </p>
      )}
    </>
  );
}

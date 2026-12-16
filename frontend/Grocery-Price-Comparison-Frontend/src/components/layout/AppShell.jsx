import { useLayoutEffect, useRef } from "react";
import { matchPath, Outlet, useLocation } from "react-router-dom";
import { WatchlistContext, useWatchlistSession } from "../../features/watchlist/model/useWatchlistSession";
import { APP_ROUTE_PATHS, APP_ROUTES, getWatchlistTab, WATCHLIST_SECTIONS } from "../../router/routes";
import NavigationBar from "./NavigationBar";
import WebsiteFooter from "./WebsiteFooter";

const PAGE_TITLES = {
  [APP_ROUTES.home]: "Pricebasket — Grocery price comparison",
  [APP_ROUTES.products]: "All products — Pricebasket",
  [APP_ROUTES.basket]: "Your basket — Pricebasket",
  [APP_ROUTES.account]: "Your account — Pricebasket",
  [APP_ROUTES.signIn]: "Sign in — Pricebasket",
};

function getPageTitle(pathname, watchlistTab) {
  if (pathname.startsWith(`${APP_ROUTES.products}/`)) {
    return "Product details — Pricebasket";
  }

  if (pathname.startsWith(`${APP_ROUTES.basket}/`)) {
    return "Shared basket — Pricebasket";
  }

  if (watchlistTab) {
    const section = WATCHLIST_SECTIONS.find(({ tab }) => tab === watchlistTab);
    return `${section.label} — Watchlist — Pricebasket`;
  }

  if (matchPath(APP_ROUTES.savedBaskets, pathname)) {
    return "Saved baskets — Pricebasket";
  }

  if (matchPath(`/${APP_ROUTE_PATHS.savedBasket}`, pathname)) {
    return "Saved basket — Pricebasket";
  }

  return PAGE_TITLES[pathname] ?? "Page not found — Pricebasket";
}

export default function AppShell() {
  const { pathname, search, key } = useLocation();
  const watchlist = useWatchlistSession();
  const watchlistKey = matchPath(APP_ROUTES.watchlist, pathname) ? key : null;
  const watchlistTab = watchlistKey ? getWatchlistTab(search) : null;
  const lastWatchlist = useRef(null);

  useLayoutEffect(() => {
    document.title = getPageTitle(pathname, watchlistTab);
    const top = lastWatchlist.current?.key === watchlistKey ? lastWatchlist.current.top : 0;
    window.scrollTo({ top, left: 0, behavior: "auto" });
    if (watchlistKey) {
      return () => {
        lastWatchlist.current = { key: watchlistKey, top: window.scrollY };
      };
    }
  }, [pathname, watchlistKey, watchlistTab]);

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <WatchlistContext.Provider value={watchlist}>
        <NavigationBar />
        <div className="flex-1">
          <Outlet />
        </div>
      </WatchlistContext.Provider>
      <WebsiteFooter />
    </div>
  );
}

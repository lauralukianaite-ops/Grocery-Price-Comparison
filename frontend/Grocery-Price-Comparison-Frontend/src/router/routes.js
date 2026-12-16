export const APP_ROUTE_PATHS = Object.freeze({
  products: "products",
  productDetail: "products/:productId",
  basket: "basket",
  account: "account",
  watchlist: "account/watchlist",
  savedBaskets: "account/saved-baskets",
  savedBasket: "account/saved-baskets/:savedBasketId",
  signIn: "sign-in",
  crossOriginVerification: "auth/cross-origin-verification",
});

export const APP_ROUTES = Object.freeze({
  home: "/",
  products: `/${APP_ROUTE_PATHS.products}`,
  basket: `/${APP_ROUTE_PATHS.basket}`,
  account: `/${APP_ROUTE_PATHS.account}`,
  watchlist: `/${APP_ROUTE_PATHS.watchlist}`,
  watchlistAlerts: `/${APP_ROUTE_PATHS.watchlist}?tab=alerts`,
  watchlistSettings: `/${APP_ROUTE_PATHS.watchlist}?tab=settings`,
  savedBaskets: `/${APP_ROUTE_PATHS.savedBaskets}`,
  signIn: `/${APP_ROUTE_PATHS.signIn}`,
});

export const WATCHLIST_SECTIONS = [
  { tab: "items", label: "Items", to: APP_ROUTES.watchlist },
  { tab: "alerts", label: "Alerts", to: APP_ROUTES.watchlistAlerts },
  { tab: "settings", label: "Settings", to: APP_ROUTES.watchlistSettings },
];

export function getWatchlistTab(search) {
  const tab = new URLSearchParams(search).get("tab");
  return WATCHLIST_SECTIONS.some((section) => section.tab === tab) ? tab : "items";
}

export function getProductRoute(productId) {
  return `${APP_ROUTES.products}/${encodeURIComponent(String(productId))}`;
}

export function getSavedBasketRoute(savedBasketId) {
  return `${APP_ROUTES.savedBaskets}/${encodeURIComponent(savedBasketId)}`;
}

export const BASKET_RESULT_ROUTE_PATH = `${APP_ROUTE_PATHS.basket}/:basketId`;

export function getBasketResultRoute(basketId) {
  return `${APP_ROUTES.basket}/${encodeURIComponent(basketId)}`;
}

export const PRIMARY_NAVIGATION = Object.freeze([
  { label: "Home", to: APP_ROUTES.home, end: true },
  { label: "Products", to: APP_ROUTES.products, end: true },
]);

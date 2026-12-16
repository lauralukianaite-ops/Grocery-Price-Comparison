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
  watchlistSettings: `/${APP_ROUTE_PATHS.watchlist}?tab=settings`,
  savedBaskets: `/${APP_ROUTE_PATHS.savedBaskets}`,
  signIn: `/${APP_ROUTE_PATHS.signIn}`,
});

export function getWatchlistTab(search) {
  return new URLSearchParams(search).get("tab") === "settings" ? "settings" : "items";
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

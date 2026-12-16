import { get, post, put, remove } from "../../../shared/api/apiClient.js";

const watchlistPath = "/watchlist";
const watchPath = (watchId) => `${watchlistPath}/${encodeURIComponent(watchId)}`;
const alertsPath = `${watchlistPath}/alerts`;
const settingsPath = `${watchlistPath}/alert-settings`;

export const getWatchlist = (options) => get(watchlistPath, options);
export const addWatchlistItem = ({ itemId, storeId, targetPrice = null }, options) =>
  post(watchlistPath, { itemId, storeId, targetPrice }, options);
export const updateWatchlistItem = (watchId, targetPrice, options) =>
  put(watchPath(watchId), { targetPrice }, options);
export const deleteWatchlistItem = (watchId, options) => remove(watchPath(watchId), options);

export const getAlerts = (options) => get(alertsPath, options);
export const markAlertRead = (alertId, options) =>
  put(`${alertsPath}/${encodeURIComponent(alertId)}/read`, undefined, options);
export const markAllAlertsRead = (options) => put(`${alertsPath}/read`, undefined, options);

export const getAlertSettings = (options) => get(settingsPath, options);
export const saveAlertSettings = ({ emailAlertsEnabled, inAppAlertsEnabled }, options) =>
  put(settingsPath, { emailAlertsEnabled, inAppAlertsEnabled }, options);

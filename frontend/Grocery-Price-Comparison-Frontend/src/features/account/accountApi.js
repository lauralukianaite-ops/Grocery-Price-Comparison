import { get, put } from "../../shared/api/apiClient";

export const getAccount = (options) => get("/users/me", options);
export const getUserSettings = (options) => get("/users/me/settings", options);
export const saveUserSettings = (settings, options) => put("/users/me/settings", settings, options);

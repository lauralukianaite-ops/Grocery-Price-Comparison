import { get } from "../../shared/api/apiClient";

export const getSavedBaskets = (options) => get("/saved-baskets", options);
export const getSavedBasket = (id, options) => get(`/saved-baskets/${encodeURIComponent(id)}`, options);

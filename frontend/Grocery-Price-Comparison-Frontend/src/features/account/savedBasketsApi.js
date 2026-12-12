import { get, post } from "../../shared/api/apiClient";

const collectionPath = "/saved-baskets";
const savedBasketPath = (id) => `${collectionPath}/${encodeURIComponent(id)}`;

export const getSavedBaskets = (options) => get(collectionPath, options);
export const getSavedBasket = (id, options) => get(savedBasketPath(id), options);
export const saveBasket = (basketId, name, options) => post(collectionPath, { basketId, name }, options);
export const recalculateSavedBasket = (id, travel, options) => post(`${savedBasketPath(id)}/recalculate`, travel, options);

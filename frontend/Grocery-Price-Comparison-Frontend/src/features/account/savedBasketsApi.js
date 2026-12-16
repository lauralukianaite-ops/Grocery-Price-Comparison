import { get, post, remove } from "../../shared/api/apiClient";
import { beginBasketCountUpdate } from "../basket/model/basketPriceReports";

const collectionPath = "/saved-baskets";
const savedBasketPath = (id) => `${collectionPath}/${encodeURIComponent(id)}`;

export const getSavedBaskets = (options) => get(collectionPath, options);
export const getSavedBasket = (id, options) =>
  get(savedBasketPath(id), options).then(beginBasketCountUpdate(options?.signal));
export const saveBasket = (basketId, name, options) => post(collectionPath, { basketId, name }, options);
export const recalculateSavedBasket = (id, travel, options) =>
  post(`${savedBasketPath(id)}/recalculate`, travel, options).then(beginBasketCountUpdate(options?.signal));
export const deleteSavedBasket = (id, options) => remove(savedBasketPath(id), options);

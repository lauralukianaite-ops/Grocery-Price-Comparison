import { get } from "../../shared/api/apiClient";

export const getSavedBaskets = (options) => get("/saved-baskets", options);

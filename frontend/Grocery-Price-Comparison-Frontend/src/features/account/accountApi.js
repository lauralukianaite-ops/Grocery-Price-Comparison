import { get } from "../../shared/api/apiClient";

export const getAccount = (options) => get("/users/me", options);

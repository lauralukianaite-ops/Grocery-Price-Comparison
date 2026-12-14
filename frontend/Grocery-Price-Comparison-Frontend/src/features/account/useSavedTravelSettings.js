import { useCallback } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import { useApiRead } from "../../shared/api/useApiRead";
import { getUserSettings } from "./accountApi";
import { useAccountApi } from "./useAccountApi";

export function useSavedTravelSettings({ optional = false } = {}) {
  const { isAuthenticated, user } = useAuth0();
  const request = useAccountApi({ optional });
  const subject = user?.sub;
  const load = useCallback(async (signal) => {
    if (!subject) return undefined;
    return request(getUserSettings, signal, "travel-settings");
  }, [request, subject]);
  return useApiRead(load, isAuthenticated && Boolean(subject));
}

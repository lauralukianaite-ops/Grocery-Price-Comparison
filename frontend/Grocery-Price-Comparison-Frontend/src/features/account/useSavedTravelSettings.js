import { useCallback } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import { useLocation, useNavigate } from "react-router-dom";
import { APP_ROUTES } from "../../router/routes";
import { classifyApiError } from "../../shared/api/apiErrors";
import { useApiRead } from "../../shared/api/useApiRead";
import { getUserSettings } from "./accountApi";
import { useAccountApi } from "./useAccountApi";

export function useSavedTravelSettings({ optional = false } = {}) {
  const { isAuthenticated, user } = useAuth0();
  const request = useAccountApi({ optional });
  const navigate = useNavigate();
  const { pathname, search, hash } = useLocation();
  const subject = user?.sub;
  const load = useCallback(async (signal) => {
    if (!subject) return undefined;
    return request(getUserSettings, signal, "travel-settings");
  }, [request, subject]);
  const settings = useApiRead(load, isAuthenticated && Boolean(subject));

  function signIn() {
    navigate(APP_ROUTES.signIn, {
      state: { returnTo: pathname + search + hash, reauthenticate: true, operation: "travel-settings" },
    });
  }

  const errorKind = settings.error && classifyApiError(settings.error, settings.error.status ? "api" : "silent-token");
  return { ...settings, errorKind, signIn };
}

import { useCallback } from "react";
import { useAuth0 } from "@auth0/auth0-react";

export function useAccountApi() {
  const { getAccessTokenSilently } = useAuth0();
  return useCallback(async (request, signal) => {
    const token = await getAccessTokenSilently();
    signal?.throwIfAborted();
    return request({ signal, headers: { Authorization: `Bearer ${token}` } });
  }, [getAccessTokenSilently]);
}

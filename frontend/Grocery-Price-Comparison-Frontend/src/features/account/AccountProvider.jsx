import { Auth0Provider } from "@auth0/auth0-react";
import { useNavigate } from "react-router-dom";
import { authConfig, isAccountConfigured } from "./authConfig";

export default function AccountProvider({ children }) {
  const navigate = useNavigate();
  if (!isAccountConfigured) return children;

  function finishSignIn(state) {
    let path = "/";
    try {
      const destination = new URL(state?.returnTo || "/", window.location.origin);
      if (destination.origin === window.location.origin && !destination.pathname.startsWith("//")) {
        path = destination.pathname + destination.search + destination.hash;
      }
    } catch {
      // An invalid destination falls back to the home page.
    }
    navigate(path, { replace: true });
  }

  return (
    <Auth0Provider
      domain={authConfig.domain}
      clientId={authConfig.clientId}
      authorizationParams={{
        audience: authConfig.audience,
        redirect_uri: window.location.origin,
        scope: "openid profile email",
      }}
      onRedirectCallback={finishSignIn}
    >
      {children}
    </Auth0Provider>
  );
}

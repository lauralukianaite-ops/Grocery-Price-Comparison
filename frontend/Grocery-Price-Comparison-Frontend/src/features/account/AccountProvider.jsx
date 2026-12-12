import { Auth0Provider, useAuth0 } from "@auth0/auth0-react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { APP_ROUTES } from "../../router/routes";
import { authConfig, isAccountConfigured } from "./authConfig";

function FailedSignInRedirect() {
  const { error, isLoading } = useAuth0();
  const { pathname, search } = useLocation();
  if (isLoading || !error || pathname !== APP_ROUTES.home) return null;

  const params = new URLSearchParams(search);
  if (!params.has("state") || !(params.has("error") || params.has("code"))) return null;
  return <Navigate to={APP_ROUTES.signIn} replace />;
}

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
      useRefreshTokens
      cacheLocation="localstorage"
      authorizationParams={{
        audience: authConfig.audience,
        redirect_uri: window.location.origin,
        scope: "openid profile email",
      }}
      onRedirectCallback={finishSignIn}
    >
      <FailedSignInRedirect />
      {children}
    </Auth0Provider>
  );
}

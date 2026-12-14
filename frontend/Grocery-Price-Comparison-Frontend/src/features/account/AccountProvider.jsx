import { useMemo } from "react";
import { Auth0Provider, useAuth0 } from "@auth0/auth0-react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { APP_ROUTES } from "../../router/routes";
import { authConfig, isAccountConfigured } from "./authConfig";
import { AuthRecoveryContext, createAccountRequest } from "./AuthRecoveryContext";
import { getSignInDestination } from "./signInDestination";

function AuthRecoveryProvider({ children }) {
  const { getAccessTokenSilently, getIdTokenClaims, user } = useAuth0();
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const subject = user?.sub;
  const send = useMemo(() => createAccountRequest({
    subject,
    getAccessTokenSilently,
    getIdTokenClaims,
    onSignIn(returnTo = pathname + search + hash) {
      navigate(APP_ROUTES.signIn, { replace: true, state: { returnTo, reauthenticate: true } });
    },
  }), [subject, getAccessTokenSilently, getIdTokenClaims, navigate, pathname, search, hash]);

  return <AuthRecoveryContext.Provider value={send}>{children}</AuthRecoveryContext.Provider>;
}

function FailedSignInRedirect() {
  const { error, isLoading } = useAuth0();
  const { pathname, search } = useLocation();
  if (isLoading || !error || pathname !== APP_ROUTES.home) return null;

  const params = new URLSearchParams(search);
  if (!params.has("state") || !(params.has("error") || params.has("code"))) return null;
  const returnTo = getSignInDestination(error.appState?.returnTo, window.location.origin);
  return <Navigate to={APP_ROUTES.signIn} state={{ returnTo }} replace />;
}

export default function AccountProvider({ children }) {
  const navigate = useNavigate();
  if (!isAccountConfigured) return children;

  function finishSignIn(state) {
    const returnTo = getSignInDestination(state?.returnTo, window.location.origin, APP_ROUTES.home);
    navigate(returnTo, { replace: true });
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
      <AuthRecoveryProvider>{children}</AuthRecoveryProvider>
    </Auth0Provider>
  );
}

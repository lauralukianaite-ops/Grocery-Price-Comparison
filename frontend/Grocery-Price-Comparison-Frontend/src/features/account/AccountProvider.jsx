import { useMemo, useState } from "react";
import { Auth0Provider, useAuth0 } from "@auth0/auth0-react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { APP_ROUTES } from "../../router/routes";
import { authConfig, isAccountConfigured } from "./authConfig";
import { AccountVerificationError } from "./AccountAccess";
import { AuthRecoveryContext, createAccountRequest } from "./AuthRecoveryContext";
import { getSignInDestination } from "./signInDestination";
import { signInRecovery } from "./signInRecovery";

function AuthRecoveryProvider({ children }) {
  const { getAccessTokenSilently, getIdTokenClaims, user } = useAuth0();
  const { pathname, search, hash } = useLocation();
  const currentPath = pathname + search + hash;
  const [failed, setFailed] = useState(null);
  const navigate = useNavigate();
  const subject = user?.sub;
  const send = useMemo(() => createAccountRequest({
    subject,
    getAccessTokenSilently,
    getIdTokenClaims,
    onSignIn(destination = currentPath, operation) {
      if (signInRecovery.verifying(currentPath, subject)) {
        setFailed({ path: currentPath, subject });
        return;
      }
      const returnTo = getSignInDestination(destination, window.location.origin);
      navigate(APP_ROUTES.signIn, { replace: true, state: { returnTo, reauthenticate: true, operation } });
    },
    onVerified(operation) {
      signInRecovery.verified(currentPath, subject, operation);
    },
  }), [subject, getAccessTokenSilently, getIdTokenClaims, navigate, currentPath]);

  if (failed) {
    if (failed.path === currentPath && failed.subject === subject) return <AccountVerificationError />;
    setFailed(null);
  }
  return <AuthRecoveryContext.Provider value={send}>{children}</AuthRecoveryContext.Provider>;
}

function FailedSignInRedirect() {
  const { error, isLoading } = useAuth0();
  const { pathname, search } = useLocation();
  if (isLoading || !error || pathname !== APP_ROUTES.home) return null;

  const params = new URLSearchParams(search);
  if (!params.has("state") || !(params.has("error") || params.has("code"))) return null;
  const state = { ...signInRecovery.failed(error.appState), callbackState: params.get("state") };
  return <Navigate to={APP_ROUTES.signIn} state={state} replace />;
}

export default function AccountProvider({ children }) {
  const navigate = useNavigate();
  if (!isAccountConfigured) return children;

  function finishSignIn(state, user) {
    const returnTo = signInRecovery.finish(state, user?.sub);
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

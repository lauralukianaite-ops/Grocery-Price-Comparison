import { useEffect } from "react";

const user = { sub: "test-user" };
const session = {
  user,
  isAuthenticated: !sessionStorage.getItem("mock.signedOut"),
  isLoading: false,
  getIdTokenClaims: async () => user,
  getAccessTokenSilently: async () => "test-token",
  async loginWithRedirect({ appState, openUrl, authorizationParams }) {
    if (openUrl) {
      await openUrl("https://tenant.example.test/authorize?response_type=code&state=s&nonce=n&code_challenge=c&code_challenge_method=S256&redirect_uri=" + encodeURIComponent(location.origin));
      sessionStorage.removeItem("mock.signedOut");
      sessionStorage.setItem("mock.callback", JSON.stringify(appState));
      return;
    }
    if (authorizationParams?.prompt !== "login") throw new Error("Expected forced login");
    // Recreate the document, including the router and all in-memory recovery state.
    sessionStorage.setItem("mock.callback", JSON.stringify(appState));
    window.location.assign("/?code=test&state=s");
  },
};

export function Auth0Provider({ children, onRedirectCallback }) {
  useEffect(() => {
    const state = sessionStorage.getItem("mock.callback");
    if (state) {
      sessionStorage.removeItem("mock.callback");
      onRedirectCallback(JSON.parse(state), user);
    }
  }, [onRedirectCallback]);
  return children;
}

export function useAuth0() {
  return session;
}

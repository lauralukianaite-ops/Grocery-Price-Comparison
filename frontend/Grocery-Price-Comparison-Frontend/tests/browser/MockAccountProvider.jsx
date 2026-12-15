import { Auth0Context } from "@auth0/auth0-react";

const signedIn = sessionStorage.getItem("signed-in") === "yes";
const account = {
  isLoading: false,
  isAuthenticated: signedIn,
  user: signedIn ? { sub: "shopper", name: "Test shopper" } : undefined,
  getAccessTokenSilently: async () => {
    if (!signedIn) throw new Error("Guest requested a token");
    return "test-token";
  },
  loginWithRedirect: async ({ appState }) => {
    sessionStorage.setItem("signed-in", "yes");
    window.location.assign(appState.returnTo);
  },
};

export default function MockAccountProvider({ children }) {
  return <Auth0Context.Provider value={account}>{children}</Auth0Context.Provider>;
}

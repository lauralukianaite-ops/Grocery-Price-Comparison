import { useState } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import { useLocation } from "react-router-dom";
import { Button } from "../../components/ui/button";
import PageLoadingFallback from "../../components/layout/PageLoadingFallback";
import { isAccountConfigured } from "./authConfig";

export function SignInButton({ variant = "outline", returnTo }) {
  const { loginWithRedirect } = useAuth0();
  const location = useLocation();
  const [failed, setFailed] = useState(false);

  async function signIn() {
    setFailed(false);
    try {
      await loginWithRedirect({ appState: { returnTo: returnTo ?? (location.pathname + location.search + location.hash) } });
    } catch {
      setFailed(true);
    }
  }

  return (
    <div className="space-y-1">
      <Button type="button" variant={variant} onClick={signIn}>Sign in</Button>
      {failed && <p role="alert" className="text-sm text-destructive">Could not start sign-in. Please try again.</p>}
    </div>
  );
}

export function AccountRequired({ children }) {
  const { isAuthenticated, isLoading, error } = useAuth0();
  if (isAccountConfigured && isLoading) return <PageLoadingFallback />;
  if (isAccountConfigured && isAuthenticated) return children;

  return (
    <main id="main-content" className="mx-auto max-w-[var(--page-content-width)] space-y-3 p-6">
      <h1 className="text-2xl font-semibold">Your account</h1>
      <p className="text-sm text-muted-foreground">
        {!isAccountConfigured
          ? "Sign-in hasn’t been configured for this environment."
          : error ? "Sign-in failed. Please try again." : "Sign in to manage your account and travel settings."}
      </p>
      {isAccountConfigured && <SignInButton />}
    </main>
  );
}

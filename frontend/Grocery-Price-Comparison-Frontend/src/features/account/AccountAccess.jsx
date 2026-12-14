import { useState } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import { Link, Navigate, useLocation } from "react-router-dom";
import PageLoadingFallback from "../../components/layout/PageLoadingFallback";
import { Button, buttonVariants } from "../../components/ui/button";
import { APP_ROUTES } from "../../router/routes";
import { isAccountConfigured } from "./authConfig";
import { signInRecovery } from "./signInRecovery";

export function AccountRequired({ children }) {
  const { isAuthenticated, isLoading } = useAuth0();
  const { pathname, search, hash } = useLocation();
  if (isAccountConfigured && isLoading) return <PageLoadingFallback />;
  if (isAccountConfigured && isAuthenticated) return children;
  const returnTo = pathname + search + hash;
  if (isAccountConfigured && signInRecovery.verifying(returnTo)) return <AccountVerificationError />;
  return <Navigate to={APP_ROUTES.signIn} state={{ returnTo }} replace />;
}

export function AccountVerificationError() {
  const { logout } = useAuth0();
  const [status, setStatus] = useState("idle");

  async function signOut() {
    setStatus("pending");
    signInRecovery.clear();
    try {
      await logout({ logoutParams: { returnTo: window.location.origin } });
    } catch {
      setStatus("error");
    }
  }

  return (
    <main id="main-content" className="mx-auto max-w-md space-y-4 p-6">
      <h1 className="text-2xl font-semibold">We couldn't verify your account</h1>
      <p role="alert">Please sign out and try again later.</p>
      <div className="flex gap-2">
        <Button type="button" disabled={status === "pending"} onClick={signOut}>Sign out</Button>
        <Link to={APP_ROUTES.home} replace onClick={signInRecovery.clear} className={buttonVariants({ variant: "outline" })}>
          Go home
        </Link>
      </div>
      {status === "error" && <p role="alert">Could not sign out. Please try again.</p>}
    </main>
  );
}

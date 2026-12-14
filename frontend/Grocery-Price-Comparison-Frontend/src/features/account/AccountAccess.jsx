import { useState } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import { Link, Navigate, useLocation } from "react-router-dom";
import PageLoadingFallback from "../../components/layout/PageLoadingFallback";
import { Button, buttonVariants } from "../../components/ui/button";
import { APP_ROUTES } from "../../router/routes";
import ApiErrorState from "../../shared/ui/ApiErrorState";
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
    <main id="main-content" tabIndex={-1}>
      <ApiErrorState kind="verification-failed" variant="page">
        <Button type="button" disabled={status === "pending"} onClick={signOut}>
          {status === "pending" ? "Signing out…" : "Sign out"}
        </Button>
        <Link to={APP_ROUTES.home} replace onClick={signInRecovery.clear} className={buttonVariants({ variant: "outline" })}>
          Go home
        </Link>
        {status === "error" && <p role="alert" className="w-full text-sm">Could not sign out. Please try again.</p>}
      </ApiErrorState>
    </main>
  );
}

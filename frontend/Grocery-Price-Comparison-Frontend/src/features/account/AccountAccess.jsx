import { useAuth0 } from "@auth0/auth0-react";
import { Navigate, useLocation } from "react-router-dom";
import PageLoadingFallback from "../../components/layout/PageLoadingFallback";
import { APP_ROUTES } from "../../router/routes";
import { isAccountConfigured } from "./authConfig";

export function AccountRequired({ children }) {
  const { isAuthenticated, isLoading } = useAuth0();
  const { pathname, search, hash } = useLocation();
  if (isAccountConfigured && isLoading) return <PageLoadingFallback />;
  if (isAccountConfigured && isAuthenticated) return children;
  return <Navigate to={APP_ROUTES.signIn} state={{ returnTo: pathname + search + hash }} replace />;
}

import { useAuth0 } from "@auth0/auth0-react";
import { Navigate } from "react-router-dom";
import PageLoadingFallback from "../../components/layout/PageLoadingFallback";
import { APP_ROUTES } from "../../router/routes";
import { isAccountConfigured } from "./authConfig";

export function AccountRequired({ children }) {
  const { isAuthenticated, isLoading } = useAuth0();
  if (isAccountConfigured && isLoading) return <PageLoadingFallback />;
  if (isAccountConfigured && isAuthenticated) return children;
  return <Navigate to={APP_ROUTES.signIn} replace />;
}

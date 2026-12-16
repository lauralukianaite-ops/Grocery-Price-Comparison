import { useCallback, useState } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import { Link } from "react-router-dom";
import { Button, buttonVariants } from "../components/ui/button";
import { AccountRequired } from "../features/account/AccountAccess";
import TravelDefaultsForm from "../features/account/TravelDefaultsForm";
import { getAccount } from "../features/account/accountApi";
import { signInRecovery } from "../features/account/signInRecovery";
import { useAccountApi } from "../features/account/useAccountApi";
import { useSavedTravelSettings } from "../features/account/useSavedTravelSettings";
import UnreadAlertBadge from "../features/watchlist/ui/UnreadAlertBadge";
import { APP_ROUTES } from "../router/routes";
import { useApiRead } from "../shared/api/useApiRead";
import ApiErrorState from "../shared/ui/ApiErrorState";

export default function AccountPage() {
  const { user } = useAuth0();
  return <AccountRequired><AccountSettings key={user?.sub} /></AccountRequired>;
}

function AccountSettings() {
  const { logout } = useAuth0();
  const request = useAccountApi();
  const load = useCallback((signal) => request(getAccount, signal), [request]);
  const account = useApiRead(load);
  const settings = useSavedTravelSettings();
  const [logoutError, setLogoutError] = useState(null);

  async function signOut() {
    setLogoutError(null);
    signInRecovery.clear();
    try {
      await logout({ logoutParams: { returnTo: window.location.origin } });
    } catch (error) {
      setLogoutError(error);
    }
  }

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto min-h-screen max-w-[var(--page-content-width)] space-y-6 p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold">Your account</h1>
          {account.data && <p className="text-sm text-muted-foreground">{account.data.email}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link to={APP_ROUTES.watchlist} className={buttonVariants({ variant: "ghost", className: "max-md:min-h-11" })}>
            Watchlist
          </Link>
          <Link to={APP_ROUTES.savedBaskets} className={buttonVariants({ variant: "ghost" })}>Saved baskets</Link>
          <UnreadAlertBadge linkToInbox />
          <Button type="button" variant="outline" onClick={signOut}>Sign out</Button>
        </div>
      </header>
      <ApiErrorState error={logoutError} message="Could not sign out. Please try again." />
      {account.isLoading && <p role="status">Loading your profile…</p>}
      <ApiErrorState error={account.error} message="Could not load your profile."
        onRetry={account.retry} retryLabel="Retry profile" />
      {settings.isLoading && <p role="status">Loading your travel settings…</p>}
      <ApiErrorState error={settings.error} message="Could not load your travel settings."
        onRetry={settings.retry} retryLabel="Retry travel settings" />
      {settings.data && <TravelDefaultsForm settings={settings.data} />}
    </main>
  );
}

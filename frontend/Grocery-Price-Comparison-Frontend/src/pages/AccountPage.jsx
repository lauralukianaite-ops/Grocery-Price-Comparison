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
import { APP_ROUTES } from "../router/routes";
import { useApiRead } from "../shared/api/useApiRead";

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
  const [logoutError, setLogoutError] = useState(false);

  async function signOut() {
    setLogoutError(false);
    signInRecovery.clear();
    try {
      await logout({ logoutParams: { returnTo: window.location.origin } });
    } catch {
      setLogoutError(true);
    }
  }

  return (
    <main id="main-content" tabIndex={-1} className="mx-auto min-h-screen max-w-[var(--page-content-width)] space-y-6 p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold">Your account</h1>
          {account.data && <p className="text-sm text-muted-foreground">{account.data.email}</p>}
        </div>
        <div className="flex items-center gap-2">
          <Link to={APP_ROUTES.savedBaskets} className={buttonVariants({ variant: "ghost" })}>Saved baskets</Link>
          <Button type="button" variant="outline" onClick={signOut}>Sign out</Button>
        </div>
      </header>
      {logoutError && <p role="alert" className="text-sm text-destructive">Could not sign out. Please try again.</p>}
      {(account.isLoading || settings.isLoading) && <p role="status">Loading your settings…</p>}
      {(account.error || settings.error) && (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-destructive">Could not load your account settings.</p>
          <Button type="button" variant="outline" onClick={() => { account.retry(); settings.retry(); }}>Retry</Button>
        </div>
      )}
      {account.data && settings.data && <TravelDefaultsForm settings={settings.data} />}
    </main>
  );
}

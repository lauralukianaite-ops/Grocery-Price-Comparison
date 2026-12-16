import { ArrowLeft, Plus } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { buttonVariants } from "../components/ui/button";
import { AccountRequired } from "../features/account/AccountAccess";
import AlertInbox from "../features/watchlist/ui/AlertInbox";
import AlertSettingsForm from "../features/watchlist/ui/AlertSettingsForm";
import UnreadAlertBadge from "../features/watchlist/ui/UnreadAlertBadge";
import WatchlistItems from "../features/watchlist/ui/WatchlistItems";
import { APP_ROUTES, getWatchlistTab, WATCHLIST_SECTIONS } from "../router/routes";

export default function WatchlistPage() {
  const { search } = useLocation();
  const tab = getWatchlistTab(search);
  return (
    <AccountRequired>
      <main id="main-content" tabIndex={-1} className="mx-auto max-w-[1108px] px-4 pt-4 pb-12 text-sm sm:px-6 sm:pt-7">
        <Link to={APP_ROUTES.account}
          className="inline-flex min-h-11 items-center gap-2 rounded-sm text-muted-foreground hover:text-foreground focus-visible:outline-ring">
          <ArrowLeft aria-hidden="true" className="size-4" />
          Account
        </Link>
        <header className="mt-1 flex flex-col gap-4 min-[601px]:flex-row min-[601px]:items-center min-[601px]:justify-between">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">Watchlist</h1>
            <p className="mt-2 text-muted-foreground">Track prices at the stores you choose.</p>
          </div>
          <Link to={APP_ROUTES.products} className={buttonVariants({ size: "lg", className: "min-h-11 px-4 min-[821px]:min-h-10" })}>
            <Plus aria-hidden="true" />
            Add products
          </Link>
        </header>
        <nav aria-label="Watchlist" className="my-6 flex gap-5 border-b border-border">
          {WATCHLIST_SECTIONS.map((section) => (
            <Link key={section.tab} to={section.to} aria-current={tab === section.tab ? "page" : undefined}
              className="-mb-px flex min-h-12 flex-1 items-center justify-center gap-1.5 border-b-2 border-transparent px-1 font-medium text-muted-foreground hover:text-foreground focus-visible:outline-ring aria-[current=page]:border-foreground aria-[current=page]:text-foreground min-[601px]:flex-none">
              {section.label}
              {section.tab === "alerts" && <UnreadAlertBadge />}
            </Link>
          ))}
        </nav>
        {tab === "items" && <WatchlistItems />}
        {tab === "alerts" && <AlertInbox />}
        {tab === "settings" && <AlertSettingsForm />}
      </main>
    </AccountRequired>
  );
}

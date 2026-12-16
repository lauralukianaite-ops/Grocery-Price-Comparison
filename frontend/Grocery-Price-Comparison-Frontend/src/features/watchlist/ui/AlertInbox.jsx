import { useRef, useState } from "react";
import { Bell, BellOff, CheckCheck, RefreshCw } from "lucide-react";
import { Link } from "react-router-dom";
import { Button, buttonVariants } from "../../../components/ui/button";
import { Skeleton } from "../../../components/ui/skeleton";
import { cn } from "../../../lib/utils";
import { APP_ROUTES, getProductRoute } from "../../../router/routes";
import ApiErrorState from "../../../shared/ui/ApiErrorState";
import { formatPrice } from "../../catalog/productFormatting";
import { useAlertSettings, useWatchlistAlerts } from "../model/useWatchlistSession";

const localTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function AlertRow({ alert, busy, pending, failed, onRead }) {
  const { id, itemId, itemName, storeName, price, targetPrice, createdAt, isRead } = alert;
  const date = createdAt && new Date(createdAt);
  const timestamp = date && !Number.isNaN(date.getTime()) ? localTime.format(date) : null;
  const action = failed ? "Retry" : "Mark as read";
  return (
    <li data-alert-id={id} className={cn(
      "grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 gap-y-2 p-4 sm:px-6 min-[821px]:grid-cols-[auto_minmax(0,1fr)_auto] min-[821px]:gap-x-4 min-[821px]:py-5",
      !isRead && "bg-emerald-50/50",
    )}>
      <span className={cn("grid size-9 place-items-center rounded-full",
        isRead ? "bg-muted text-muted-foreground" : "bg-emerald-100 text-emerald-800")}>
        <Bell className="size-4" aria-hidden="true" />
      </span>
      <div className="space-y-1.5 [overflow-wrap:anywhere]">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold">
          {itemId ? (
            <Link to={getProductRoute(itemId)}
              className="inline-flex min-h-11 max-w-full items-center rounded-sm underline-offset-4 hover:underline focus-visible:outline-ring min-[821px]:min-h-0">
              {itemName}
            </Link>
          ) : <span>{itemName}</span>}
          {!isRead && <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">Unread</span>}
        </div>
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span>{storeName}</span>
          <strong className="text-base font-semibold tabular-nums">
            <span className="sr-only">Price then </span>{formatPrice(price)}
          </strong>
          <span className="text-muted-foreground tabular-nums">
            {targetPrice == null ? "Target unavailable" : `Target then ${formatPrice(targetPrice)}`}
          </span>
        </div>
        <p className="text-[13px] text-muted-foreground">
          {timestamp ? <time dateTime={createdAt}>{timestamp}</time> : "Time unavailable"}
        </p>
      </div>
      {!isRead && (
        <div className="col-start-2 self-center min-[821px]:col-start-3">
          {failed && <p role="alert" className="mb-1 text-red-700">Couldn’t mark as read.</p>}
          <Button variant="outline" className="min-h-11 aria-disabled:opacity-50 min-[821px]:min-h-9"
            disabled={busy} focusableWhenDisabled aria-busy={pending}
            aria-label={`${action} — ${itemName} at ${storeName}, ${timestamp ?? "time unavailable"}`}
            onClick={(event) => onRead(event, id)}>
            {pending ? "Marking…" : action}
          </Button>
        </div>
      )}
    </li>
  );
}

function EmptyInbox({ off }) {
  return (
    <div className="rounded-2xl border border-border px-5 py-12 text-center">
      {off ? <BellOff aria-hidden="true" className="mx-auto mb-4 size-7 text-muted-foreground" />
        : <Bell aria-hidden="true" className="mx-auto mb-4 size-7 text-muted-foreground" />}
      <h3 className="text-base font-semibold">No price alerts yet.</h3>
      <p className="mt-1 mb-5 text-muted-foreground">
        {off ? "In-app alerts are off. Turn them on for future price checks."
          : "Set a target on a watched product to get started."}
      </p>
      <Link to={off ? APP_ROUTES.watchlistSettings : APP_ROUTES.watchlist}
        className={buttonVariants({ variant: "outline", className: "min-h-11" })}>
        {off ? "Manage settings" : "View items"}
      </Link>
    </div>
  );
}

export default function AlertInbox() {
  const inbox = useWatchlistAlerts();
  if (!inbox.subject) return <ApiErrorState kind="verification-failed" />;
  return <Inbox key={inbox.subject} inbox={inbox} />;
}

function Inbox({ inbox }) {
  const { alerts, unreadCount, isLoading, isRefreshing, error, refresh, pending, unconfirmed,
    mutationError, watchError, refreshWatches } = inbox;
  const preferences = useAlertSettings();
  const summary = useRef(null);
  const list = useRef(null);
  const [lastId, setLastId] = useState();
  const [removed, setRemoved] = useState(false);
  const off = !preferences.error && !preferences.unconfirmed && preferences.settings?.inAppAlertsEnabled === false;
  const busy = !!pending || unconfirmed || isRefreshing;
  const failed = mutationError && mutationError.status !== 404;
  const denied = mutationError?.status === 403;
  const bulkFailed = failed && !denied && lastId === null;

  // Keep the reader's place if they moved on while the request was in flight.
  function restoreFocus(trigger, id) {
    requestAnimationFrame(() => {
      if (document.activeElement !== trigger && document.activeElement !== document.body) return;
      const row = `[data-alert-id="${id}"]`;
      const next = id && list.current?.querySelector(`${row} button, ${row} ~ li button`);
      (next || summary.current)?.focus();
    });
  }

  async function retryRead(event) {
    const trigger = event.currentTarget;
    await refresh();
    if (!trigger.isConnected) restoreFocus(trigger, unconfirmed ? lastId : null);
  }

  async function mark(event, id = null) {
    const trigger = event.currentTarget;
    setLastId(id);
    setRemoved(false);
    const result = await (id === null ? inbox.markAllRead() : inbox.markRead(id));
    if (result.error?.status === 404) {
      setRemoved(true);
      restoreFocus(trigger);
    } else if (result.status === "success") {
      restoreFocus(trigger, id);
    }
  }

  if (isLoading) {
    return (
      <div role="status" className="space-y-3">
        <span className="sr-only">Loading price alerts…</span>
        <Skeleton className="h-10 w-40" />
        {[1, 2, 3].map((row) => <Skeleton key={row} className="h-28 rounded-2xl" />)}
      </div>
    );
  }

  if (!alerts) {
    return <ApiErrorState error={error} onRetry={retryRead}
      message={error?.status === 403 || error?.status === 401 ? undefined : "Couldn’t load price alerts."} />;
  }

  return (
    <section aria-label="Price alerts" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 ref={summary} tabIndex={-1} aria-live="polite" aria-atomic="true"
          className="rounded-sm font-medium focus-visible:outline-ring">
          {unreadCount ? `${unreadCount} unread` : "All caught up"}
        </h2>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" className="size-11 aria-disabled:opacity-50 min-[821px]:size-9"
            aria-label="Refresh alerts" title="Refresh alerts" disabled={busy} focusableWhenDisabled
            onClick={() => { setRemoved(false); refresh(); }}>
            <RefreshCw aria-hidden="true" className={isRefreshing ? "motion-safe:animate-spin" : undefined} />
          </Button>
          <Button variant="outline" className="min-h-11 aria-disabled:opacity-50 min-[821px]:min-h-9"
            disabled={busy || !unreadCount} focusableWhenDisabled={busy} aria-busy={!!pending?.all}
            onClick={(event) => mark(event)}>
            <CheckCheck aria-hidden="true" />
            {pending?.all ? "Marking…" : bulkFailed ? "Retry marking all as read" : "Mark all as read"}
          </Button>
        </div>
      </div>
      {isRefreshing && <p role="status" className="sr-only">Refreshing alerts…</p>}
      {unconfirmed ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-4">
          <p role="alert">We couldn’t confirm your changes.</p>
          <Button variant="outline" className="min-h-11" focusableWhenDisabled disabled={isRefreshing}
            onClick={retryRead}>Check again</Button>
        </div>
      ) : error && (
        <ApiErrorState error={error} onRetry={retryRead} isRetrying={!!pending}
          message="Couldn’t refresh alerts. This history may be out of date." />
      )}
      {removed && <p role="status">This alert has already been removed.</p>}
      {denied && <ApiErrorState error={mutationError} />}
      {bulkFailed && <p role="alert" className="text-red-700">Couldn’t mark all alerts as read. Review the list before retrying.</p>}
      {preferences.error && <ApiErrorState error={preferences.error} onRetry={preferences.refresh}
        message="Couldn’t check your notification settings." />}
      {off && alerts.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-3 rounded-xl bg-muted px-4 py-2">
          <BellOff aria-hidden="true" className="size-4" />
          <p>In-app alerts are off. Turning them on affects future price checks.</p>
          <Link className="inline-flex min-h-11 items-center font-medium underline underline-offset-2"
            to={APP_ROUTES.watchlistSettings}>Manage settings</Link>
        </div>
      )}
      {watchError && alerts.length > 0 && <ApiErrorState error={watchError} onRetry={refreshWatches}
        message="Couldn’t load product links. You can still read your alerts." />}
      {alerts.length === 0 ? <EmptyInbox off={off} /> : (
        <ul ref={list} aria-label="Alert history" className="divide-y divide-border overflow-hidden rounded-2xl border border-border">
          {alerts.map((alert) => (
            <AlertRow key={alert.id} alert={alert} busy={busy} pending={pending?.alertId === alert.id}
              failed={failed && !denied && lastId === alert.id} onRead={mark} />
          ))}
        </ul>
      )}
    </section>
  );
}

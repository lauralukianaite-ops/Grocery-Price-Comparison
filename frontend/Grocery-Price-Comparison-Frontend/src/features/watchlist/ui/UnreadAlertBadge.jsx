import { Link } from "react-router-dom";
import { Badge } from "../../../components/ui/badge";
import { buttonVariants } from "../../../components/ui/button";
import { APP_ROUTES } from "../../../router/routes";
import { useWatchlistAlerts } from "../model/useWatchlistSession";

export default function UnreadAlertBadge({ linkToInbox = false }) {
  const { unreadCount } = useWatchlistAlerts({ optional: true });
  if (!unreadCount) return null;

  const badge = (
    <>
      <Badge aria-hidden="true" className="min-w-5 bg-emerald-100 px-1.5 text-emerald-900 tabular-nums">
        {unreadCount > 99 ? "99+" : unreadCount}
      </Badge>
      <span className="sr-only">{unreadCount} unread price {unreadCount === 1 ? "alert" : "alerts"}</span>
    </>
  );

  if (!linkToInbox) return badge;
  return (
    <Link to={APP_ROUTES.watchlistAlerts} className={buttonVariants({ variant: "ghost", className: "max-md:min-h-11" })}>
      View alerts
      {badge}
    </Link>
  );
}

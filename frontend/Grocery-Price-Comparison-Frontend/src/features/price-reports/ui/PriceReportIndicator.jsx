import { useState } from "react";
import { Users } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { Button } from "../../../components/ui/button";
import { Dialog, DialogTrigger } from "../../../components/ui/dialog";
import { APP_ROUTES, getBasketResultRoute } from "../../../router/routes";
import { priceReportKey } from "../model/priceReportStore";
import { usePriceReports } from "../model/usePriceReports";
import PriceReportDialog from "./PriceReportDialog";
import PriceReportForm from "./PriceReportForm";

export default function PriceReportIndicator(props) {
  const key = priceReportKey(props.itemId, props.storeId);
  return key ? <OfferReports key={key} {...props} reportKey={key} /> : null;
}

function OfferReports({
  itemId, itemName, storeId, storeName, unitPrice, priceLabel, priceReportCount, reportKey, basketId, allowReturn = true,
}) {
  const { pathname, search, hash, state } = useLocation();
  const navigate = useNavigate();
  const [opened, setOpened] = useState(false);
  const params = new URLSearchParams(search);
  const returning = allowReturn && params.get("priceReport") === reportKey;
  const open = opened || returning;
  const history = usePriceReports({ itemId, storeId, priceReportCount, open });
  const { count } = history;
  const label = count == null ? "View price reports" : `${count} price ${count === 1 ? "report" : "reports"}`;

  function changeOpen(next) {
    setOpened(next);
    if (!next && returning) {
      params.delete("priceReport");
      navigate({ pathname, search: params.toString(), hash }, { replace: true, state });
    }
  }

  // The draft basket loses its calculated result on navigation. Return to its snapshot.
  const path = pathname === APP_ROUTES.basket && basketId ? getBasketResultRoute(basketId) : pathname;
  params.set("priceReport", reportKey);

  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogTrigger
        render={<Button type="button" variant="ghost" size="sm" className="gap-1.5 text-muted-foreground" />}
        aria-label={`${label} for ${itemName} at ${storeName} in the last 7 days`}
      >
        <Users aria-hidden="true" />
        {label}
      </DialogTrigger>
      <PriceReportDialog
        itemName={itemName}
        storeName={storeName}
        unitPrice={unitPrice}
        priceLabel={priceLabel}
        history={history}
      >
        {open && (
          <PriceReportForm
            itemId={Number(itemId)}
            storeId={Number(storeId)}
            returnTo={`${path}?${params}${hash}`}
            refresh={history.refreshAfterSubmission}
          />
        )}
      </PriceReportDialog>
    </Dialog>
  );
}

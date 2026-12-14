import { useState } from "react";
import { Users } from "lucide-react";
import { Button } from "../../../components/ui/button";
import { Dialog, DialogTrigger } from "../../../components/ui/dialog";
import { priceReportKey } from "../model/priceReportStore";
import { usePriceReports } from "../model/usePriceReports";
import PriceReportDialog from "./PriceReportDialog";

export default function PriceReportIndicator(props) {
  const key = priceReportKey(props.itemId, props.storeId);
  return key ? <OfferReports key={key} {...props} /> : null;
}

function OfferReports({ itemId, itemName, storeId, storeName, unitPrice, priceLabel, priceReportCount }) {
  const [open, setOpen] = useState(false);
  const history = usePriceReports({ itemId, storeId, priceReportCount, open });
  const { count } = history;
  const label = count == null ? "View price reports" : `${count} price ${count === 1 ? "report" : "reports"}`;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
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
      />
    </Dialog>
  );
}

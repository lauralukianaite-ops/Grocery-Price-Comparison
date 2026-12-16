import { Button } from "../../../components/ui/button";
import {
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../../../components/ui/dialog";
import { formatPrice } from "../../catalog/productFormatting";

const reportTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Vilnius",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

export function PriceReportHistory({ reports, isLoading, error, refresh }) {
  if (isLoading) {
    return <p role="status" className="py-5 text-center text-muted-foreground">Loading price reports…</p>;
  }
  if (error) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 py-3">
        <p role="alert" className="text-destructive">Could not load price reports.</p>
        <Button type="button" size="sm" variant="outline" onClick={refresh}>Retry</Button>
      </div>
    );
  }
  if (!reports) return null;
  if (!reports.length) {
    return (
      <p role="status" className="rounded-lg border border-dashed border-border px-4 py-6 text-center text-muted-foreground">
        No one has reported a price for this offer in the last 7 days.
      </p>
    );
  }

  return (
    <div
      role="region"
      aria-label="Price reports from the last 7 days"
      tabIndex={0}
      className="min-h-20 max-h-[min(40dvh,18rem)] overflow-y-auto rounded-lg border border-border outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <table className="w-full text-left tabular-nums">
        <thead className="sticky top-0 bg-muted text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="px-3 py-2 font-medium">Date and time</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">Reported price</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {reports.map(({ reportedAtUtc, reportedPrice }, index) => {
            const date = new Date(reportedAtUtc);
            return (
              <tr key={`${reportedAtUtc}-${index}`}>
                <td className="px-3 py-2.5">
                  {Number.isNaN(date.getTime()) ? "Time unavailable" : (
                    <time dateTime={reportedAtUtc}>{reportTime.format(date)}</time>
                  )}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right font-medium">{formatPrice(reportedPrice)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function PriceReportDialog({ itemName, storeName, unitPrice, priceLabel = "Listed price", history, children }) {
  return (
    <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-3 overflow-y-auto sm:max-w-md sm:gap-4 sm:p-6">
      <DialogHeader className="gap-1 pr-8">
        <DialogTitle className="text-lg">Price reports</DialogTitle>
        <DialogDescription>Last 7 days · Vilnius time</DialogDescription>
      </DialogHeader>
      <div className="flex flex-wrap items-end justify-between gap-3 border-t border-border pt-3 sm:pt-4">
        <div className="min-w-0 flex-1 basis-36 [overflow-wrap:anywhere]">
          <p className="font-semibold">{itemName}</p>
          <p className="text-muted-foreground">{storeName}</p>
        </div>
        <div className="text-right">
          <p className="text-xs text-muted-foreground">{priceLabel}</p>
          <p className="text-base font-semibold tabular-nums">{formatPrice(unitPrice)}</p>
        </div>
      </div>
      <PriceReportHistory {...history} />
      <p className="text-xs leading-relaxed text-muted-foreground">
        Shoppers’ prices may vary by branch. Reports don’t change listed prices or basket totals.
      </p>
      {children}
    </DialogContent>
  );
}

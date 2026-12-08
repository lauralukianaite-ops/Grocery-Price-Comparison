import { Button } from "../../../components/ui/button";

export default function DiscountCheckNotice({ checks }) {
  if (!checks.unavailable) return null;

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground" role="status">
      <span>Some discounts could not be checked.</span>
      <Button type="button" size="sm" variant="outline" onClick={checks.retry}>Retry discount checks</Button>
    </div>
  );
}

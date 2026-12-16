import { CircleCheck, CircleX, TriangleAlert } from "lucide-react";
import { Badge } from "../../../components/ui/badge";
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from "../../../components/ui/popover";
import { formatDiscountPercentage, formatDiscountVerdict } from "../productFormatting";

const presentations = {
  Real: {
    icon: CircleCheck,
    colors: "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
    explanation: "The price is below this store’s 30-day low before the promotion. The advertised original price is at or below that low.",
  },
  Exaggerated: {
    icon: TriangleAlert,
    colors: "bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-200",
    explanation: "The price is below this store’s 30-day low before the promotion, but the advertised original price is higher than that low.",
  },
  False: {
    icon: CircleX,
    colors: "bg-red-50 text-red-800 dark:bg-red-950 dark:text-red-200",
    explanation: "This store already offered the same price or less in the 30 days before the promotion, or the promotion has lasted at least 30 days.",
  },
};

// The badge opens a popover, so place it outside product links and other buttons.
export default function DiscountVerdictBadge({ verdict, storeName, percentage }) {
  const label = formatDiscountVerdict(verdict);
  if (!label) return null;

  const { icon: Icon, colors, explanation } = presentations[verdict];
  const title = storeName ? `${label} at ${storeName}` : label;

  return (
    <Popover>
      <Badge
        render={<PopoverTrigger type="button" openOnHover />}
        className={`h-auto min-h-7 max-w-full cursor-help gap-1.5 whitespace-normal text-left ${colors}`}
      >
        <Icon aria-hidden="true" className="shrink-0" />
        <span className="min-w-0 text-xs font-medium wrap-anywhere">
          {title}
          {verdict === "Real" && percentage > 0 && (
            <span className="whitespace-nowrap"> {formatDiscountPercentage(percentage)}</span>
          )}
        </span>
      </Badge>
      <PopoverContent className="max-w-[calc(100vw-2rem)] gap-1 p-3 dark:bg-neutral-900 dark:text-neutral-50">
        <PopoverTitle className="wrap-anywhere">{title}</PopoverTitle>
        <PopoverDescription className="dark:text-neutral-300">{explanation}</PopoverDescription>
      </PopoverContent>
    </Popover>
  );
}

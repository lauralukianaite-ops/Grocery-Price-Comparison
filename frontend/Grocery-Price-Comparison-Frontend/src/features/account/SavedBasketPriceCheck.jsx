const dateFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium" });
const timestampFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" });

export default function SavedBasketPriceCheck({ timestamp, showTime = false }) {
  const date = new Date(timestamp);
  if (!timestamp || Number.isNaN(date.getTime())) return "Prices checked";

  const formatter = showTime ? timestampFormatter : dateFormatter;
  return <>Prices checked <time dateTime={timestamp}>{formatter.format(date)}</time></>;
}

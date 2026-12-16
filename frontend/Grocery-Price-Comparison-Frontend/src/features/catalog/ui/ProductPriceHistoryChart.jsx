import { TrendingUp } from "lucide-react";
import { CartesianGrid, Curve, Line, LineChart, XAxis, YAxis } from "recharts";
import { Badge } from "../../../components/ui/badge";
import { Card, CardContent, CardHeader } from "../../../components/ui/card";
import { ChartContainer, ChartTooltip } from "../../../components/ui/chart";
import { buildPriceHistoryModel } from "../model/priceHistory.js";
import { formatPrice } from "../productFormatting";

const SERIES_COLORS = [
  "#171717",
  "#16a34a",
  "#2563eb",
  "#ea580c",
  "#9333ea",
  "#0891b2",
];

const shortDateFormatter = new Intl.DateTimeFormat("en", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

const longDateFormatter = new Intl.DateTimeFormat("en", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

function OriginalPricePath({ points, runs, stroke }) {
  // Adjacent chart rows can be days apart. Leave isolated originals as dots.
  return runs.map(({ start, end }) => end - start > 1 && (
    <Curve
      key={start}
      className="original-price-segment"
      points={points.slice(start, end)}
      type="linear"
      stroke={stroke}
      strokeWidth={2}
      strokeDasharray="6 4"
      fill="none"
    />
  ));
}

function StoreLabel({ store }) {
  return (
    <span className="flex min-w-0 items-center gap-2 font-medium">
      <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: store.color }} />
      <span className="wrap-anywhere">{store.name}</span>
    </span>
  );
}

function PriceKey({ original = false }) {
  return (
    <span className="flex items-center gap-1.5">
      <svg aria-hidden="true" width="32" height="12" stroke="currentColor" strokeWidth="2">
        <path d="M0 6H32" strokeDasharray={original ? "6 4" : undefined} />
        <circle cx="16" cy="6" r="3.5" fill={original ? "var(--card)" : "currentColor"} />
      </svg>
      {original ? "Original price" : "Offered price"}
    </span>
  );
}

function HistoryTooltip({ active, payload, stores }) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;

  return (
    <div
      role="status"
      className="grid w-44 gap-1.5 rounded-lg border border-border bg-popover p-2.5 text-xs text-popover-foreground shadow-md"
    >
      <p className="font-medium">{longDateFormatter.format(Date.parse(row.recordedAt))}</p>
      {stores.map((store) => {
        const price = row[store.key];
        const original = row[store.originalKey];
        if (price == null) return null;
        return (
          <div key={store.key} className="grid gap-0.5 border-t border-border pt-1.5">
            <StoreLabel store={store} />
            <dl className="grid grid-cols-[1fr_auto] gap-x-2 tabular-nums">
              <dt className="text-muted-foreground">{original == null ? "Price" : "Discounted"}</dt>
              <dd className="text-right font-medium">{formatPrice(price)}</dd>
              {original != null && (
                <>
                  <dt className="text-muted-foreground">Original</dt>
                  <dd className="text-right">{formatPrice(original)}</dd>
                </>
              )}
            </dl>
          </div>
        );
      })}
    </div>
  );
}

export default function ProductPriceHistoryChart({ priceHistory = [] }) {
  const { data, series } = buildPriceHistoryModel(priceHistory);
  const stores = series.map((store, index) => ({
    ...store,
    color: SERIES_COLORS[index % SERIES_COLORS.length],
  }));
  const discountedStores = stores.filter((store) => store.originalRuns.length > 0);
  const hasDiscounts = discountedStores.length > 0;
  const config = Object.fromEntries(
    stores.map(({ key, name, color }) => [key, { label: name, color }]),
  );

  return (
    <section className="mt-10" aria-labelledby="price-history-title">
      <Card>
        <CardHeader className="flex flex-row items-start justify-between gap-4">
          <div>
            <h2
              id="price-history-title"
              className="flex items-center gap-2 text-base font-medium leading-snug"
            >
              <TrendingUp className="size-5" aria-hidden="true" />
              Price history
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {hasDiscounts
                ? "Compare each store’s offers with its advertised original prices. Dates are in UTC."
                : "Track each store’s offered price over time. Dates are in UTC."}
            </p>
          </div>
          {data.length > 0 && (
            <Badge variant="secondary">
              {data.length} {data.length === 1 ? "date" : "dates"}
            </Badge>
          )}
        </CardHeader>
        <CardContent>
          {data.length > 0 ? (
            <>
              <ChartContainer config={config} className="h-72 w-full aspect-auto sm:h-80">
                <LineChart
                  accessibilityLayer
                  aria-label="Price history by store"
                  data={data}
                  margin={{ top: 12, right: 20, left: 0, bottom: 8 }}
                >
                  <CartesianGrid vertical={false} />
                  <XAxis
                    dataKey="recordedAt"
                    axisLine={false}
                    tickLine={false}
                    minTickGap={28}
                    tickMargin={10}
                    tickFormatter={(value) => shortDateFormatter.format(Date.parse(value))}
                  />
                  <YAxis
                    axisLine={false}
                    tickLine={false}
                    width={64}
                    domain={["auto", "auto"]}
                    tickFormatter={formatPrice}
                  />
                  <ChartTooltip
                    cursor={{ stroke: "var(--border)" }}
                    content={<HistoryTooltip stores={stores} />}
                  />
                  {stores.map((store) => (
                    <Line
                      key={store.key}
                      dataKey={store.key}
                      type="monotone"
                      stroke={`var(--color-${store.key})`}
                      strokeWidth={2}
                      dot={{ r: 3, fill: store.color }}
                      activeDot={{ r: 5 }}
                      connectNulls
                      isAnimationActive={false}
                    />
                  ))}
                  {discountedStores.map((store) => (
                    <Line
                      key={store.originalKey}
                      dataKey={store.originalKey}
                      stroke={`var(--color-${store.key})`}
                      strokeWidth={2}
                      shape={<OriginalPricePath runs={store.originalRuns} />}
                      dot={{ className: "original-price-dot", r: 4, fill: "var(--card)" }}
                      activeDot={{ r: 5, fill: "var(--card)", stroke: store.color }}
                      isAnimationActive={false}
                    />
                  ))}
                </LineChart>
              </ChartContainer>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-xs">
                <ul aria-label="Stores" className="flex flex-wrap gap-x-5 gap-y-2">
                  {stores.map((store) => (
                    <li key={store.key}><StoreLabel store={store} /></li>
                  ))}
                </ul>
                {hasDiscounts && (
                  <div className="flex flex-wrap gap-x-4 gap-y-2 text-muted-foreground">
                    <PriceKey />
                    <PriceKey original />
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="rounded-lg border border-dashed px-4 py-12 text-center">
              <p className="text-sm font-medium">No price history yet</p>
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}

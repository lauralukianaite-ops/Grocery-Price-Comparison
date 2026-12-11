import { SlidersHorizontal } from "lucide-react";
import { Input } from "../../../components/ui/input";
import { Card, CardContent, CardHeader } from "../../../components/ui/card";

function TravelNumber({ label, value, onChange, min = 0 }) {
  return (
    <label className="space-y-1 text-sm">
      <span>{label}</span>
      <Input type="number" min={min} step="any" value={value}
        onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}

export default function BasketTravelSettings({
  settings, maximumStores, onSettingsChange, onMaximumStoresChange,
}) {
  return (
    <Card className="gap-0 py-0 shadow-sm">
      <CardHeader className="rounded-t-xl border-b bg-muted/25 py-4">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="size-4 text-primary" aria-hidden="true" />
            <h2 className="font-semibold">Trip settings</h2>
        </div>
      </CardHeader>
      <CardContent className="space-y-4 py-4">
        <label className="grid gap-1.5 text-sm font-medium">
          <span>Maximum stores to visit</span>
          <select
            className="h-9 max-w-28 rounded-md border bg-background px-2"
            value={maximumStores}
            onChange={(event) => onMaximumStoresChange(Number(event.target.value))}
          >
            {[1, 2, 3].map((limit) => <option key={limit} value={limit}>{limit}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-2 rounded-lg border bg-muted/30 p-3 text-sm font-medium">
          <input type="checkbox" checked={settings.enabled}
            className="size-4 accent-primary"
            onChange={(event) => onSettingsChange({ enabled: event.target.checked })} />
          Include travel in the basket total
        </label>
        {settings.enabled && (
          <fieldset className="space-y-4">
            <legend className="sr-only">Travel costs</legend>
            <label className="grid gap-1 text-sm sm:max-w-xs">
              Cost calculation
              <select className="h-9 rounded-md border bg-background px-2" value={settings.mode}
                onChange={(event) => onSettingsChange({ mode: event.target.value })}>
                <option value="rate">Cost per km</option>
                <option value="fuel">Fuel consumption and price</option>
              </select>
            </label>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              {settings.mode === "rate" ? (
                <TravelNumber label="Cost per km (€)" value={settings.rate} onChange={(rate) => onSettingsChange({ rate })} />
              ) : (
                <>
                  <TravelNumber label="Fuel consumption (L/100 km)" value={settings.consumption} onChange={(consumption) => onSettingsChange({ consumption })} />
                  <TravelNumber label="Fuel price (€/L)" value={settings.fuelPrice} onChange={(fuelPrice) => onSettingsChange({ fuelPrice })} />
                </>
              )}
              <TravelNumber
                label="Maximum one-way distance (km)"
                min={0.01}
                value={settings.maxKm}
                onChange={(maxKm) => onSettingsChange({ maxKm })}
              />
            </div>
            <p className="text-sm text-muted-foreground">
              Each store must be within this distance from your starting point.
              The full trip can be up to twice this distance.
            </p>
          </fieldset>
        )}
      </CardContent>
    </Card>
  );
}

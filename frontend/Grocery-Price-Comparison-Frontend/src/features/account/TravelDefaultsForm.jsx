import { useCallback, useState } from "react";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardHeader } from "../../components/ui/card";
import { Input } from "../../components/ui/input";
import { classifyApiError, isTransientApiError } from "../../shared/api/apiErrors";
import ApiErrorState from "../../shared/ui/ApiErrorState";
import AccountStartingPoint from "./AccountStartingPoint";
import { saveUserSettings } from "./accountApi";
import { useAccountApi } from "./useAccountApi";
import { readTripDefaults, toUserSettings } from "./userTravelSettings";

function TravelNumber({ label, name, value, onChange, min = 0 }) {
  return (
    <label className="grid gap-1 text-sm">
      {label}
      <Input type="number" step="any" min={min} name={name} value={value} onChange={onChange} />
    </label>
  );
}

export default function TravelDefaultsForm({ settings }) {
  const [draft, setDraft] = useState(() => readTripDefaults(settings));
  const [status, setStatus] = useState({});
  const request = useAccountApi();
  const { point, travel, maximumStores } = draft;
  const errorKind = status.error && classifyApiError(status.error);
  const disabled = status.pending || errorKind === "forbidden";

  const changePoint = useCallback((nextPoint) => {
    setDraft((previous) => ({ ...previous, point: nextPoint }));
    setStatus({});
  }, []);

  function changeTravel(event) {
    const { name, value } = event.target;
    setDraft((previous) => ({ ...previous, travel: { ...previous.travel, [name]: value } }));
    setStatus({});
  }

  function changeMaximumStores(event) {
    const limit = Number(event.target.value);
    setDraft((previous) => ({ ...previous, maximumStores: limit }));
    setStatus({});
  }

  async function save(event) {
    event.preventDefault();
    if (disabled) return;
    let payload;
    try {
      payload = toUserSettings(draft);
    } catch (error) {
      setStatus({ validation: error.message });
      return;
    }
    setStatus({ pending: true });
    try {
      const saved = await request((options) => saveUserSettings(payload, options), undefined, "save-settings");
      setDraft(readTripDefaults(saved));
      setStatus({ saved: true });
    } catch (error) {
      setStatus(error?.status === 400 ? { validation: error.message } : { error });
    }
  }

  return (
    <form className="space-y-4" onSubmit={save}>
      <fieldset disabled={disabled} inert={disabled} className="grid items-start gap-6 lg:grid-cols-2">
        <legend className="sr-only">Default travel settings</legend>
        <AccountStartingPoint point={point} onChange={changePoint} />
        <Card>
          <CardHeader><h2 className="font-semibold">Default trip settings</h2></CardHeader>
          <CardContent className="space-y-4">
            <label className="grid gap-1 text-sm">
              Maximum stores to visit
              <select className="h-9 max-w-28 rounded-md border bg-background px-2"
                value={maximumStores} onChange={changeMaximumStores}>
                {[1, 2, 3].map((limit) => <option key={limit} value={limit}>{limit}</option>)}
              </select>
            </label>
            <label className="grid gap-1 text-sm">
              Cost calculation
              <select className="h-9 rounded-md border bg-background px-2" name="mode"
                value={travel.mode} onChange={changeTravel}>
                <option value="rate">Cost per km</option>
                <option value="fuel">Fuel consumption and price</option>
              </select>
            </label>
            {travel.mode === "rate" ? (
              <TravelNumber label="Cost per km (€)" name="rate" value={travel.rate} onChange={changeTravel} />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <TravelNumber label="Fuel consumption (L/100 km)" name="consumption" value={travel.consumption} onChange={changeTravel} />
                <TravelNumber label="Fuel price (€/L)" name="fuelPrice" value={travel.fuelPrice} onChange={changeTravel} />
              </div>
            )}
            <TravelNumber label="Maximum one-way distance (km)" name="maxKm"
              value={travel.maxKm} min={0.01} onChange={changeTravel} />
          </CardContent>
        </Card>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={disabled}>
          {status.pending ? "Saving…" : isTransientApiError(errorKind) ? "Retry saving settings" : "Save travel settings"}
        </Button>
        {status.saved && <p role="status" className="text-sm">Travel settings saved.</p>}
        {status.validation && <p role="alert" className="text-sm text-destructive">{status.validation}</p>}
      </div>
      <ApiErrorState kind={errorKind} message="Could not save your travel settings." />
    </form>
  );
}

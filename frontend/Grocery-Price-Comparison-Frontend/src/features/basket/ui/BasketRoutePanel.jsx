import { useCallback, useEffect, useRef, useState } from "react";
import { LocateFixed, MapPin, Route } from "lucide-react";
import { Button } from "../../../components/ui/button";
import { Card, CardContent, CardHeader } from "../../../components/ui/card";
import { getStartingPointQuery } from "../../location/api/googleMaps";
import { useCurrentLocation } from "../../location/model/useCurrentLocation";
import { useGoogleMaps } from "../../location/model/useGoogleMaps";
import StartingPointInput from "../../location/ui/StartingPointInput";
import StartingPointMap from "../../location/ui/StartingPointMap";

export default function BasketRoutePanel({ point, stops, addressDraft, onAddressDraftChange, onOriginChange }) {
  const { libraries, status, reportError } = useGoogleMaps();
  const { error: locationError, isRequesting, requestCurrentLocation } = useCurrentLocation();
  const [picking, setPicking] = useState(false);
  const [isFindingAddress, setIsFindingAddress] = useState(false);
  const [addressError, setAddressError] = useState("");
  const requestVersion = useRef(0);
  const address = addressDraft ?? point?.address ?? "";

  useEffect(() => () => {
    requestVersion.current++;
  }, []);

  const selectOrigin = useCallback((origin) => {
    requestVersion.current++;
    setPicking(false);
    setIsFindingAddress(false);
    setAddressError("");
    onOriginChange(origin);
  }, [onOriginChange]);

  function changeAddress(value) {
    requestVersion.current++;
    onAddressDraftChange(value);
    setPicking(false);
    setIsFindingAddress(false);
    setAddressError("");
  }

  function chooseOnMap() {
    requestVersion.current++;
    setPicking(true);
    setIsFindingAddress(false);
    setAddressError("");
  }

  function useBrowserLocation() {
    const version = ++requestVersion.current;
    setPicking(false);
    setIsFindingAddress(false);
    setAddressError("");
    requestCurrentLocation((origin) => {
      if (version === requestVersion.current) selectOrigin(origin);
    });
  }

  async function findAddress(event) {
    event.preventDefault();
    const query = address.trim();
    if (!libraries || !query) return;

    const version = ++requestVersion.current;
    setPicking(false);
    setIsFindingAddress(true);
    setAddressError("");
    try {
      const { results } = await new libraries.Geocoder().geocode({ address: query, region: "lt" });
      if (version !== requestVersion.current) return;
      const location = results[0]?.geometry?.location;
      if (!location) throw new Error("Address not found");
      selectOrigin({
        address: results[0].formatted_address || query,
        latitude: location.lat(),
        longitude: location.lng(),
      });
    } catch {
      if (version === requestVersion.current) setAddressError("Address not found. Try a more specific address.");
    } finally {
      if (version === requestVersion.current) setIsFindingAddress(false);
    }
  }

  const mapQuery = getStartingPointQuery(stops?.[0]) || getStartingPointQuery(point) || "Vilnius, Lithuania";
  const embedParams = new URLSearchParams({ q: mapQuery, output: "embed" });

  return (
    <Card id="basket-trip" className="scroll-mt-24 gap-0 border-primary/20 py-0 shadow-sm">
      <CardHeader className="gap-1 rounded-t-xl border-b bg-primary/[0.04] py-4">
        <div className="flex items-center gap-2">
          <Route className="size-4 text-primary" aria-hidden="true" />
          <h2 className="font-semibold">Trip map</h2>
        </div>
        <p className="text-sm text-muted-foreground">Choose where you’ll start your shopping trip.</p>
      </CardHeader>
      <CardContent className="space-y-4 py-4">
        <form className="space-y-3" onSubmit={findAddress}>
          {libraries && (
            <div className="space-y-1.5">
              <label htmlFor="trip-start" className="block text-sm font-medium">Starting point</label>
              <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                <StartingPointInput
                  value={address}
                  selectedPoint={addressDraft === null ? point : null}
                  libraries={libraries}
                  bias={point}
                  onChange={changeAddress}
                  onSelect={selectOrigin}
                />
                <Button type="submit" variant="outline" className="h-10" disabled={!address.trim() || isFindingAddress}>
                  {isFindingAddress ? "Finding…" : "Find address"}
                </Button>
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {libraries && (
              <Button type="button" size="sm" variant="outline" onClick={chooseOnMap} disabled={picking}>
                <MapPin aria-hidden="true" /> Choose on map
              </Button>
            )}
            <Button type="button" size="sm" variant="outline" onClick={useBrowserLocation} disabled={isRequesting}>
              <LocateFixed aria-hidden="true" /> {isRequesting ? "Finding location…" : "Use my location"}
            </Button>
          </div>
          {(addressError || locationError) && (
            <p role="alert" className="text-sm text-destructive">{addressError || locationError}</p>
          )}
          {point && !point.address && <p className="text-sm text-muted-foreground">Current location selected.</p>}
        </form>

        {libraries ? (
          <StartingPointMap
            libraries={libraries}
            point={point}
            stops={stops}
            picking={picking}
            onPick={selectOrigin}
            onCancel={() => setPicking(false)}
            onError={reportError}
          />
        ) : (
          <div className="space-y-2">
            <div className="h-72 overflow-hidden rounded-xl border bg-muted sm:h-84 xl:h-96">
              <iframe
                title="Google Maps trip map"
                src={`https://www.google.com/maps?${embedParams}`}
                className="size-full border-0"
                loading="lazy"
                allowFullScreen
                referrerPolicy="no-referrer-when-downgrade"
              />
            </div>
            <p role="status" className="text-xs text-muted-foreground">
              {status === "loading" ? "Loading Google Maps…" : "Address search and map pin selection are unavailable."}
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

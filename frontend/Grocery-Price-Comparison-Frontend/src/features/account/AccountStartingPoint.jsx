import { useCallback, useState } from "react";
import { Button } from "../../components/ui/button";
import { Card, CardContent, CardHeader } from "../../components/ui/card";
import { getCoordinates } from "../location/api/googleMaps";
import { useGoogleMaps } from "../location/model/useGoogleMaps";
import StartingPointInput from "../location/ui/StartingPointInput";
import StartingPointMap from "../location/ui/StartingPointMap";

export default function AccountStartingPoint({ point, onChange }) {
  const { libraries, status, error, reportError } = useGoogleMaps();
  const [picking, setPicking] = useState(false);
  const selectedPoint = getCoordinates(point) ? point : null;

  const selectPoint = useCallback((nextPoint) => {
    setPicking(false);
    onChange(nextPoint);
  }, [onChange]);

  function changeAddress(address) {
    setPicking(false);
    onChange(address ? { address } : null);
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-semibold">Starting point</h2>
          {point && (
            <Button type="button" variant="ghost" size="sm" onClick={() => selectPoint(null)}>
              Clear starting point
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {libraries ? (
          <>
            <label htmlFor="trip-start" className="text-sm font-medium">Starting address</label>
            <StartingPointInput
              value={point?.address ?? ""}
              selectedPoint={selectedPoint}
              libraries={libraries}
              bias={selectedPoint}
              onChange={changeAddress}
              onSelect={selectPoint}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-pressed={picking}
              onClick={() => setPicking((previous) => !previous)}
            >
              Choose on map
            </Button>
            <StartingPointMap
              libraries={libraries}
              point={selectedPoint}
              picking={picking}
              onPick={selectPoint}
              onCancel={() => setPicking(false)}
              onError={reportError}
            />
          </>
        ) : (
          <>
            {selectedPoint && (
              <p className="text-sm">
                {selectedPoint.address || `${selectedPoint.latitude}, ${selectedPoint.longitude}`}
              </p>
            )}
            <p role="status" className="text-sm text-muted-foreground">
              {status === "loading" ? "Loading Google Maps…" : error || "Address selection requires Google Maps."}
            </p>
          </>
        )}
      </CardContent>
    </Card>
  );
}

import { useEffect, useRef, useState } from "react";
import { DEFAULT_MAP_CENTER, GOOGLE_MAPS_MAP_ID, getCoordinates, reverseGeocodePoint } from "../api/googleMaps";

export default function StartingPointMap({ libraries, point, stops, picking, onPick, onCancel, onError }) {
  const container = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const selectCenterRef = useRef(null);
  const initialCenter = useRef(getCoordinates(point) || DEFAULT_MAP_CENTER);
  const [lookup, setLookup] = useState({ picking, status: "" });
  if (lookup.picking !== picking) setLookup({ picking, status: "" });

  useEffect(() => {
    let map = mapRef.current;
    let marker = markerRef.current;
    try {
      // Reuse the map across Strict Mode effect replays.
      map ??= new libraries.Map(container.current, {
        center: initialCenter.current,
        zoom: 13,
        mapId: GOOGLE_MAPS_MAP_ID,
        mapTypeControl: false,
        streetViewControl: false,
        fullscreenControl: true,
        gestureHandling: "cooperative",
        clickableIcons: false,
      });
      marker ??= new libraries.AdvancedMarkerElement({ title: "Trip starting point", zIndex: 2 });
      marker.map = map;
    } catch {
      onError();
      return;
    }
    mapRef.current = map;
    markerRef.current = marker;
    return () => {
      try {
        marker.map = null;
      } catch {
        // Google may dispose the renderer before cleanup.
      }
    };
  }, [libraries, onError]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !markerRef.current) return;

    const coordinates = getCoordinates(point);
    markerRef.current.position = coordinates || undefined;
    const positions = coordinates ? [coordinates] : [];
    const stopMarkers = [];
    try {
      (stops ?? []).forEach((stop, index) => {
        const position = getCoordinates(stop);
        if (!position) return;

        const marker = new libraries.AdvancedMarkerElement({
          position,
          title: `Stop ${index + 1} · ${stop.storeName}`,
        });
        marker.append(new libraries.PinElement({
          background: "#0f766e",
          borderColor: "#115e59",
          glyphColor: "#ffffff",
          glyphText: String(index + 1),
        }));
        stopMarkers.push(marker);
        marker.map = map;
        positions.push(position);
      });

      if (positions.length > 0) {
        const latitudes = positions.map(({ lat }) => lat);
        const longitudes = positions.map(({ lng }) => lng);
        const bounds = {
          north: Math.max(...latitudes),
          south: Math.min(...latitudes),
          east: Math.max(...longitudes),
          west: Math.min(...longitudes),
        };
        if (bounds.north !== bounds.south || bounds.east !== bounds.west) map.fitBounds(bounds, 48);
        else map.panTo(positions[0]);
      }
    } catch {
      onError();
    }

    return () => {
      for (const marker of stopMarkers) marker.map = null;
    };
  }, [point, stops, libraries, onError]);

  useEffect(() => {
    const map = mapRef.current;
    const marker = markerRef.current;
    if (!map || !marker) return;
    map.setOptions({ draggableCursor: picking ? "crosshair" : null });
    if (!picking) return;
    let active = true;
    let requestVersion = 0;
    const geocoder = new libraries.Geocoder();

    async function selectPoint(coordinates) {
      const version = ++requestVersion;
      marker.position = coordinates;
      setLookup({ picking, status: "Finding the address…" });
      const selectedPoint = await reverseGeocodePoint(geocoder, coordinates);
      if (!active || version !== requestVersion) return;
      setLookup({ picking, status: "" });
      onPick(selectedPoint);
    }

    const listener = map.addListener("click", (event) => {
      if (event.latLng) selectPoint({ lat: event.latLng.lat(), lng: event.latLng.lng() });
    });
    const selectCenter = () => {
      const center = map.getCenter();
      if (center) selectPoint({ lat: center.lat(), lng: center.lng() });
    };
    selectCenterRef.current = selectCenter;

    return () => {
      active = false;
      selectCenterRef.current = null;
      try {
        listener.remove();
        marker.position = getCoordinates(point) || undefined;
      } catch {
        // The map may already be disposed.
      }
    };
  }, [picking, onPick, point, libraries]);

  return (
    <div className="space-y-2">
      {picking && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/20 bg-muted p-3 text-xs">
          <span role="status">{lookup.status || "Selecting starting point"}</span>
          <div className="flex gap-3">
            <button type="button" onClick={() => selectCenterRef.current?.()} className="font-medium underline underline-offset-4">Use map center</button>
            <button type="button" onClick={onCancel} className="font-medium underline underline-offset-4">Cancel</button>
          </div>
        </div>
      )}
      <div ref={container} aria-label={picking ? "Choose a starting point on Google Maps" : "Google Maps trip map"} className="relative z-0 h-72 overflow-hidden rounded-xl border bg-muted sm:h-84 xl:h-96" />
    </div>
  );
}

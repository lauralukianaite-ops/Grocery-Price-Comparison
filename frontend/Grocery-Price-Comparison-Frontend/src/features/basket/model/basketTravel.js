import { getCoordinates, getStartingPointQuery } from "../../location/api/googleMaps.js";

export const initialTravelSettings = { enabled: false, mode: "rate", rate: "0.20", consumption: "", fuelPrice: "", maxKm: "100" };
const missingStartingPoint = "Choose a starting point to include travel.";

export function getTravelStartingPointProblem(settings, point, addressDraft = null) {
  if (!settings.enabled) return null;

  if (addressDraft !== null && addressDraft !== (point?.address ?? "")) {
    return addressDraft.trim() ? "Confirm the starting address before calculating travel." : missingStartingPoint;
  }

  return getCoordinates(point) ? null : missingStartingPoint;
}

function readNumber(value) {
  return value.trim() ? Number(value) : NaN;
}

export function getTravelRequest(settings, location) {
  if (!settings.enabled) return {};

  const coordinates = getCoordinates(location);
  if (!coordinates) throw new Error(missingStartingPoint);
  const inputs = settings.mode === "rate" ? [settings.rate] : [settings.consumption, settings.fuelPrice];
  const values = inputs.map(readNumber);
  if (values.some((value) => !Number.isFinite(value) || value < 0)) {
    throw new Error("Enter valid non-negative travel costs.");
  }
  const costPerKm = settings.mode === "rate" ? values[0] : values[0] * values[1] / 100;
  const maxKm = readNumber(settings.maxKm);
  if (!Number.isFinite(maxKm) || maxKm <= 0) throw new Error("Enter a maximum distance greater than zero.");
  if (!Number.isFinite(costPerKm)) throw new Error("Enter valid travel costs.");

  return { latitude: coordinates.lat, longitude: coordinates.lng, costPerKm, maxKm };
}

export function getBasketRoundTripKm(result) {
  return result?.roundTripKm ?? (Number.isFinite(result?.distanceKm) ? result.distanceKm * 2 : null);
}

export function getBasketStops(result) {
  if (result?.stops?.length) return result.stops;

  const address = result?.locationAddress?.trim();
  return address ? [{ storeId: result.storeId, storeName: result.storeName, address }] : [];
}

export function getBasketDirections(location, result) {
  const origin = getStartingPointQuery(location);
  const stops = getBasketStops(result).map(getStartingPointQuery);
  if (!origin || stops.length === 0 || stops.some((stop) => !stop)) return null;
  const params = new URLSearchParams({
    api: "1",
    origin,
    destination: origin,
    travelmode: "driving",
    waypoints: stops.join("|"),
  });
  return `https://www.google.com/maps/dir/?${params}`;
}

export function getBasketBranchDirections(location, address) {
  const destination = address?.trim();
  if (!destination) return null;

  return getBasketDirections(location, { locationAddress: destination })
    ?? `https://www.google.com/maps/dir/?${new URLSearchParams({ api: "1", destination })}`;
}

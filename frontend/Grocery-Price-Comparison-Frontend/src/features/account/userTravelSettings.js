import { getCoordinates } from "../location/api/googleMaps.js";

const initialTravelSettings = { rate: "0.20", maxKm: "100" };

export function readTripDefaults(settings) {
  const point = getCoordinates({ latitude: settings?.startLatitude, longitude: settings?.startLongitude })
    ? { address: settings.startAddress, latitude: settings.startLatitude, longitude: settings.startLongitude }
    : null;
  const usesFuel = settings?.fuelLitersPer100Km != null && settings?.fuelPricePerLitre != null;
  return {
    point,
    maximumStores: Math.max(1, Math.min(3, settings?.maxStores ?? 1)),
    travel: {
      enabled: Boolean(point),
      mode: usesFuel ? "fuel" : "rate",
      rate: String(settings?.costPerKm ?? initialTravelSettings.rate),
      consumption: String(settings?.fuelLitersPer100Km ?? ""),
      fuelPrice: String(settings?.fuelPricePerLitre ?? ""),
      maxKm: String(settings?.maxKm ?? initialTravelSettings.maxKm),
    },
  };
}

function optionalNumber(value) {
  if (value.trim() === "") return null;
  const number = Number(value);
  if (!Number.isFinite(number)) throw new Error("Enter valid numbers for the travel settings.");
  return number;
}

export function toUserSettings({ point, travel, maximumStores }) {
  const usesFuel = travel.mode === "fuel";
  const coordinates = getCoordinates(point);
  const address = point?.address?.trim() || null;
  if (!coordinates && (address || point?.latitude != null || point?.longitude != null)) {
    throw new Error("Choose a starting point from the address suggestions or on the map.");
  }

  return {
    startAddress: address,
    startLatitude: coordinates?.lat ?? null,
    startLongitude: coordinates?.lng ?? null,
    costPerKm: usesFuel ? null : optionalNumber(travel.rate),
    fuelLitersPer100Km: usesFuel ? optionalNumber(travel.consumption) : null,
    fuelPricePerLitre: usesFuel ? optionalNumber(travel.fuelPrice) : null,
    maxKm: optionalNumber(travel.maxKm),
    maxStores: maximumStores,
  };
}

import assert from "node:assert/strict";
import test from "node:test";
import { readTripDefaults, toUserSettings } from "../src/features/account/userTravelSettings.js";

test("saved fuel settings round-trip through the account form", () => {
  const settings = {
    startAddress: "Vilnius",
    startLatitude: 54.6872,
    startLongitude: 25.2797,
    costPerKm: null,
    fuelLitersPer100Km: 8,
    fuelPricePerLitre: 1.5,
    maxKm: 20,
    maxStores: 2,
  };
  const defaults = readTripDefaults(settings);
  assert.deepEqual(toUserSettings(defaults), settings);
});

test("missing settings keep guest defaults and older limits fit the basket API", () => {
  assert.equal(readTripDefaults().travel.enabled, false);
  const defaults = readTripDefaults({ maxStores: 8, costPerKm: 0 });
  assert.equal(defaults.maximumStores, 3);
  assert.equal(defaults.travel.rate, "0");
  assert.equal(defaults.point, null);
});

test("a typed address cannot overwrite a saved starting point without coordinates", () => {
  const defaults = readTripDefaults();
  assert.throws(
    () => toUserSettings({ ...defaults, point: { address: "Vilnius" } }),
    /Choose a starting point/,
  );
});

import assert from "node:assert/strict";
import test from "node:test";
import { readSavedTravelOverrides, readTripDefaults, toUserSettings } from "../src/features/account/userTravelSettings.js";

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

test("applying saved travel settings uses the saved point, fuel costs, and distance", () => {
  assert.deepEqual(readSavedTravelOverrides({
    startAddress: "Vilnius",
    startLatitude: 54.6872,
    startLongitude: 25.2797,
    fuelLitersPer100Km: 8,
    fuelPricePerLitre: 1.5,
    maxKm: 20,
    maxStores: 3,
  }), {
    point: { address: "Vilnius", latitude: 54.6872, longitude: 25.2797 },
    travel: { mode: "fuel", consumption: "8", fuelPrice: "1.5", maxKm: "20" },
  });
});

test("partial saved travel settings only override fields the user saved", () => {
  assert.equal(readSavedTravelOverrides({ maxStores: 3 }), null);
  assert.deepEqual(readSavedTravelOverrides({ maxKm: 25 }), {
    point: null,
    travel: { maxKm: "25" },
  });
  assert.deepEqual(readSavedTravelOverrides({ costPerKm: 0 }), {
    point: null,
    travel: { mode: "rate", rate: "0" },
  });
});

test("a typed address cannot overwrite a saved starting point without coordinates", () => {
  const defaults = readTripDefaults();
  assert.throws(
    () => toUserSettings({ ...defaults, point: { address: "Vilnius" } }),
    /Choose a starting point/,
  );
});

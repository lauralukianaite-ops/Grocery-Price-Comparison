import assert from "node:assert/strict";
import test from "node:test";
import { getCoordinates, getStartingPointQuery, resolvePlacePrediction, reverseGeocodePoint } from "../src/features/location/api/googleMaps.js";
import { getSelectedBasketStore } from "../src/features/basket/model/useBasketStoreSelection.js";
import {
  getBasketBranchDirections, getBasketDirections, getBasketRoundTripKm, getBasketStops,
  getTravelRequest, getTravelStartingPointProblem, initialTravelSettings,
} from "../src/features/basket/model/basketTravel.js";

test("travel requires a confirmed starting point with valid coordinates", () => {
  const travel = { ...initialTravelSettings, enabled: true };
  const point = { address: "Vilnius", latitude: 0, longitude: 0 };

  assert.match(getTravelStartingPointProblem(travel, null), /Choose a starting point/);
  assert.match(getTravelStartingPointProblem(travel, { address: "Vilnius" }), /Choose a starting point/);
  assert.match(getTravelStartingPointProblem(travel, point, "Kaunas"), /Confirm the starting address/);
  assert.match(getTravelStartingPointProblem(travel, point, " "), /Choose a starting point/);
  assert.equal(getTravelStartingPointProblem(travel, point, "Vilnius"), null);
});

test("turning off travel allows grocery calculations with an unconfirmed address", () => {
  assert.equal(getTravelStartingPointProblem(initialTravelSettings, null, "Vilnius"), null);
  assert.deepEqual(getTravelRequest(initialTravelSettings, null), {});
});

test("basket round-trip distance distinguishes zero-distance travel from a basket without travel", () => {
  assert.equal(getBasketRoundTripKm({ distanceKm: 4 }), 8);
  assert.equal(getBasketRoundTripKm({ roundTripKm: 7, distanceKm: 4 }), 7);
  assert.equal(getBasketRoundTripKm({ distanceKm: 0 }), 0);
  assert.equal(getBasketRoundTripKm({ roundTripKm: 0, distanceKm: 4 }), 0);
  assert.equal(getBasketRoundTripKm({ distanceKm: null }), null);
  assert.equal(getBasketRoundTripKm(null), null);
});

test("basket directions return to the starting point for single and multi-store trips", () => {
  const start = { latitude: 54.68, longitude: 25.27 };
  const stops = [
    { latitude: 54.69, longitude: 25.28 },
    { latitude: 54.7, longitude: 25.29 },
  ];

  for (const route of [stops.slice(0, 1), stops]) {
    const directions = new URL(getBasketDirections(start, { stops: route }));
    assert.equal(directions.searchParams.get("origin"), "54.68,25.27");
    assert.equal(directions.searchParams.get("destination"), "54.68,25.27");
    assert.deepEqual(directions.searchParams.get("waypoints").split("|"), route.map(getStartingPointQuery));
  }
});

test("an address-only basket result supplies a shop for the map and directions", () => {
  const result = { storeId: 7, storeName: "Test Shop", locationAddress: "  Žirmūnų g. 10, Vilnius  " };
  const start = { latitude: 54.68, longitude: 25.27 };
  const address = "Žirmūnų g. 10, Vilnius";

  assert.deepEqual(getBasketStops(result), [{ storeId: 7, storeName: "Test Shop", address }]);
  assert.equal(new URL(getBasketDirections(start, result)).searchParams.get("waypoints"), address);
  assert.deepEqual(getBasketStops({ ...result, locationAddress: " " }), []);
});

test("the trip map and directions follow the selected branch and reset for a new calculation", () => {
  const start = { latitude: 54.68, longitude: 25.27 };
  const maxima = { storeId: 2, storeName: "Maxima", locationAddress: "Vilniaus g. 12" };
  const result = {
    id: "first", storeId: 1, storeName: "Rimi", locationAddress: "Vilniaus g. 5", alternatives: [maxima],
  };
  const selection = { basketId: result.id, storeId: maxima.storeId };

  function checkBranch(basket, choice, expected) {
    const store = getSelectedBasketStore(basket, choice);
    const [stop] = getBasketStops(store);
    assert.equal(stop.storeId, expected.storeId);
    assert.equal(stop.address, expected.locationAddress);
    assert.equal(new URL(getBasketDirections(start, store)).searchParams.get("waypoints"), expected.locationAddress);
  }

  checkBranch(result, null, result);
  checkBranch(result, selection, maxima);
  checkBranch(result, { ...selection, storeId: result.storeId }, result);
  checkBranch({ ...result, id: "second" }, selection, result);
});

test("an alternative without a branch never reuses the cheapest store's trip", () => {
  const result = { id: "first", storeId: 1, locationAddress: "Vilniaus g. 5", alternatives: [{ storeId: 2 }] };
  const store = getSelectedBasketStore(result, { basketId: result.id, storeId: 2 });

  assert.deepEqual(getBasketStops(store), []);
  assert.equal(getBasketDirections({ latitude: 54.68, longitude: 25.27 }, store), null);
});

test("branch directions use the selected address with or without a starting point", () => {
  const start = { latitude: 54.68, longitude: 25.27 };
  const address = "Žirmūnų g. 10, Vilnius";
  const roundTrip = new URL(getBasketBranchDirections(start, ` ${address} `));
  const destinationOnly = new URL(getBasketBranchDirections(null, address));

  assert.equal(roundTrip.searchParams.get("origin"), "54.68,25.27");
  assert.equal(roundTrip.searchParams.get("destination"), "54.68,25.27");
  assert.equal(roundTrip.searchParams.get("waypoints"), address);
  assert.equal(destinationOnly.searchParams.get("destination"), address);
  assert.equal(destinationOnly.searchParams.has("origin"), false);
  assert.equal(getBasketBranchDirections(start, " "), null);
});

test("directions preserve the exact clicked coordinates rather than the nearest street address", async () => {
  const point = await reverseGeocodePoint({
    geocode: async () => ({ results: [{ formatted_address: "Nearby street, Vilnius" }] }),
  }, { lat: 54.687234567, lng: 25.279712345 });
  assert.equal(point.address, "Nearby street, Vilnius");
  assert.equal(getStartingPointQuery(point), "54.687234567,25.279712345");
});

test("an unaddressed pin remains usable when geocoding fails or returns no results", async () => {
  for (const geocode of [async () => ({ results: [] }), async () => { throw new Error("REQUEST_DENIED"); }]) {
    const point = await reverseGeocodePoint({ geocode }, { lat: 54.687234567, lng: 25.279712345 });
    assert.equal(point.address, "54.687235, 25.279712");
    assert.equal(getStartingPointQuery(point), "54.687234567,25.279712345");
  }
});

test("manual addresses and zero-valued coordinates remain valid route origins", () => {
  assert.equal(getStartingPointQuery({ latitude: 0, longitude: 0 }), "0,0");
  assert.equal(getStartingPointQuery({ address: "  Žirmūnų g. 10, Vilnius  " }), "Žirmūnų g. 10, Vilnius");
  assert.equal(getStartingPointQuery(null), "");
  for (const point of [{ latitude: NaN, longitude: 25 }, { latitude: 91, longitude: 25 }, { latitude: 54, longitude: 181 }]) {
    assert.equal(getCoordinates(point), null);
  }
});

test("a selected prediction resolves its coordinates and rejects places without a location", async () => {
  const prediction = {
    text: { toString: () => "Vilnius Cathedral" },
    toPlace: () => ({
      fetchFields: async () => {},
      formattedAddress: "Cathedral Square, Vilnius",
      location: { lat: () => 54.6858, lng: () => 25.2874 },
    }),
  };
  assert.deepEqual(await resolvePlacePrediction(prediction), {
    address: "Cathedral Square, Vilnius", latitude: 54.6858, longitude: 25.2874,
  });
  prediction.toPlace = () => ({ fetchFields: async () => {} });
  await assert.rejects(resolvePlacePrediction(prediction), /no map location/);
});

using backend.Common;
using backend.DTOs;
using backend.Entities;
using backend.Enums;
using backend.Exceptions;
using backend.Repositories;
using backend.Services.Interfaces;
using backend.ValueObjects;

namespace backend.Services;

public class BasketService : IBasketService
{
    public const int MaxRows = 100;
    public const int MaxItemQuantity = 1000;
    public const decimal DefaultCostPerKm = 0.2m;
    public const double DefaultMaxKm = 100;
    public const int MaxStoresLimit = 3; // Combinations, Trips and RoadTripKm are written for 2 or 3 stores
    public const int ShopsPerStore = 5;
    
    private static readonly List<string> StrictnessWords = new() { "broad", "normal", "strict" };

    private readonly IItemsRepository _itemsRepository;
    private readonly IBasketsRepository _basketsRepository;
    private readonly IFakeDiscountService _fakeDiscountService;
    private readonly IItemSimilarityIndex _similarityIndex;
    private readonly IDistanceProvider _distanceProvider;
    private readonly IPriceReportsRepository _priceReportsRepository;

    public BasketService(
        IItemsRepository itemsRepository,
        IBasketsRepository basketsRepository,
        IFakeDiscountService fakeDiscountService,
        IItemSimilarityIndex similarityIndex,
        IDistanceProvider distanceProvider,
        IPriceReportsRepository priceReportsRepository)
    {
        _itemsRepository = itemsRepository;
        _basketsRepository = basketsRepository;
        _fakeDiscountService = fakeDiscountService;
        _similarityIndex = similarityIndex;
        _distanceProvider = distanceProvider;
        _priceReportsRepository = priceReportsRepository;
    }

    // Builds and saves the cheapest basket with alternatives, or returns why none could be calculated.
    public async Task<BasketResult> CreateAsync(BasketRequestDto request)
    {
        var catalogReady = _similarityIndex.IsReady;
        var problems = await FindProblemsAsync(request, catalogReady);
        if (problems.Count > 0)
            return new BasketResult(BasketOutcome.InvalidRequest, null, problems);

        if (!catalogReady)
            return new BasketResult(BasketOutcome.CatalogUnavailable, null);

        // 1. Find matching products and load their latest offers.
        var now = DateTime.UtcNow;
        var strictness = ParseStrictness(request.Strictness);
        var rows = MergeDuplicates(request.Items!);
        var items = await _itemsRepository.GetItemNamesAsync(rows.Select(row => row.ItemId).ToArray(), CancellationToken.None);
        var scores = FindOfferScores(items, _similarityIndex, rows, ThresholdFor(strictness), request.BannedIds, CancellationToken.None);
        if (scores.Values.Any(row => row.Count == 0))
            return new BasketResult(BasketOutcome.NoCompleteBasket, null);

        var candidateIds = scores.Values.SelectMany(row => row.Keys).Distinct().ToArray();
        var freshPrices = await _itemsRepository.GetLatestOffersAsync(
            candidateIds, now.Date.AddDays(-PriceFreshness.Days), CancellationToken.None);

        // 2. One basket per store with the rows it has: the stores that have every row, and stores bought together.
        var storeBaskets = StoreBaskets(freshPrices, rows, scores, CancellationToken.None);
        var baskets = storeBaskets.Where(basket => basket.Items.Count == rows.Count).ToList();
        var combinations = Combinations(storeBaskets, rows, request.MaxStores ?? 1);
        if (baskets.Count == 0 && combinations.Count == 0) return new BasketResult(BasketOutcome.NoCompleteBasket, null);

        // 3. Only with a location: the nearest shop of each store, left out when beyond max km by straight line.
        if (request.Latitude is not null && request.Longitude is not null)
        {
            var latitude = request.Latitude.Value;
            var longitude = request.Longitude.Value;
            var maxKm = request.MaxKm ?? DefaultMaxKm;
            var costPerKm = request.CostPerKm ?? DefaultCostPerKm;
            var locations = await _basketsRepository.GetAllLocationsAsync();
            var nearBaskets = new List<Basket>();
            var shops = new List<StoreLocation>();
            foreach (var candidate in baskets)
            {
                var shop = ShopInRange(candidate, locations, latitude, longitude, maxKm);
                if (shop is null) continue;
                nearBaskets.Add(candidate);
                shops.Add(shop);
            }
            if (shops.Count == 0 && combinations.Count == 0) return new BasketResult(BasketOutcome.NoStoreInRange, null);
            
            // 4. Road km from Google: stores too far by road are left out, the rest get a travel cost, a combination gets its trip.
            try
            {
                var distances = await _distanceProvider.RoadDistanceKmAsync(latitude, longitude, shops);
                baskets = AddTravel(nearBaskets, shops, distances, costPerKm, maxKm);
                combinations = await CheapestCombinationByRoadAsync(combinations, baskets, locations, latitude, longitude, maxKm, costPerKm);
            }
            catch (DistanceUnavailableException)
            {
                return new BasketResult(BasketOutcome.DistanceUnavailable, null);
            }
        }

        // 5. Every store ranked, the lowest groceries + travel first.
        var ranked = RankBaskets(baskets);

        // 6. A combination that costs less than the best single store goes in front of it.
        var combination = CheaperCombination(combinations, ranked.FirstOrDefault());
        if (combination is not null) ranked.Insert(0, combination);
        // Something could fill the basket, so an empty list here means nothing is within max km.
        if (ranked.Count == 0) return new BasketResult(BasketOutcome.NoStoreInRange, null);

        // 7. Reuse each item's discount history across the ranked results.
        var itemIds = ranked.SelectMany(basket => basket.Items).Select(item => item.ItemId).Distinct().ToArray();
        var itemsWithHistory = await _itemsRepository.GetItemsWithRecentPricesAsync(
            itemIds, now.Date.AddDays(-DiscountHistoryPolicy.LookbackDays), CancellationToken.None);
        var verdicts = itemsWithHistory.ToDictionary(
            item => item.Id, item => _fakeDiscountService.FindDiscountFlags(item.Prices, now.Date));
        foreach (var basket in ranked)
        {
            foreach (var item in basket.Items)
                item.Verdict = VerdictFor(verdicts.GetValueOrDefault(item.ItemId), item.StoreId ?? basket.StoreId);
        }

        // 8. The cheapest is saved, with every single store after it as its alternatives.
        var winner = ranked.First();
        winner.Alternatives = ranked.Skip(1).Select(ToAlternative).ToList();
        winner.CreatedAt = now;
        winner.Strictness = strictness;
        winner.RequestItems = rows;
        winner.BannedItems = ToBannedItems(request.BannedIds);
        await _basketsRepository.SaveAsync(winner);

        // 9. Answer from the stored row, so create and open can never differ (the database keeps microseconds, .NET keeps more).
        return new BasketResult(BasketOutcome.Created, await GetAsync(winner.Id));
    }

    // Opens a saved basket by its id; null when there is none.
    public async Task<BasketResponseDto?> GetAsync(Guid id)
    {
        var basket = await _basketsRepository.GetByIdAsync(id);
        if (basket is null) return null;

        var reportCounts = await _priceReportsRepository.CountRecentForBasketAsync(
            basket,
            CancellationToken.None)
            ?? new Dictionary<(int ItemId, int StoreId), int>();

        return ToResponse(basket, reportCounts);
    }

    private async Task<List<string>> FindProblemsAsync(BasketRequestDto request, bool catalogReady)
    {
        if (!catalogReady || request.Items is not { Count: > 0 } items)
            return FindProblems(request, existingItemIds: null);

        var itemIds = items.Select(item => item.ItemId).Distinct().ToArray();
        var existingItemIds = await _itemsRepository.GetExistingItemIdsAsync(itemIds, CancellationToken.None);
        return FindProblems(request, existingItemIds);
    }

    // Every problem is collected into one answer.
    public List<string> FindProblems(BasketRequestDto request, IReadOnlyCollection<int>? existingItemIds)
    {
        if (request.Items is null || request.Items.Count == 0)
            return new List<string> { "The list is empty." };
        
        var problems = new List<string>();
        if (request.CostPerKm < 0)
            problems.Add("The cost per km must be at least 0.");
        if (request.MaxKm <= 0)
            problems.Add("Max kilometers must be over 0.");
        if (request.MaxStores < 1 || request.MaxStores > MaxStoresLimit)
            problems.Add($"Maximum number of stores must be between 1 and {MaxStoresLimit}.");
        if (request.Latitude is null && request.Longitude is not null)
            problems.Add("Latitude not provided.");
        if (request.Latitude is not null && request.Longitude is null)
            problems.Add("Longitude not provided.");     
        if (request.Latitude < -90 || request.Latitude > 90 || request.Longitude <-180 || request.Longitude > 180)
            problems.Add("Malformed coordinates input.");
        if (request.Items.Count > MaxRows)
            problems.Add($"The list has more than {MaxRows} rows.");
        if (request.Strictness is not null && !StrictnessWords.Contains(request.Strictness.ToLower()))
            problems.Add("Strictness must be one of: broad, normal, strict.");

        foreach (var item in request.Items)
        {
            if (item.Quantity < 1)
                problems.Add($"Item {item.ItemId}: quantity must be at least 1.");

            if (item.Quantity > MaxItemQuantity)
                problems.Add($"Item {item.ItemId}: quantity must be at most {MaxItemQuantity}.");

            if (existingItemIds is not null && !existingItemIds.Contains(item.ItemId))
                problems.Add($"Item {item.ItemId} does not exist.");
        }

        return problems;
    }

    // No word means normal; a wrong word was already rejected by FindProblems.
    public BasketStrictness ParseStrictness(string? word)
    {
        if (word is null) return BasketStrictness.Normal;
        return Enum.Parse<BasketStrictness>(word, true);
    }

    // The server owns the three numbers, so they can be tuned here without the frontend knowing them.
    public double ThresholdFor(BasketStrictness strictness)
    {
        if (strictness == BasketStrictness.Broad) return 0.2;
        if (strictness == BasketStrictness.Strict) return 0.5;
        return ItemSimilarityService.DefaultThreshold;
    }

    // The same item sent twice becomes one row with the quantities added, in first appearance order.
    public List<BasketRequestItem> MergeDuplicates(List<BasketRequestItemDto> items)
    {
        return items
            .GroupBy(i => i.ItemId)
            .Select((group, index) => new BasketRequestItem
            {
                Position = index + 1,
                ItemId = group.Key,
                Quantity = group.Sum(i => i.Quantity)
            })
            .ToList();
    }

    // No list and an empty list mean the same thing; a banned id sent twice is stored once.
    public List<BannedItem> ToBannedItems(List<int>? bannedIds)
    {
        return (bannedIds ?? new List<int>())
            .Distinct()
            .Select(id => new BannedItem { ItemId = id })
            .ToList();
    }
    
    private static Dictionary<int, Dictionary<int, double>> FindOfferScores(
        IEnumerable<Item> items, IItemSimilarityIndex index, List<BasketRequestItem> rows, double threshold,
        List<int>? bannedIds, CancellationToken cancellationToken)
    {
        var itemsById = items.ToDictionary(item => item.Id);
        var excludedIds = bannedIds?.ToHashSet() ?? [];
        var scores = new Dictionary<int, Dictionary<int, double>>();
        foreach (var row in rows)
        {
            cancellationToken.ThrowIfCancellationRequested();
            if (!itemsById.TryGetValue(row.ItemId, out var item))
            {
                scores.Add(row.ItemId, []);
                continue;
            }

            var matches = index.Find(item.Name, threshold)
                .Where(match => match.Score >= threshold && !excludedIds.Contains(match.Item.Id))
                .ToDictionary(match => match.Item.Id, match => match.Score);
            // A newly scraped item can be selected before the shared index refreshes.
            if (!excludedIds.Contains(item.Id) && TextSimilarity.Normalize(item.Name).Length >= 3)
                matches[item.Id] = 1;
            scores.Add(row.ItemId, matches);
        }
        return scores;
    }

    // A store that lacks some rows still gets a basket with the rows it has.
    private static List<Basket> StoreBaskets(
        List<Price> freshPrices, List<BasketRequestItem> rows,
        IReadOnlyDictionary<int, Dictionary<int, double>> scores, CancellationToken cancellationToken)
    {
        var baskets = new List<Basket>();
        foreach (var group in freshPrices.GroupBy(price => price.StoreId))
        {
            cancellationToken.ThrowIfCancellationRequested();
            var items = new List<BasketItem>();
            foreach (var row in rows)
            {
                var match = CheapestItem(row, group, scores[row.ItemId]);
                if (match is not null) items.Add(match);
            }

            var store = group.First().Store!;
            baskets.Add(new Basket
            {
                StoreId = store.Id,
                StoreName = store.Name,
                Items = items,
                GroceriesTotal = items.Sum(item => item.RowTotal)
            });
        }
        return baskets;
    }

    private static BasketItem? CheapestItem(
        BasketRequestItem row, IEnumerable<Price> storePrices, IReadOnlyDictionary<int, double> scores)
    {
        var price = storePrices
            .Where(offer => scores.ContainsKey(offer.ItemId))
            .OrderBy(offer => offer.Cost)
            .ThenByDescending(offer => scores[offer.ItemId])
            .ThenBy(offer => offer.ItemId)
            .FirstOrDefault();

        return price is null ? null : new BasketItem
        {
            Position = row.Position,
            ItemId = price.ItemId,
            ItemName = price.Item!.Name,
            Quantity = row.Quantity,
            UnitCost = price.Cost,
            RowTotal = price.Cost * row.Quantity,
            StoreId = price.StoreId,
            StoreName = price.Store!.Name
        };
    }
    
    // Every pair of stores, and every three when max stores is 3, bought as one basket; sets that cannot be combined are left out.
    // The next store always has a higher id than the one before, so each set is made once.
    public List<Basket> Combinations(List<Basket> storeBaskets, List<BasketRequestItem> rows, int maxStores)
    {
        if (maxStores < 2) return new List<Basket>();

        var sets = storeBaskets
            .SelectMany(first => storeBaskets
                .Where(second => second.StoreId > first.StoreId)
                .Select(second => new List<Basket> { first, second }))
            .ToList();
        if (maxStores == 3)
        {
            var threes = sets
                .SelectMany(pair => storeBaskets
                    .Where(third => third.StoreId > pair[1].StoreId)
                    .Select(third => new List<Basket> { pair[0], pair[1], third }))
                .ToList();
            sets.AddRange(threes);
        }

        return sets
            .Select(set => CombineBaskets(set, rows))
            .Where(combination => combination is not null)
            .Select(combination => combination!)
            .ToList();
    }

    // Each row is bought in the store of the set where it costs least, on equal cost the store whose name sorts first.
    // Null when a row is in none of the stores, or when one store ends up with nothing to buy: the set without it is the same basket.
    public Basket? CombineBaskets(List<Basket> storeBaskets, List<BasketRequestItem> rows)
    {
        var items = storeBaskets
            .SelectMany(basket => basket.Items)
            .GroupBy(item => item.Position)
            .Select(row => row.OrderBy(item => item.RowTotal).ThenBy(item => item.StoreName).First())
            .OrderBy(item => item.Position)
            .ToList();
        if (items.Count < rows.Count) return null;
        if (storeBaskets.Any(basket => items.All(item => item.StoreId != basket.StoreId))) return null;

        var stops = storeBaskets
            .OrderBy(basket => basket.StoreName)
            .Select((basket, index) => new BasketStop { Position = index + 1, StoreId = basket.StoreId, StoreName = basket.StoreName })
            .ToList();

        return new Basket
        {
            StoreId = stops[0].StoreId,
            StoreName = string.Join(" + ", stops.Select(stop => stop.StoreName)),
            Items = items,
            GroceriesTotal = items.Sum(item => item.RowTotal),
            Stops = stops
        };
    }

    // The combination with the lowest groceries + travel, or null when the best single store costs the same or less.
    // On equal totals fewer stores, then the name, so the result never flips between runs.
    public Basket? CheaperCombination(List<Basket> combinations, Basket? bestStore)
    {
        var cheapest = combinations
            .OrderBy(c => c.TravelCost + c.GroceriesTotal)
            .ThenBy(c => c.Stops.Count)
            .ThenBy(c => c.StoreName)
            .FirstOrDefault();
        if (cheapest is null || bestStore is null) return cheapest;

        var costsLess = cheapest.TravelCost + cheapest.GroceriesTotal < bestStore.TravelCost + bestStore.GroceriesTotal;
        return costsLess ? cheapest : null;
    }

    // The nearest shop of the basket's store; null when the store has no shops or the nearest is beyond max km by straight line.
    public StoreLocation? ShopInRange(Basket basket, List<StoreLocation> locations, double latitude, double longitude,
        double maxKm)
    {
        var storeLocations = locations
                .Where(l => l.StoreId == basket.StoreId)
                .ToList();
        var closest = ClosestLocation(storeLocations, latitude, longitude);
        if (closest is null) return null;
        if (GeoDistance.StraightDistance(latitude, longitude, closest.Latitude.Value, closest.Longitude.Value) >
            maxKm) return null;
        return closest;
    }

    // The nearest of the given shops by straight line; shops without coordinates are skipped.
    public StoreLocation? ClosestLocation(List<StoreLocation> locations, double userLatitude, double userLongitude)
    {
        return locations
            .Where(loc => loc.Latitude is not null && loc.Longitude is not null)
            .OrderBy(loc => GeoDistance
                .StraightDistance(userLatitude, userLongitude, loc.Latitude.Value, loc.Longitude.Value))
            .FirstOrDefault();
    }

    // Of every store, its shops nearest to the user by straight line; shops beyond max km or without coordinates are left out.
    public List<StoreLocation> ShopsNearUser(List<StoreLocation> locations, double latitude, double longitude, double maxKm)
    {
        return locations
            .Where(shop => shop.Latitude is not null && shop.Longitude is not null)
            .Where(shop => GeoDistance.StraightDistance(latitude, longitude, shop.Latitude!.Value, shop.Longitude!.Value) <= maxKm)
            .GroupBy(shop => shop.StoreId)
            .SelectMany(store => store
                .OrderBy(shop => GeoDistance.StraightDistance(latitude, longitude, shop.Latitude!.Value, shop.Longitude!.Value))
                .Take(ShopsPerStore))
            .ToList();
    }

    // Every way to visit one shop of each store, in every order. The shops belong to 2 or 3 stores.
    public List<List<StoreLocation>> Trips(List<StoreLocation> shops, int storeCount)
    {
        var trips = shops
            .SelectMany(first => shops
                .Where(second => second.StoreId != first.StoreId)
                .Select(second => new List<StoreLocation> { first, second }))
            .ToList();
        if (storeCount == 2) return trips;

        return trips
            .SelectMany(pair => shops
                .Where(third => third.StoreId != pair[0].StoreId && third.StoreId != pair[1].StoreId)
                .Select(third => new List<StoreLocation> { pair[0], pair[1], third }))
            .ToList();
    }

    // Km of the one-way trip by straight line: from the user to the first shop and from each shop to the next.
    public double StraightTripKm(double latitude, double longitude, List<StoreLocation> trip)
    {
        var fromUser = GeoDistance.StraightDistance(latitude, longitude, trip[0].Latitude!.Value, trip[0].Longitude!.Value);
        var betweenShops = trip
            .Zip(trip.Skip(1), (from, to) => GeoDistance.StraightDistance(
                from.Latitude!.Value, from.Longitude!.Value, to.Latitude!.Value, to.Longitude!.Value))
            .Sum();
        return fromUser + betweenShops;
    }

    // The one-way trip plus the way home, which counts as the km from the user to the last shop.
    public double StraightLoopKm(double latitude, double longitude, List<StoreLocation> trip)
    {
        var last = trip.Last();
        return StraightTripKm(latitude, longitude, trip)
            + GeoDistance.StraightDistance(latitude, longitude, last.Latitude!.Value, last.Longitude!.Value);
    }

    // The shops to visit for a combination, in visiting order: of every choice of shops and every order within max km,
    // the shortest by straight line with the way home. Null when a store has no shop near the user or every trip is beyond max km.
    public List<StoreLocation>? ShortestTrip(Basket combination, List<StoreLocation> nearShops, double latitude, double longitude,
        double maxKm)
    {
        var shops = nearShops
            .Where(shop => combination.Stops.Any(stop => stop.StoreId == shop.StoreId))
            .ToList();

        return Trips(shops, combination.Stops.Count)
            .Where(trip => StraightTripKm(latitude, longitude, trip) <= maxKm)
            .OrderBy(trip => Math.Round(StraightLoopKm(latitude, longitude, trip), 3))
            .ThenBy(trip => StraightTripKm(latitude, longitude, trip)) // equal to the metre: the shorter way there
            .FirstOrDefault();
    }

    // Km of the one-way trip by road; null when a leg has no road.
    public double? RoadTripKm(List<StoreLocation> shops, List<List<double?>> roadKm, List<StoreLocation> trip)
    {
        var first = shops.IndexOf(trip[0]);
        var second = shops.IndexOf(trip[1]);
        var km = roadKm[0][first] + roadKm[first + 1][second];
        if (trip.Count == 2) return km;

        return km + roadKm[second + 1][shops.IndexOf(trip[2])];
    }

    // The one-way trip plus the way home, which counts as the km from the user to the last shop.
    public double? RoadLoopKm(List<StoreLocation> shops, List<List<double?>> roadKm, List<StoreLocation> trip)
    {
        return RoadTripKm(shops, roadKm, trip) + roadKm[0][shops.IndexOf(trip.Last())];
    }

    // Of the orders within max km, the shortest by road with the way home; null when there is none.
    public List<StoreLocation>? ShortestRoadTrip(List<StoreLocation> shops, List<List<double?>> roadKm, double maxKm)
    {
        return Trips(shops, shops.Count)
            .Where(trip => RoadTripKm(shops, roadKm, trip) <= maxKm && RoadLoopKm(shops, roadKm, trip) is not null)
            .OrderBy(trip => RoadLoopKm(shops, roadKm, trip))
            .FirstOrDefault();
    }

    // Writes the trip on the combination: the stops in order, the km there, and the travel cost of the km with the way home.
    public void SetTrip(Basket combination, List<StoreLocation> trip, double km, double loopKm, decimal costPerKm)
    {
        combination.Stops = trip
            .Select((shop, index) => new BasketStop
            {
                Position = index + 1,
                StoreId = shop.StoreId,
                StoreName = combination.Stops.First(stop => stop.StoreId == shop.StoreId).StoreName,
                LocationAddress = shop.Address
            })
            .ToList();
        combination.StoreId = combination.Stops[0].StoreId;
        combination.StoreName = string.Join(" + ", combination.Stops.Select(stop => stop.StoreName));
        combination.DistanceKm = Math.Round(km, 3);
        combination.TravelCost = Math.Round((decimal)loopKm * costPerKm, 2);
    }

    // The combination that looks cheapest by straight line, with its trip by road. Empty when there is none.
    private async Task<List<Basket>> CheapestCombinationByRoadAsync(List<Basket> combinations, List<Basket> baskets,
        List<StoreLocation> locations, double latitude, double longitude, double maxKm, decimal costPerKm)
    {
        var nearShops = ShopsNearUser(locations, latitude, longitude, maxKm);

        var reachable = new List<Basket>();
        foreach (var combination in combinations)
        {
            var trip = ShortestTrip(combination, nearShops, latitude, longitude, maxKm);
            if (trip is null) continue;
            SetTrip(combination, trip, StraightTripKm(latitude, longitude, trip), StraightLoopKm(latitude, longitude, trip), costPerKm);
            reachable.Add(combination);
        }

        var cheapest = CheaperCombination(reachable, RankBaskets(baskets).FirstOrDefault());
        if (cheapest is null) return new List<Basket>();

        var shops = ShortestTrip(cheapest, nearShops, latitude, longitude, maxKm)!;
        var roadKm = await _distanceProvider.RoadKmBetweenAsync(latitude, longitude, shops);
        var roadTrip = ShortestRoadTrip(shops, roadKm, maxKm);
        if (roadTrip is null) return new List<Basket>();

        SetTrip(cheapest, roadTrip, RoadTripKm(shops, roadKm, roadTrip)!.Value, RoadLoopKm(shops, roadKm, roadTrip)!.Value, costPerKm);
        return new List<Basket> { cheapest };
    }

    // The three lists are in the same order. A basket with no road or beyond max km by road is left out;
    public List<Basket> AddTravel(List<Basket> baskets, List<StoreLocation> shops, List<double?> roadKm, decimal costPerKm, double maxKm)
    {
        List<Basket> res = new List<Basket>();
        for (var i = 0; i < baskets.Count; i++)
        {
            if (roadKm[i] > maxKm || roadKm[i] is null) continue;
            baskets[i].DistanceKm = roadKm[i];
            baskets[i].LocationAddress = shops[i].Address;
            baskets[i].TravelCost = Math.Round((decimal)roadKm[i]! * 2 * costPerKm, 2);
            res.Add(baskets[i]);
        }
        return res;
    }

    // Lowest groceries + travel first; on equal totals the store whose name sorts first, so the order never flips between runs.
    public List<Basket> RankBaskets(List<Basket> baskets)
    {
        return baskets
            .OrderBy(b => b.TravelCost + b.GroceriesTotal)
            .ThenBy(b => b.StoreName)
            .ToList();
    }

    // Another store's basket kept under the cheapest one, with its rows and their verdicts.
    public AlternativeBasket ToAlternative(Basket basket)
    {
        return new AlternativeBasket
        {
            StoreId = basket.StoreId,
            StoreName = basket.StoreName,
            GroceriesTotal = basket.GroceriesTotal,
            TravelCost = basket.TravelCost,
            DistanceKm = basket.DistanceKm,
            LocationAddress = basket.LocationAddress,
            Items = basket.Items.Select(i => new AlternativeBasketItem
            {
                Position = i.Position,
                ItemId = i.ItemId,
                ItemName = i.ItemName,
                Quantity = i.Quantity,
                UnitCost = i.UnitCost,
                RowTotal = i.RowTotal,
                Verdict = i.Verdict
            }).ToList()
        };
    }

    // A discount that cannot be proven bad counts as real, so the frontend only shows a badge for exaggerated or false.
    public DiscountVerdict VerdictFor(List<Price> itemPrices, int storeId, DateTime today) =>
        VerdictFor(_fakeDiscountService.FindDiscountFlags(itemPrices, today), storeId);

    private static DiscountVerdict VerdictFor(List<DiscountFlagResponseDto>? flags, int storeId) =>
        flags?.FirstOrDefault(flag => flag.StoreId == storeId)?.Verdict ?? DiscountVerdict.Real;

    // Both create and open answer from the stored basket, so the two can never differ.
    public BasketResponseDto ToResponse(Basket basket)
    {
        return ToResponse(
            basket,
            new Dictionary<(int ItemId, int StoreId), int>());
    }

    // Rows saved before baskets could span stores have no store of their own, so they answer with the basket's.
    private static BasketResponseDto ToResponse(
        Basket basket,
        IReadOnlyDictionary<(int ItemId, int StoreId), int> reportCounts)
    {
        var rows = basket.Items
            .Select((BasketItem item) => new BasketRowDto(
                item.Position,
                item.ItemId,
                item.ItemName,
                item.Quantity,
                item.UnitCost,
                item.RowTotal,
                item.Verdict,
                reportCounts.GetValueOrDefault((item.ItemId, item.StoreId ?? basket.StoreId)),
                item.StoreId ?? basket.StoreId,
                item.StoreName ?? basket.StoreName))
            .ToList();

        return new BasketResponseDto(
            basket.Id,
            basket.StoreId,
            basket.StoreName,
            basket.GroceriesTotal,
            basket.TravelCost,
            basket.DistanceKm,
            basket.LocationAddress,
            basket.GroceriesTotal + basket.TravelCost,
            basket.CreatedAt,
            basket.Strictness,
            rows,
            basket.RequestItems.Select(r => new BasketRequestItemDto(r.ItemId, r.Quantity)).ToList(),
            basket.BannedItems.Select(i => i.ItemId).ToList(),
            basket.Alternatives.Select(a => new AlternativeBasketDto(
                a.StoreId,
                a.StoreName,
                a.GroceriesTotal,
                a.TravelCost,
                a.DistanceKm,
                a.LocationAddress,
                a.GroceriesTotal + a.TravelCost,
                a.Items.Select(i => new BasketRowDto(
                    i.Position,
                    i.ItemId,
                    i.ItemName,
                    i.Quantity,
                    i.UnitCost,
                    i.RowTotal,
                    i.Verdict,
                    reportCounts.GetValueOrDefault((i.ItemId, a.StoreId)),
                    a.StoreId,
                    a.StoreName)).ToList()
            )).ToList(),
            basket.Stops.Select(s => new BasketStopDto(s.StoreId, s.StoreName, s.LocationAddress)).ToList()
        );
    }
}

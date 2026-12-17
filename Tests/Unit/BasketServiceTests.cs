using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using backend.Data;
using backend.DTOs;
using backend.Entities;
using backend.Enums;
using backend.Services;
using backend.Services.Interfaces;
using backend.Repositories;
using backend.ValueObjects;
using Microsoft.EntityFrameworkCore;
using Moq;
using Xunit;

namespace backend.Tests;

public class BasketServiceTests
{
    private static readonly DateTime Today = new DateTime(2026, 9, 27);
    // The user stands in Vilnius centre; 0.01 of a degree of latitude north of it is about 1.1 km.
    private const double UserLatitude = 54.6872;
    private const double UserLongitude = 25.2797;

    private static readonly BasketService Service = 
        new BasketService(null, null, new FakeDiscountService(null),
            new ItemSimilarityIndex(),
            null,
            Mock.Of<IPriceReportsRepository>());

    private static Item I(int id, string name)
    {
        return new Item { Id = id, Name = name };
    }

    private static Store S(int id, string name)
    {
        return new Store { Id = id, Name = name };
    }

    private static Price P(Store store, Item item, decimal cost)
    {
        return new Price { StoreId = store.Id, Store = store, ItemId = item.Id, Item = item, Cost = cost };
    }

    private static StoreLocation Loc(int storeId, string address, double latitude, double longitude)
    {
        return new StoreLocation { StoreId = storeId, Address = address, Latitude = latitude, Longitude = longitude };
    }

    private static BasketRequestDto Request(string strictness, params BasketRequestItemDto[] items)
    {
        return new BasketRequestDto(items.ToList(), strictness);
    }

    private static async Task<BasketResult> CalculateAsync(
        BasketRequestDto request, IReadOnlyList<Item> items, IReadOnlyList<Price> prices)
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        await using var context = new AppDbContext(options);
        context.Items.AddRange(items.Select(item => new Item { Id = item.Id, Name = item.Name }));
        context.Stores.AddRange(prices.Select(price => price.Store!).DistinctBy(store => store.Id)
            .Select(store => new Store { Id = store.Id, Name = store.Name }));
        context.Prices.AddRange(prices.Select(price => new Price
        {
            ItemId = price.ItemId,
            StoreId = price.StoreId,
            Cost = price.Cost,
            RetailCost = price.RetailCost,
            RecordedAt = price.RecordedAt,
        }));
        await context.SaveChangesAsync();

        var index = new ItemSimilarityIndex();
        index.BuildOrUpdateIndex(items);
        var itemsRepository = new ItemsRepository(context);
        var service = new BasketService(itemsRepository, new BasketsRepository(context),
            new FakeDiscountService(itemsRepository), index,
            Mock.Of<IDistanceProvider>(MockBehavior.Strict),
            Mock.Of<IPriceReportsRepository>());
        return await service.CreateAsync(request);
    }

    // An empty list is the only problem reported, even though "medium" is a bad strictness word too.
    [Fact]
    public void EmptyList_ReportsOnlyThat_EvenWithABadStrictnessWord()
    {
        var emptyListWithBadWord = Request("medium");
        var noExistingItems = new List<int>();

        var problems = Service.FindProblems(emptyListWithBadWord, noExistingItems);

        Assert.Equal(new List<string> { "The list is empty." }, problems);
    }

    // Quantity 0, -3, 1001 and an unknown id 999 in one request give four messages, each naming its item id.
    [Fact]
    public void BadQuantitiesAndUnknownIds_AreAllReportedByItemId()
    {
        var request = Request("normal", new(1, 0), new(2, -3), new(3, 1001), new(999, 1));

        var problems = Service.FindProblems(request, new List<int> { 1, 2, 3 });

        Assert.Equal(4, problems.Count);
        Assert.Contains("Item 1: quantity must be at least 1.", problems);
        Assert.Contains("Item 2: quantity must be at least 1.", problems);
        Assert.Contains("Item 3: quantity must be at most 1000.", problems);
        Assert.Contains("Item 999 does not exist.", problems);
    }

    // Item 5 twice, once with quantity 0: the bad copy is rejected instead of being hidden by merging.
    [Fact]
    public void DuplicateIdWithOneBadQuantity_IsStillRejected()
    {
        var request = Request(null, new(5, 2), new(5, 0));

        var problems = Service.FindProblems(request, new List<int> { 5 });

        Assert.Equal(new List<string> { "Item 5: quantity must be at least 1." }, problems);
    }

    // 101 rows and the word "medium" give two messages in one answer, not one at a time.
    [Fact]
    public void TooManyRowsAndUnknownStrictnessWord_AreBothReported()
    {
        var rows = Enumerable.Range(1, 101).Select(_ => new BasketRequestItemDto(1, 1)).ToList();

        var problems = Service.FindProblems(new BasketRequestDto(rows, "medium"), new List<int> { 1 });

        Assert.Equal(2, problems.Count);
        Assert.Contains("The list has more than 100 rows.", problems);
        Assert.Contains("Strictness must be one of: broad, normal, strict.", problems);
    }

    // Max stores 0 and 4 are rejected; 1, 3 and no value at all are fine.
    [Fact]
    public void MaxStoresOutsideOneToThree_IsReported()
    {
        var items = new List<BasketRequestItemDto> { new(1, 1) };
        var existing = new List<int> { 1 };
        var message = new List<string> { "Maximum number of stores must be between 1 and 3." };

        Assert.Equal(message, Service.FindProblems(new BasketRequestDto(items, "normal", MaxStores: 0), existing));
        Assert.Equal(message, Service.FindProblems(new BasketRequestDto(items, "normal", MaxStores: 4), existing));
        Assert.Empty(Service.FindProblems(new BasketRequestDto(items, "normal", MaxStores: 1), existing));
        Assert.Empty(Service.FindProblems(new BasketRequestDto(items, "normal", MaxStores: 3), existing));
        Assert.Empty(Service.FindProblems(new BasketRequestDto(items, "normal"), existing));
    }

    // [7x2, 3x1, 7x3] becomes [7x5 at position 1, 3x1 at position 2]: summed, first appearance first.
    [Fact]
    public void DuplicateIds_MergeIntoOneEntry_InFirstAppearanceOrder()
    {
        var merged = Service.MergeDuplicates(new List<BasketRequestItemDto> { new(7, 2), new(3, 1), new(7, 3) });

        Assert.Equal(2, merged.Count);
        Assert.Equal(1, merged[0].Position);
        Assert.Equal(7, merged[0].ItemId);
        Assert.Equal(5, merged[0].Quantity);
        Assert.Equal(2, merged[1].Position);
        Assert.Equal(3, merged[1].ItemId);
        Assert.Equal(1, merged[1].Quantity);
    }

    // Gamma has the cheapest milk but no bread, so Beta wins with both.
    [Fact]
    public async Task StoreMissingOneRow_IsOutEvenIfCheaperElsewhere()
    {
        var milk = I(1, "pienas");
        var bread = I(2, "duona");
        var gamma = S(1, "Gamma");
        var beta = S(2, "Beta");
        var prices = new List<Price> { P(gamma, milk, 0.50m), P(beta, milk, 1.20m), P(beta, bread, 0.50m) };
        var result = await CalculateAsync(Request("normal", new(1, 1), new(2, 1)), [milk, bread], prices);
        var basket = Assert.IsType<BasketResponseDto>(result.Basket);

        Assert.Equal("Beta", basket.StoreName);
        Assert.Equal(1.70m, basket.GroceriesTotal);
    }

    // The clicked milk costs 1.50 but a similar milk in the same store costs 1.10, so the row shows the cheaper one.
    [Fact]
    public async Task OwnStoreCheaperSimilarProduct_ReplacesTheClickedOne()
    {
        var milk = I(1, "pienas");
        var cheaper = I(2, "pienas 1l");
        var alpha = S(1, "Alpha");
        var prices = new List<Price> { P(alpha, milk, 1.50m), P(alpha, cheaper, 1.10m) };

        var result = await CalculateAsync(Request("normal", new BasketRequestItemDto(1, 1)), [milk, cheaper], prices);
        var basket = Assert.IsType<BasketResponseDto>(result.Basket);

        var row = Assert.Single(basket.Rows);
        Assert.Equal(2, row.ItemId);
        Assert.Equal("pienas 1l", row.ItemName);
        Assert.Equal(1.10m, row.UnitCost);
    }

    // At equal cost the exact name match wins (even with the higher id 9); at equal similarity the lower id wins.
    [Fact]
    public async Task SameCost_MoreSimilarNameWins_ThenLowerItemId()
    {
        var clicked = I(9, "pienas");
        var similar = I(2, "pienas 1l");
        var alpha = S(1, "Alpha");
        var prices = new List<Price> { P(alpha, similar, 1.00m), P(alpha, clicked, 1.00m) };

        var request = Request("normal", new BasketRequestItemDto(9, 1));
        var result = await CalculateAsync(request, [clicked, similar], prices);
        var basket = Assert.IsType<BasketResponseDto>(result.Basket);

        Assert.Equal(9, Assert.Single(basket.Rows).ItemId);

        var twinLater = I(3, "pienas 1l");
        var twinEarlier = I(2, "pienas 1l");
        prices = new List<Price> { P(alpha, clicked, 2.00m), P(alpha, twinLater, 1.00m), P(alpha, twinEarlier, 1.00m) };

        result = await CalculateAsync(request, [clicked, twinLater, twinEarlier], prices);
        basket = Assert.IsType<BasketResponseDto>(result.Basket);

        Assert.Equal(2, Assert.Single(basket.Rows).ItemId);
    }

    // Both stores total 2.00; Tie-A wins by name even though Tie-B has the lower id and was listed first.
    [Fact]
    public async Task EqualTotals_StoreWhoseNameSortsFirstWins()
    {
        var kefir = I(1, "kefyras");
        var tieB = S(1, "Tie-B");
        var tieA = S(2, "Tie-A");
        var prices = new List<Price> { P(tieB, kefir, 2.00m), P(tieA, kefir, 2.00m) };

        var result = await CalculateAsync(Request("normal", new BasketRequestItemDto(1, 1)), [kefir], prices);
        var basket = Assert.IsType<BasketResponseDto>(result.Basket);

        Assert.Equal("Tie-A", basket.StoreName);
    }

    // Broad (0.2) accepts the cheaper 0.24 match, normal (0.3) only the 0.33 match, strict (0.5) nothing.
    [Fact]
    public async Task HigherStrictness_ShrinksCandidates_UntilNoStoreCanFill()
    {
        // against "pienas": "pienas 2.5% 1l" scores 0.33, "pienas 2.5% rieb 1l" scores 0.24
        var clicked = I(1, "pienas");
        var closeMatch = I(2, "pienas 2.5% 1l");
        var farMatch = I(3, "pienas 2.5% rieb 1l");
        var epsilon = S(1, "Epsilon");
        var zeta = S(2, "Zeta");
        var items = new List<Item> { clicked, closeMatch, farMatch };
        var prices = new List<Price> { P(epsilon, closeMatch, 3.00m), P(zeta, farMatch, 2.00m) };
        var requested = new BasketRequestItemDto(1, 1);

        var broad = await CalculateAsync(Request("broad", requested), items, prices);
        var normal = await CalculateAsync(Request("normal", requested), items, prices);
        var strict = await CalculateAsync(Request("strict", requested), items, prices);

        Assert.Equal("Zeta", Assert.IsType<BasketResponseDto>(broad.Basket).StoreName);
        Assert.Equal("Epsilon", Assert.IsType<BasketResponseDto>(normal.Basket).StoreName);
        Assert.Equal(BasketOutcome.NoCompleteBasket, strict.Outcome);
    }

    // Milk 1.20 x2 and bread 0.50 x1 give row totals 2.40 and 0.50 and a basket total of 2.90.
    [Fact]
    public async Task RowTotalIsUnitCostTimesQuantity_AndTotalIsTheSumOfRows()
    {
        var milk = I(1, "pienas");
        var bread = I(2, "duona");
        var beta = S(1, "Beta");
        var prices = new List<Price> { P(beta, milk, 1.20m), P(beta, bread, 0.50m) };
        var result = await CalculateAsync(Request("normal", new(1, 2), new(2, 1)), [milk, bread], prices);
        var basket = Assert.IsType<BasketResponseDto>(result.Basket);

        Assert.Equal(new List<decimal> { 2.40m, 0.50m }, basket.Rows.Select(row => row.RowTotal));
        Assert.Equal(2.90m, basket.GroceriesTotal);
    }

    // A store's basket as StoreBaskets builds it: one row per position the store can fill, each carrying its store.
    private static Basket StoreBasket(Store store, params (int Position, decimal RowTotal)[] rows)
    {
        return new Basket
        {
            StoreId = store.Id,
            StoreName = store.Name,
            GroceriesTotal = rows.Sum(row => row.RowTotal),
            Items = rows
                .Select(row => new BasketItem
                {
                    Position = row.Position, RowTotal = row.RowTotal, StoreId = store.Id, StoreName = store.Name
                })
                .ToList()
        };
    }

    private static List<BasketRequestItem> Rows(int count)
    {
        return Enumerable.Range(1, count)
            .Select(position => new BasketRequestItem { Position = position, ItemId = position, Quantity = 1 })
            .ToList();
    }

    // Alpha has row 1 for 2.00 and row 2 for 5.00, Beta 3.00 and 1.00: row 1 comes from Alpha, row 2 from Beta.
    // Row 3 costs 4.00 in both and goes to Alpha, the name that sorts first. 7.00 in all.
    [Fact]
    public void CombineBaskets_BuysEachRowWhereItIsCheapest_OnEqualCostTheFirstName()
    {
        var alpha = StoreBasket(S(1, "Alpha"), (1, 2.00m), (2, 5.00m), (3, 4.00m));
        var beta = StoreBasket(S(2, "Beta"), (1, 3.00m), (2, 1.00m), (3, 4.00m));

        var combination = Service.CombineBaskets(new List<Basket> { beta, alpha }, Rows(3));

        Assert.NotNull(combination);
        Assert.Equal(7.00m, combination.GroceriesTotal);
        Assert.Equal("Alpha + Beta", combination.StoreName);
        Assert.Equal(new List<string?> { "Alpha", "Beta", "Alpha" }, combination.Items.Select(item => item.StoreName).ToList());
        Assert.Equal(new List<string> { "Alpha", "Beta" }, combination.Stops.Select(stop => stop.StoreName).ToList());
    }

    // Row 2 is in neither store, so the two cannot be combined; and when Alpha is cheapest for every row, Beta would buy nothing.
    [Fact]
    public void CombineBaskets_RowInNoStoreOrStoreWithNothingToBuy_GivesNull()
    {
        var alphaRowOne = StoreBasket(S(1, "Alpha"), (1, 2.00m));
        var betaRowOne = StoreBasket(S(2, "Beta"), (1, 1.00m));
        var alphaCheapest = StoreBasket(S(1, "Alpha"), (1, 1.00m), (2, 1.00m));
        var betaDearer = StoreBasket(S(2, "Beta"), (1, 2.00m), (2, 2.00m));

        Assert.Null(Service.CombineBaskets(new List<Basket> { alphaRowOne, betaRowOne }, Rows(2)));
        Assert.Null(Service.CombineBaskets(new List<Basket> { alphaCheapest, betaDearer }, Rows(2)));
    }

    // Three stores, each the cheapest for one of three rows: max stores 2 gives the three pairs, 3 adds the set of all three, 1 gives nothing.
    [Fact]
    public void Combinations_PairsForTwo_AlsoThreesForThree_NoneForOne()
    {
        var stores = new List<Basket>
        {
            StoreBasket(S(1, "Alpha"), (1, 1.00m), (2, 5.00m), (3, 5.00m)),
            StoreBasket(S(2, "Beta"), (1, 5.00m), (2, 1.00m), (3, 5.00m)),
            StoreBasket(S(3, "Gamma"), (1, 5.00m), (2, 5.00m), (3, 1.00m))
        };

        Assert.Empty(Service.Combinations(stores, Rows(3), 1));
        Assert.Equal(3, Service.Combinations(stores, Rows(3), 2).Count);
        var upToThree = Service.Combinations(stores, Rows(3), 3);
        Assert.Equal(4, upToThree.Count);
        Assert.Equal(3.00m, Service.CheaperCombination(upToThree, null)!.GroceriesTotal);
    }

    // Two combinations cost 4.00: the one with two stores goes before the one with three.
    [Fact]
    public void CheaperCombination_OnEqualTotals_PrefersFewerStores()
    {
        var three = new Basket
        {
            StoreName = "Alpha + Beta + Gamma", GroceriesTotal = 4.00m,
            Stops = new List<BasketStop> { new(), new(), new() }
        };
        var two = new Basket
        {
            StoreName = "Beta + Gamma", GroceriesTotal = 4.00m,
            Stops = new List<BasketStop> { new(), new() }
        };

        Assert.Same(two, Service.CheaperCombination(new List<Basket> { three, two }, null));
    }

    // The combination costs 4.00: it wins against a store at 4.01, not against a store at 4.00.
    [Fact]
    public void CheaperCombination_StoreCostsTheSameOrLess_GivesNull()
    {
        var combination = new Basket { StoreName = "Beta + Gamma", GroceriesTotal = 4.00m };
        var combinations = new List<Basket> { combination };

        Assert.Same(combination, Service.CheaperCombination(combinations, new Basket { GroceriesTotal = 4.01m }));
        Assert.Null(Service.CheaperCombination(combinations, new Basket { GroceriesTotal = 4.00m }));
    }

    // Gamma has only milk (0.50), Beta milk 1.20 and bread 0.50, Alpha both for 1.00 each.
    // Max stores 2: milk at Gamma + bread at Beta is 1.00 and goes first, then Beta 1.70 and Alpha 2.00 as today.
    [Fact]
    public async Task MaxStoresTwo_CheaperCombinationGoesFirst_ThenEverySingleStore()
    {
        var milk = I(1, "pienas");
        var bread = I(2, "duona");
        var gamma = S(1, "Gamma");
        var beta = S(2, "Beta");
        var alpha = S(3, "Alpha");
        var prices = new List<Price>
        {
            P(gamma, milk, 0.50m), P(beta, milk, 1.20m), P(beta, bread, 0.50m),
            P(alpha, milk, 1.00m), P(alpha, bread, 1.00m)
        };
        var request = Request("normal", new(1, 1), new(2, 1)) with { MaxStores = 2 };

        var result = await CalculateAsync(request, [milk, bread], prices);
        var basket = Assert.IsType<BasketResponseDto>(result.Basket);

        Assert.Equal("Beta + Gamma", basket.StoreName);
        Assert.Equal(1.00m, basket.GroceriesTotal);
        Assert.Equal(new List<string> { "Beta", "Alpha" }, basket.Alternatives.Select(a => a.StoreName).ToList());
    }

    // Alpha is the cheapest for both rows, so no second store has anything to add: the answer is today's, Alpha then Beta.
    [Fact]
    public async Task MaxStoresTwo_NoStoreIsCheaperForAnyRow_GivesNoCombination()
    {
        var milk = I(1, "pienas");
        var bread = I(2, "duona");
        var alpha = S(1, "Alpha");
        var beta = S(2, "Beta");
        var prices = new List<Price>
        {
            P(alpha, milk, 1.00m), P(alpha, bread, 1.00m), P(beta, milk, 2.00m), P(beta, bread, 2.00m)
        };
        var request = Request("normal", new(1, 1), new(2, 1)) with { MaxStores = 2 };

        var result = await CalculateAsync(request, [milk, bread], prices);
        var basket = Assert.IsType<BasketResponseDto>(result.Basket);

        Assert.Equal("Alpha", basket.StoreName);
        Assert.Equal("Beta", Assert.Single(basket.Alternatives).StoreName);
    }

    // Gamma has only milk and Delta only bread. With max stores 1 nothing can fill the basket; with 2 the pair is the only card.
    [Fact]
    public async Task NoSingleStoreHasEverything_CombinationIsTheOnlyCard()
    {
        var milk = I(1, "pienas");
        var bread = I(2, "duona");
        var gamma = S(1, "Gamma");
        var delta = S(2, "Delta");
        var prices = new List<Price> { P(gamma, milk, 0.50m), P(delta, bread, 0.70m) };
        var oneStore = Request("normal", new(1, 1), new(2, 1));

        var alone = await CalculateAsync(oneStore, [milk, bread], prices);
        var together = await CalculateAsync(oneStore with { MaxStores = 2 }, [milk, bread], prices);

        Assert.Equal(BasketOutcome.NoCompleteBasket, alone.Outcome);
        var basket = Assert.IsType<BasketResponseDto>(together.Basket);
        Assert.Equal("Delta + Gamma", basket.StoreName);
        Assert.Equal(1.20m, basket.GroceriesTotal);
        Assert.Empty(basket.Alternatives);
    }

    private static Basket CombinationOf(params int[] storeIds)
    {
        return new Basket { Stops = storeIds.Select(storeId => new BasketStop { StoreId = storeId }).ToList() };
    }

    // Rimi has 7 shops, 1.1 km to 7.8 km north of the user: the 5 nearest stay. Iki's shop at 2.2 km stays, its shop at 111 km is beyond max 100 km.
    [Fact]
    public void ShopsNearUser_KeepsTheFiveNearestOfEachStore_WithinMaxKm()
    {
        var shops = Enumerable.Range(1, 7)
            .Select(number => Loc(1, $"Rimi {number}", UserLatitude + number * 0.01, UserLongitude))
            .Reverse()
            .ToList();
        shops.Add(Loc(2, "Iki near", UserLatitude + 0.02, UserLongitude));
        shops.Add(Loc(2, "Iki far", UserLatitude + 1, UserLongitude));

        var near = Service.ShopsNearUser(shops, UserLatitude, UserLongitude, 100);

        Assert.Equal(
            new List<string> { "Rimi 1", "Rimi 2", "Rimi 3", "Rimi 4", "Rimi 5", "Iki near" },
            near.Select(shop => shop.Address).ToList());
    }

    // Iki's shop is 11.1 km north. Maxima has a shop 1.1 km south and one 10 km north, on the way to Iki.
    // Through the nearest Maxima the trip is 1.1 + 12.2 km; through the one on the way it is 10 + 1.1 = 11.1 km, so that one is visited, first.
    [Fact]
    public void ShortestTrip_PicksTheShopThatMakesTheWholeTripShortest_NotTheNearestToTheUser()
    {
        var shops = new List<StoreLocation>
        {
            Loc(1, "Maxima near", UserLatitude - 0.01, UserLongitude),
            Loc(1, "Maxima on the way", UserLatitude + 0.09, UserLongitude),
            Loc(2, "Iki", UserLatitude + 0.10, UserLongitude)
        };

        var trip = Service.ShortestTrip(CombinationOf(1, 2), shops, UserLatitude, UserLongitude, 100);

        Assert.NotNull(trip);
        Assert.Equal(new List<string> { "Maxima on the way", "Iki" }, trip.Select(shop => shop.Address).ToList());
    }

    // Three shops on one line north of the user, at 1.1, 2.2 and 3.3 km: they are visited nearest first, whatever the order of the stores.
    [Fact]
    public void ShortestTrip_ThreeStores_VisitsThemInTheShortestOrder()
    {
        var shops = new List<StoreLocation>
        {
            Loc(1, "Maxima", UserLatitude + 0.02, UserLongitude),
            Loc(2, "Iki", UserLatitude + 0.03, UserLongitude),
            Loc(3, "Rimi", UserLatitude + 0.01, UserLongitude)
        };

        var trip = Service.ShortestTrip(CombinationOf(1, 2, 3), shops, UserLatitude, UserLongitude, 100);

        Assert.NotNull(trip);
        Assert.Equal(new List<string> { "Rimi", "Maxima", "Iki" }, trip.Select(shop => shop.Address).ToList());
    }

    // By road: user to Maxima 5, user to Iki 5, Maxima to Iki 10, Iki to Maxima 3. Iki first is 8 km, Maxima first is 15 km; the way home is 5 km for both.
    [Fact]
    public void ShortestRoadTrip_PicksTheOrderThatIsShorterByRoad()
    {
        var shops = new List<StoreLocation> { Loc(1, "Maxima", 0, 0), Loc(2, "Iki", 0, 0) };
        var roadKm = new List<List<double?>> { new() { 5, 5 }, new() { 0, 10 }, new() { 3, 0 } };

        var trip = Service.ShortestRoadTrip(shops, roadKm, 100);

        Assert.NotNull(trip);
        Assert.Equal(new List<string> { "Iki", "Maxima" }, trip.Select(shop => shop.Address).ToList());
        Assert.Equal(8, Service.RoadTripKm(shops, roadKm, trip));
        Assert.Equal(13, Service.RoadLoopKm(shops, roadKm, trip));
    }

    // Three shops: user to Iki 1, Iki to Rimi 2, Rimi to Maxima 3 is 6 km; every other leg is 9 km, so every other order is longer.
    [Fact]
    public void ShortestRoadTrip_ThreeShops_AddsAllThreeLegs()
    {
        var shops = new List<StoreLocation> { Loc(1, "Maxima", 0, 0), Loc(2, "Iki", 0, 0), Loc(3, "Rimi", 0, 0) };
        var roadKm = new List<List<double?>>
        {
            new() { 9, 1, 9 },
            new() { 0, 9, 9 },
            new() { 9, 0, 2 },
            new() { 3, 9, 0 }
        };

        var trip = Service.ShortestRoadTrip(shops, roadKm, 100);

        Assert.NotNull(trip);
        Assert.Equal(new List<string> { "Iki", "Rimi", "Maxima" }, trip.Select(shop => shop.Address).ToList());
        Assert.Equal(6, Service.RoadTripKm(shops, roadKm, trip));
    }

    // Iki first is 8 km but has no road from Iki to Maxima, so Maxima first (15 km) is used; at max 10 km no order is left.
    [Fact]
    public void ShortestRoadTrip_SkipsAnOrderWithoutARoadOrBeyondMaxKm()
    {
        var shops = new List<StoreLocation> { Loc(1, "Maxima", 0, 0), Loc(2, "Iki", 0, 0) };
        var roadKm = new List<List<double?>> { new() { 5, 5 }, new() { 0, 10 }, new() { null, 0 } };

        var trip = Service.ShortestRoadTrip(shops, roadKm, 100);

        Assert.NotNull(trip);
        Assert.Equal(new List<string> { "Maxima", "Iki" }, trip.Select(shop => shop.Address).ToList());
        Assert.Null(Service.ShortestRoadTrip(shops, roadKm, 10));
    }

    // A trip of 3.5 km, Iki first, 4.5 km with the way home: the stops, the name and the basket's store follow the trip, travel is 4.5 x 0.20 = 0.90.
    [Fact]
    public void SetTrip_WritesTheStopsInVisitingOrder_AndChargesTheWayHome()
    {
        var combination = new Basket
        {
            StoreId = 4,
            StoreName = "Assorti + Iki",
            Stops = new List<BasketStop>
            {
                new() { Position = 1, StoreId = 4, StoreName = "Assorti" },
                new() { Position = 2, StoreId = 3, StoreName = "Iki" }
            }
        };
        var trip = new List<StoreLocation> { Loc(3, "Iki street 3", 0, 0), Loc(4, "Assorti street 4", 0, 0) };

        Service.SetTrip(combination, trip, 3.5, 4.5, 0.2m);

        Assert.Equal("Iki + Assorti", combination.StoreName);
        Assert.Equal(3, combination.StoreId);
        Assert.Equal(new List<string> { "Iki street 3", "Assorti street 4" }, combination.Stops.Select(stop => stop.LocationAddress).ToList());
        Assert.Equal(new List<int> { 1, 2 }, combination.Stops.Select(stop => stop.Position).ToList());
        Assert.Equal(3.5, combination.DistanceKm);
        Assert.Equal(0.90m, combination.TravelCost);
    }

    // The shortest trip to Maxima and Iki is 11.1 km: no trip at max 10 km. And without a shop of Iki near the user there is no trip at all.
    [Fact]
    public void ShortestTrip_BeyondMaxKmOrAStoreWithoutAShop_GivesNull()
    {
        var maxima = Loc(1, "Maxima on the way", UserLatitude + 0.09, UserLongitude);
        var iki = Loc(2, "Iki", UserLatitude + 0.10, UserLongitude);

        Assert.Null(Service.ShortestTrip(
            CombinationOf(1, 2), new List<StoreLocation> { maxima, iki }, UserLatitude, UserLongitude, 10));
        Assert.Null(Service.ShortestTrip(
            CombinationOf(1, 2), new List<StoreLocation> { maxima }, UserLatitude, UserLongitude, 100));
    }

    // Maxima's shops are 11 km and 1.1 km from the user, Iki's is 0.1 km: a Maxima basket gets the 1.1 km shop, not Iki's nearer one.
    [Fact]
    public void ShopInRange_PicksTheNearestShopOfTheBasketsOwnStore()
    {
        var shops = new List<StoreLocation>
        {
            Loc(1, "Maxima far", 54.7872, 25.2797),
            Loc(1, "Maxima near", 54.6972, 25.2797),
            Loc(2, "Iki nearest", 54.6882, 25.2797)
        };
        var maximaBasket = new Basket { StoreId = 1 };

        var shop = Service.ShopInRange(maximaBasket, shops, UserLatitude, UserLongitude, 100);

        Assert.Equal("Maxima near", shop.Address);
    }

    // Rimi's only shop is 111 km away: out at max 100 km, in at max 120 km. Store 3 has no shops, so it is out at any distance.
    [Fact]
    public void ShopInRange_BeyondMaxKmOrNoShops_GivesNull()
    {
        var shops = new List<StoreLocation> { Loc(1, "Rimi far", 55.6872, 25.2797) };
        var rimiBasket = new Basket { StoreId = 1 };
        var basketOfStoreWithoutShops = new Basket { StoreId = 3 };

        Assert.Null(Service.ShopInRange(rimiBasket, shops, UserLatitude, UserLongitude, 100));
        Assert.NotNull(Service.ShopInRange(rimiBasket, shops, UserLatitude, UserLongitude, 120));
        Assert.Null(Service.ShopInRange(basketOfStoreWithoutShops, shops, UserLatitude, UserLongitude, 100));
    }

    // At 0.20 per km and max 100 km: Rimi has no road and Iki is 120 km by road, so both are out; Maxima at 34 km costs 34 x 2 x 0.20 = 13.60.
    [Fact]
    public void AddTravel_DropsNoRoadAndTooFar_AndCostsTheRoundTrip()
    {
        var baskets = new List<Basket>
        {
            new() { StoreName = "Rimi" },
            new() { StoreName = "Maxima" },
            new() { StoreName = "Iki" }
        };
        var shops = new List<StoreLocation>
        {
            Loc(1, "Rimi street 1", UserLatitude, UserLongitude),
            Loc(2, "Maxima street 2", UserLatitude, UserLongitude),
            Loc(3, "Iki street 3", UserLatitude, UserLongitude)
        };
        var roadKm = new List<double?> { null, 34, 120 };

        var withTravel = Service.AddTravel(baskets, shops, roadKm, 0.20m, 100);

        var maxima = Assert.Single(withTravel);
        Assert.Equal("Maxima", maxima.StoreName);
        Assert.Equal(34.0, maxima.DistanceKm);
        Assert.Equal("Maxima street 2", maxima.LocationAddress);
        Assert.Equal(13.60m, maxima.TravelCost);
    }

    // Maxima: 20.00 groceries + 13.60 travel = 33.60. Iki: 22.00 + 1.20 = 23.20, so Iki comes first although its groceries cost more, and Maxima stays second.
    [Fact]
    public void RankBaskets_CountsTravel_NotGroceriesAlone()
    {
        var maxima = new Basket { StoreName = "Maxima", GroceriesTotal = 20.00m, TravelCost = 13.60m };
        var iki = new Basket { StoreName = "Iki", GroceriesTotal = 22.00m, TravelCost = 1.20m };

        var ranked = Service.RankBaskets(new List<Basket> { maxima, iki });

        Assert.Equal(new List<string> { "Iki", "Maxima" }, ranked.Select(b => b.StoreName));
    }

    // null (field left out of the JSON) and [] both give zero rows, so a first basket never fails on the missing list.
    [Fact]
    public void NullOrEmptyBannedIds_GiveZeroRows()
    {
        Assert.Empty(Service.ToBannedItems(null));
        Assert.Empty(Service.ToBannedItems(new List<int>()));
    }

    // [4, 9, 4] becomes two rows, 4 then 9: the repeat is dropped and the first appearance keeps its place.
    [Fact]
    public void DuplicateBannedIds_AreStoredOnce_InFirstAppearanceOrder()
    {
        var banned = Service.ToBannedItems(new List<int> { 4, 9, 4 });

        Assert.Equal(new List<int> { 4, 9 }, banned.Select(b => b.ItemId));
    }

    // Opening a saved basket whose banned rows are 4 and 9 shows bannedIds [4, 9], so the next recalculate can resend them.
    [Fact]
    public void OpeningSavedBasket_ShowsItsBannedIds()
    {
        var basket = new Basket
        {
            StoreName = "Alpha",
            BannedItems = new List<BannedItem> { new() { ItemId = 4 }, new() { ItemId = 9 } }
        };

        var response = Service.ToResponse(basket);

        Assert.Equal(new List<int> { 4, 9 }, response.BannedIds);
    }

    // An exaggerated discount exists at store 1 only: asking for store 1 gives Exaggerated, store 2 gives Real.
    [Fact]
    public void VerdictFor_UsesTheStoresOwnFlag_AndRealWhenThereIsNone()
    {
        // retail:10 . 10 x10, 8 x20, 6.
        var store = S(1, "Alpha");
        var fish = I(1, "lasisa");
        var prices = new List<Price> { P(store, fish, 6m) };
        prices[0].RetailCost = 10m;
        prices[0].RecordedAt = Today;
        for (var d = 1; d <= 20; d++)
            prices.Add(P(store, fish, 8m));
        for (var d = 21; d <= 30; d++)
            prices.Add(P(store, fish, 10m));
        for (var d = 1; d <= 30; d++)
            prices[d].RecordedAt = Today.AddDays(-d);

        Assert.Equal(DiscountVerdict.Exaggerated, Service.VerdictFor(prices, 1, Today));
        Assert.Equal(DiscountVerdict.Real, Service.VerdictFor(prices, 2, Today));
    }
}

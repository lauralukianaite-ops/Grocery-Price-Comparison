using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading.Tasks;
using backend.Controllers;
using backend.Data;
using backend.DTOs;
using backend.Entities;
using backend.Enums;
using backend.Repositories;
using backend.Services;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Moq;
using Xunit;

namespace backend.Tests.Integration;

// Real controller, service and repositories on an in-memory database; only Google is replaced.
public class BasketIntegrationTests
{
    private const double UserLatitude = 54.6872;
    private const double UserLongitude = 25.2797;
    private const int Milk = 1;
    private const int Bread = 2;
    private const int Kefir = 3;

    private readonly AppDbContext _context;
    private readonly FixedDistanceProvider _distances = new();
    private readonly BasketsController _controller;

    // xUnit builds a new instance for every test, so every test gets its own empty database.
    public BasketIntegrationTests()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        _context = new AppDbContext(options);
        Seed();

        var index = new ItemSimilarityIndex();
        index.BuildOrUpdateIndex(_context.Items.AsNoTracking().ToList());
        _controller = CreateController(index);
    }

    private BasketsController CreateController(IItemSimilarityIndex index, IItemsRepository? itemsRepository = null)
    {
        itemsRepository ??= new ItemsRepository(_context);
        var service = new BasketService(
            itemsRepository,
            new BasketsRepository(_context),
            new FakeDiscountService(itemsRepository),
            index,
            _distances,
            new PriceReportsRepository(_context));
        return new BasketsController(service);
    }

    // Milk + bread: Rimi 19.00 (shop 111 km away), Maxima 20.00 (road 34 km), Iki 22.00 (road 3 km); Assorti has no bread.
    private void Seed()
    {
        _context.Items.AddRange(
            new Item { Id = Milk, Name = "pienas" },
            new Item { Id = Bread, Name = "duona" },
            new Item { Id = Kefir, Name = "kefyras" });

        _context.Stores.AddRange(
            new Store { Id = 1, Name = "Rimi" },
            new Store { Id = 2, Name = "Maxima" },
            new Store { Id = 3, Name = "Iki" },
            new Store { Id = 4, Name = "Assorti" });

        _context.Prices.AddRange(
            new Price { StoreId = 1, ItemId = Milk, Cost = 9.00m },
            new Price { StoreId = 1, ItemId = Bread, Cost = 10.00m },
            new Price { StoreId = 2, ItemId = Milk, Cost = 10.00m },
            new Price { StoreId = 2, ItemId = Bread, Cost = 10.00m },
            new Price { StoreId = 3, ItemId = Milk, Cost = 11.00m },
            new Price { StoreId = 3, ItemId = Bread, Cost = 11.00m },
            new Price { StoreId = 4, ItemId = Milk, Cost = 1.00m });

        // 1 degree of latitude is about 111 km, so these shops are 111 km, 11 km and 1.1 km north of the user.
        _context.StoreLocations.AddRange(
            new StoreLocation { StoreId = 1, Address = "Rimi street 1", Latitude = 55.6872, Longitude = UserLongitude },
            new StoreLocation { StoreId = 2, Address = "Maxima street 2", Latitude = 54.7872, Longitude = UserLongitude },
            new StoreLocation { StoreId = 3, Address = "Iki street 3", Latitude = 54.6972, Longitude = UserLongitude });

        _context.SaveChanges();

        _distances.RoadKm.Add(("Rimi street 1", 150));
        _distances.RoadKm.Add(("Maxima street 2", 34));
        _distances.RoadKm.Add(("Iki street 3", 3));
    }

    // Assorti gets a shop 0.55 km north of the user. By road: 1 km from the user, 4 km on to Iki, 0.5 km from Iki to it.
    private void AddAssortiShop()
    {
        _context.StoreLocations.Add(
            new StoreLocation { StoreId = 4, Address = "Assorti street 4", Latitude = 54.6922, Longitude = UserLongitude });
        _context.SaveChanges();
        _distances.RoadKm.Add(("Assorti street 4", 1));
        _distances.RoadKmBetweenShops.Add(("Assorti street 4", "Iki street 3", 4));
        _distances.RoadKmBetweenShops.Add(("Iki street 3", "Assorti street 4", 0.5));
    }

    private static BasketRequestDto MilkAndBread(
        double? latitude = null, double? longitude = null, double? maxKm = null, int? maxStores = null)
    {
        var items = new List<BasketRequestItemDto> { new(Milk, 1), new(Bread, 1) };
        return new BasketRequestDto(items, "normal", null, latitude, longitude, null, maxKm, maxStores);
    }

    private async Task<BasketResponseDto> CreateOk(BasketRequestDto request)
    {
        var result = await _controller.Create(request);
        var ok = Assert.IsType<OkObjectResult>(result);
        return Assert.IsType<BasketResponseDto>(ok.Value);
    }

    private async Task<string> Create422(BasketRequestDto request)
    {
        var result = await _controller.Create(request);
        var unprocessable = Assert.IsType<UnprocessableEntityObjectResult>(result);
        return Assert.IsType<string>(unprocessable.Value);
    }

    // No location: Rimi wins on groceries alone (19.00), Maxima 20.00 and Iki 22.00 follow, Assorti has no bread so it is not there, and Google is never asked.
    [Fact]
    public async Task WithoutLocation_CheapestGroceriesWin_AndNoDistancesAreAsked()
    {
        var basket = await CreateOk(MilkAndBread());

        Assert.Equal("Rimi", basket.StoreName);
        Assert.Equal(19.00m, basket.GroceriesTotal);
        Assert.Equal(0m, basket.TravelCost);
        Assert.Equal(19.00m, basket.GrandTotal);
        Assert.Null(basket.DistanceKm);
        Assert.Null(basket.LocationAddress);
        Assert.Equal(new List<string> { "Maxima", "Iki" }, basket.Alternatives.Select(a => a.StoreName));
        Assert.Equal(new List<decimal> { 20.00m, 22.00m }, basket.Alternatives.Select(a => a.GrandTotal));
        Assert.Equal(0, _distances.Calls);
    }

    // With a location: Rimi is 111 km away and out. Iki 22.00 + 1.20 = 23.20 wins, Maxima 20.00 + 13.60 = 33.60 is the only alternative.
    [Fact]
    public async Task WithLocation_LowestGroceriesPlusTravelWins()
    {
        var basket = await CreateOk(MilkAndBread(UserLatitude, UserLongitude));

        Assert.Equal("Iki", basket.StoreName);
        Assert.Equal(22.00m, basket.GroceriesTotal);
        Assert.Equal(1.20m, basket.TravelCost);
        Assert.Equal(23.20m, basket.GrandTotal);
        Assert.Equal(3.0, basket.DistanceKm);
        Assert.Equal("Iki street 3", basket.LocationAddress);
        var maxima = Assert.Single(basket.Alternatives);
        Assert.Equal("Maxima", maxima.StoreName);
        Assert.Equal(13.60m, maxima.TravelCost);
        Assert.Equal(33.60m, maxima.GrandTotal);
        Assert.Equal("Maxima street 2", maxima.LocationAddress);
        Assert.Equal(1, _distances.Calls);
    }

    // Rimi is saved once with Maxima and Iki as its alternatives; opened from the database by its id, it gives the same stores, order, totals and rows.
    [Fact]
    public async Task CreatedBasket_IsSaved_AndOpensTheSameById()
    {
        var created = await CreateOk(MilkAndBread());
        // Forget what create left in memory, so opening has to read everything back from the database.
        _context.ChangeTracker.Clear();

        var result = await _controller.Get(created.Id);
        var opened = Assert.IsType<BasketResponseDto>(Assert.IsType<OkObjectResult>(result).Value);

        Assert.Equal(1, _context.Baskets.Count());
        Assert.Equal(2, _context.AlternativeBaskets.Count());
        Assert.Equal("Rimi", opened.StoreName);
        Assert.Equal(created.GrandTotal, opened.GrandTotal);
        Assert.Equal(new List<int> { Milk, Bread }, opened.Rows.Select(r => r.ItemId));
        Assert.Equal(new List<decimal> { 9.00m, 10.00m }, opened.Rows.Select(r => r.RowTotal));
        Assert.Equal(new List<int> { Milk, Bread }, opened.RequestItems.Select(r => r.ItemId));
        Assert.Equal(new List<string> { "Maxima", "Iki" }, opened.Alternatives.Select(a => a.StoreName));
        Assert.Equal(new List<decimal> { 20.00m, 22.00m }, opened.Alternatives.Select(a => a.GrandTotal));
        Assert.Equal(new List<decimal> { 11.00m, 11.00m }, opened.Alternatives[1].Rows.Select(r => r.RowTotal));
    }

    // Iki sold milk for 10.00 yesterday and today "discounts" it from 15.00 to 11.00, so Iki's milk row in the alternatives is a false discount and Rimi's milk is not.
    [Fact]
    public async Task AlternativeRows_GetTheirOwnStoresVerdict()
    {
        var ikiMilk = _context.Prices.Single(p => p.StoreId == 3 && p.ItemId == Milk);
        ikiMilk.RetailCost = 15.00m;
        _context.Prices.Add(new Price { StoreId = 3, ItemId = Milk, Cost = 10.00m, RecordedAt = DateTime.UtcNow.AddDays(-1) });
        _context.SaveChanges();

        var basket = await CreateOk(MilkAndBread());

        var iki = basket.Alternatives.Single(a => a.StoreName == "Iki");
        Assert.Equal(DiscountVerdict.False, iki.Rows.Single(r => r.ItemId == Milk).Verdict);
        Assert.Equal(DiscountVerdict.Real, iki.Rows.Single(r => r.ItemId == Bread).Verdict);
        Assert.Equal(DiscountVerdict.Real, basket.Rows.Single(r => r.ItemId == Milk).Verdict);
    }

    // Max stores 2: milk at Assorti (1.00) + bread at Maxima (10.00, same as Rimi, Maxima sorts first) is 11.00 and goes before Rimi 19.00.
    // Opened by its id it gives the stops, each row's store and the single stores after it; the report on Maxima's bread is counted on the bread row.
    [Fact]
    public async Task MaxStoresTwo_CombinationGoesFirst_WithStopsAndEachRowsStore()
    {
        _context.PriceReports.Add(new PriceReport { ItemId = Bread, StoreId = 2, ReportedPrice = 9.00m, ReportedAtUtc = DateTime.UtcNow });
        _context.SaveChanges();

        var created = await CreateOk(MilkAndBread(maxStores: 2));
        _context.ChangeTracker.Clear();
        var result = await _controller.Get(created.Id);
        var opened = Assert.IsType<BasketResponseDto>(Assert.IsType<OkObjectResult>(result).Value);

        Assert.Equal("Assorti + Maxima", opened.StoreName);
        Assert.Equal(11.00m, opened.GrandTotal);
        Assert.Equal(new List<string> { "Assorti", "Maxima" }, opened.Stops.Select(s => s.StoreName));
        Assert.Equal(new List<int> { 4, 2 }, opened.Rows.Select(r => r.StoreId));
        Assert.Equal(new List<string> { "Assorti", "Maxima" }, opened.Rows.Select(r => r.StoreName));
        Assert.Equal(new List<int> { 0, 1 }, opened.Rows.Select(r => r.PriceReportCount));
        Assert.Equal(new List<string> { "Rimi", "Maxima", "Iki" }, opened.Alternatives.Select(a => a.StoreName));
        Assert.All(opened.Alternatives[0].Rows, row => Assert.Equal("Rimi", row.StoreName));
    }

    // Maxima sold bread for 9.00 yesterday and today "discounts" it from 15.00 to 10.00.
    // In Assorti + Maxima the bread row is Maxima's, so it is a false discount; the milk row is Assorti's and is not.
    [Fact]
    public async Task CombinationRows_GetTheVerdictOfTheirOwnStore()
    {
        var maximaBread = _context.Prices.Single(p => p.StoreId == 2 && p.ItemId == Bread);
        maximaBread.RetailCost = 15.00m;
        _context.Prices.Add(new Price { StoreId = 2, ItemId = Bread, Cost = 9.00m, RecordedAt = DateTime.UtcNow.AddDays(-1) });
        _context.SaveChanges();

        var basket = await CreateOk(MilkAndBread(maxStores: 2));

        Assert.Equal("Assorti + Maxima", basket.StoreName);
        Assert.Equal(DiscountVerdict.False, basket.Rows.Single(r => r.ItemId == Bread).Verdict);
        Assert.Equal(DiscountVerdict.Real, basket.Rows.Single(r => r.ItemId == Milk).Verdict);
    }

    // Milk at Assorti 1.00 + bread at Iki 11.00 = 12.00.
    // By road Iki first is 3 + 0.5 = 3.5 km and 1 km home, Assorti first is 1 + 4 = 5 km and 3 km home.
    // So the trip is Iki then Assorti: travel 4.5 x 0.20 = 0.90, total 12.90, in front of Iki alone (23.20) and Maxima (33.60).
    [Fact]
    public async Task MaxStoresWithLocation_CombinationGoesFirst_WithTheShorterOrderByRoad()
    {
        AddAssortiShop();

        var basket = await CreateOk(MilkAndBread(UserLatitude, UserLongitude, maxStores: 2));

        Assert.Equal("Iki + Assorti", basket.StoreName);
        Assert.Equal(new List<string> { "Iki street 3", "Assorti street 4" }, basket.Stops.Select(s => s.Address));
        Assert.Equal(12.00m, basket.GroceriesTotal);
        Assert.Equal(3.5, basket.DistanceKm);
        Assert.Equal(0.90m, basket.TravelCost);
        Assert.Equal(12.90m, basket.GrandTotal);
        Assert.Equal(new List<string> { "Iki", "Maxima" }, basket.Alternatives.Select(a => a.StoreName));
    }

    // No road between Assorti's shop and Iki's in either direction: no combination card, Iki alone is first as without max stores.
    [Fact]
    public async Task MaxStoresWithLocation_NoRoadBetweenTheShops_GivesNoCombination()
    {
        AddAssortiShop();
        _distances.RoadKmBetweenShops.Clear();

        var basket = await CreateOk(MilkAndBread(UserLatitude, UserLongitude, maxStores: 2));

        Assert.Equal("Iki", basket.StoreName);
        Assert.Empty(basket.Stops);
    }

    // 60 km by road between the shops: 64 km with the way home, travel 12.80, total 24.80. Iki alone costs 23.20, so no combination card.
    [Fact]
    public async Task MaxStoresWithLocation_CombinationCostsMoreByRoad_GivesNoCombination()
    {
        AddAssortiShop();
        _distances.RoadKmBetweenShops.Clear();
        _distances.RoadKmBetweenShops.Add(("Assorti street 4", "Iki street 3", 60));
        _distances.RoadKmBetweenShops.Add(("Iki street 3", "Assorti street 4", 60));

        var basket = await CreateOk(MilkAndBread(UserLatitude, UserLongitude, maxStores: 2));

        Assert.Equal("Iki", basket.StoreName);
        Assert.Equal(23.20m, basket.GrandTotal);
        Assert.Empty(basket.Stops);
    }

    // Google answers for the single stores but not for the trip between the shops: 503, and nothing is saved.
    [Fact]
    public async Task MaxStoresWithLocation_GoogleFailsOnTheTrip_Gives503()
    {
        AddAssortiShop();
        _distances.FailsBetweenShops = true;

        var result = await _controller.Create(MilkAndBread(UserLatitude, UserLongitude, maxStores: 2));

        var unavailable = Assert.IsType<ObjectResult>(result);
        Assert.Equal(503, unavailable.StatusCode);
        Assert.Empty(_context.Baskets);
    }

    // Bread is only in Rimi, Maxima and Iki, kefir only in Assorti: no single store has both, so the combination is the only card.
    [Fact]
    public async Task MaxStoresWithLocation_NoSingleStoreHasEverything_CombinationIsTheOnlyCard()
    {
        AddAssortiShop();
        _context.Prices.Add(new Price { StoreId = 4, ItemId = Kefir, Cost = 2.00m });
        _context.SaveChanges();
        var items = new List<BasketRequestItemDto> { new(Bread, 1), new(Kefir, 1) };
        var request = new BasketRequestDto(items, "normal", null, UserLatitude, UserLongitude, MaxStores: 2);

        var basket = await CreateOk(request);

        Assert.Equal("Iki + Assorti", basket.StoreName);
        Assert.Equal(13.90m, basket.GrandTotal);
        Assert.Empty(basket.Alternatives);
    }

    // Without max stores the answer is today's: Rimi alone, no stops, and every row carries Rimi.
    [Fact]
    public async Task WithoutMaxStores_NoStops_AndRowsCarryTheBasketsStore()
    {
        var basket = await CreateOk(MilkAndBread());

        Assert.Equal("Rimi", basket.StoreName);
        Assert.Empty(basket.Stops);
        Assert.All(basket.Rows, row => Assert.Equal(1, row.StoreId));
        Assert.All(basket.Rows, row => Assert.Equal("Rimi", row.StoreName));
    }

    // An id that was never saved gives 404.
    [Fact]
    public async Task UnknownBasketId_Gives404()
    {
        var result = await _controller.Get(Guid.NewGuid());

        Assert.IsType<NotFoundResult>(result);
    }

    // Kefir exists as an item but no store sells it, so no store can fill milk + kefir: 422, and nothing is saved.
    [Fact]
    public async Task NoStoreHasAllItems_Gives422_AndSavesNothing()
    {
        var items = new List<BasketRequestItemDto> { new(Milk, 1), new(Kefir, 1) };
        var request = new BasketRequestDto(items, "normal", null, UserLatitude, UserLongitude);

        var message = await Create422(request);

        Assert.StartsWith("No store has all these items.", message);
        Assert.Empty(_context.Baskets);
        Assert.Equal(0, _distances.Calls);
    }

    // Max 1 km: Iki's shop (1.1 km) is out by straight line. Max 2 km: it passes, but its road is 3 km, so it is out after Google.
    [Fact]
    public async Task NoStoreWithinMaxKm_Gives422_ByStraightLineAndByRoad()
    {
        var tooFarByStraightLine = await Create422(MilkAndBread(UserLatitude, UserLongitude, 1));

        Assert.Equal("No store with all these items is within 1 km.", tooFarByStraightLine);
        Assert.Equal(0, _distances.Calls);

        var tooFarByRoad = await Create422(MilkAndBread(UserLatitude, UserLongitude, 2));

        Assert.Equal("No store with all these items is within 2 km.", tooFarByRoad);
        Assert.Equal(1, _distances.Calls);
        Assert.Empty(_context.Baskets);
    }

    // Google does not answer: 503 instead of a crash, and nothing is saved.
    [Fact]
    public async Task GoogleFails_Gives503_AndSavesNothing()
    {
        _distances.Fails = true;

        var result = await _controller.Create(MilkAndBread(UserLatitude, UserLongitude));

        var unavailable = Assert.IsType<ObjectResult>(result);
        Assert.Equal(503, unavailable.StatusCode);
        Assert.Empty(_context.Baskets);
    }

    [Fact]
    public async Task ColdIndex_ReturnsCatalogUnavailableWithoutLookingUpProducts()
    {
        var controller = CreateController(new ItemSimilarityIndex(), Mock.Of<IItemsRepository>(MockBehavior.Strict));

        var result = Assert.IsType<ObjectResult>(await controller.Create(MilkAndBread()));

        Assert.Equal(503, result.StatusCode);
        Assert.Equal("urn:pricebasket:basket-catalog-unavailable", Assert.IsType<ProblemDetails>(result.Value).Type);
        Assert.Empty(_context.Baskets);
        Assert.Equal(0, _distances.Calls);
    }

    [Fact]
    public async Task ColdIndex_InvalidRequestReturns400WithoutLookingUpProducts()
    {
        var controller = CreateController(new ItemSimilarityIndex(), Mock.Of<IItemsRepository>(MockBehavior.Strict));
        var request = new BasketRequestDto([new(Milk, 0)], "normal");

        var result = Assert.IsType<BadRequestObjectResult>(await controller.Create(request));

        Assert.Equal(new[] { "Item 1: quantity must be at least 1." }, Assert.IsType<List<string>>(result.Value));
    }

    // Quantity 0 and an item id that is not in the database give 400 with both problems, before any basket is built.
    [Fact]
    public async Task BadQuantityAndUnknownItem_Give400WithBothProblems()
    {
        var items = new List<BasketRequestItemDto> { new(Milk, 0), new(999, 1) };

        var result = await _controller.Create(new BasketRequestDto(items, "normal"));

        var badRequest = Assert.IsType<BadRequestObjectResult>(result);
        var problems = Assert.IsType<List<string>>(badRequest.Value);
        Assert.Equal(new List<string> { "Item 1: quantity must be at least 1.", "Item 999 does not exist." }, problems);
    }

    [Fact]
    public async Task BasketUsesNewestFreshOfferAndIgnoresUnrelatedPrices()
    {
        var now = DateTime.UtcNow;
        var unrelated = new Item { Name = "toothpaste" };
        _context.Items.Add(unrelated);
        _context.Prices.AddRange(
            new Price { StoreId = 1, ItemId = Milk, Cost = 1m, RecordedAt = now.Date.AddDays(-15) },
            new Price { StoreId = 1, ItemId = Bread, Cost = 2m, RecordedAt = now },
            new Price { StoreId = 1, ItemId = Bread, Cost = 3m, RecordedAt = now },
            new Price { StoreId = 1, Item = unrelated, Cost = 0.01m, RecordedAt = now });
        await _context.SaveChangesAsync();

        var basket = await CreateOk(MilkAndBread());

        Assert.Equal(12m, basket.GroceriesTotal);
        Assert.Equal(3m, basket.Rows.Single(row => row.ItemId == Bread).UnitCost);
    }

}

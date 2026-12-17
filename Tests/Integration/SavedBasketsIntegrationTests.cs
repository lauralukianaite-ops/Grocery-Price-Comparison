using System;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using backend.Controllers;
using backend.Data;
using backend.DTOs;
using backend.Entities;
using backend.Enums;
using backend.Repositories;
using backend.Services;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Moq;
using Xunit;

namespace backend.Tests.Integration;

public class SavedBasketsIntegrationTests
{
    private const string Auth0Id = "auth0|saved-basket-test";
    private const string Email = "saved-basket-test@example.com";
    private static readonly DateTime GeneratedAt = new(2026, 12, 7, 9, 0, 0, DateTimeKind.Utc);

    private readonly AppDbContext _context;
    private readonly SavedBasketsController _controller;
    private readonly FixedDistanceProvider _distanceProvider = new();
    private readonly Guid _basketId = Guid.NewGuid();

    public SavedBasketsIntegrationTests()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        _context = new AppDbContext(options);
        _context.Baskets.Add(new Basket
        {
            Id = _basketId,
            StoreId = 1,
            StoreName = "Maxima",
            GroceriesTotal = 24.50m,
            TravelCost = 2.00m,
            CreatedAt = GeneratedAt,
            Strictness = BasketStrictness.Normal
        });
        _context.SaveChanges();

        var index = new ItemSimilarityIndex();
        index.BuildOrUpdateIndex(_context.Items.AsNoTracking().ToList());
        _controller = CreateController(index);
    }

    private SavedBasketsController CreateController(IItemSimilarityIndex index, IItemsRepository? itemsRepository = null)
    {
        itemsRepository ??= new ItemsRepository(_context);
        var basketService = new BasketService(
            itemsRepository,
            new BasketsRepository(_context),
            new FakeDiscountService(itemsRepository),
            index,
            _distanceProvider,
            new PriceReportsRepository(_context));
        var savedBasketsRepository = new SavedBasketsRepository(_context);
        var userService = new UserService(new UsersRepository(_context));
        var savedBasketsService = new SavedBasketsService(
            savedBasketsRepository,
            basketService,
            userService);

        return new SavedBasketsController(savedBasketsService)
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext { User = CreatePrincipal() }
            }
        };
    }

    [Fact]
    public async Task Recalculate_ColdIndexSkipsProductLookupAndKeepsTheOriginalSnapshot()
    {
        _context.Items.Add(new Item { Id = 10, Name = "pienas" });
        _context.BasketRequestItems.Add(new BasketRequestItem
        {
            BasketId = _basketId,
            Position = 1,
            ItemId = 10,
            Quantity = 1,
        });
        await _context.SaveChangesAsync();
        var controller = CreateController(new ItemSimilarityIndex(), Mock.Of<IItemsRepository>(MockBehavior.Strict));
        await controller.Save(new SaveBasketRequestDto(_basketId, "Weekly shop"));
        var savedEntry = await _context.SavedBaskets.SingleAsync();

        var result = Assert.IsType<ObjectResult>(await controller.Recalculate(savedEntry.Id, new()));

        Assert.Equal(503, result.StatusCode);
        Assert.Equal("urn:pricebasket:basket-catalog-unavailable", Assert.IsType<ProblemDetails>(result.Value).Type);
        Assert.Equal(_basketId, savedEntry.BasketId);
        Assert.Single(_context.Baskets);
    }

    [Fact]
    public async Task Save_ExistingBasket_CreatesOwnedSavedEntryAndReturnsSummary()
    {
        var result = await _controller.Save(new SaveBasketRequestDto(_basketId, "  Weekly shop  "));

        var created = Assert.IsType<ObjectResult>(result);
        Assert.Equal(StatusCodes.Status201Created, created.StatusCode);
        var response = Assert.IsType<SavedBasketListItemDto>(created.Value);
        var savedEntry = await _context.SavedBaskets.SingleAsync();
        var user = await _context.AppUsers.SingleAsync();

        Assert.Equal(savedEntry.Id, response.Id);
        Assert.Equal("Weekly shop", response.Name);
        Assert.Equal(_basketId, response.BasketId);
        Assert.Equal("Maxima", response.StoreName);
        Assert.Equal(26.50m, response.GrandTotal);
        Assert.Equal(GeneratedAt, response.GeneratedAt);
        Assert.Equal(user.Id, savedEntry.AppUserId);
        Assert.Equal(Auth0Id, user.Auth0Id);
        Assert.Equal(_basketId, savedEntry.BasketId);
    }

    [Fact]
    public async Task Save_UnknownBasket_ReturnsNotFoundAndDoesNotCreateUserOrEntry()
    {
        var result = await _controller.Save(new SaveBasketRequestDto(Guid.NewGuid(), "Weekly shop"));

        Assert.IsType<NotFoundObjectResult>(result);
        Assert.Empty(_context.SavedBaskets);
        Assert.Empty(_context.AppUsers);
    }

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public async Task Save_EmptyName_ReturnsBadRequestWithoutSaving(string name)
    {
        var result = await _controller.Save(new SaveBasketRequestDto(_basketId, name));

        var badRequest = Assert.IsType<BadRequestObjectResult>(result);
        var problems = Assert.IsType<System.Collections.Generic.List<string>>(badRequest.Value);
        Assert.Equal(new[] { "A saved basket name is required." }, problems);
        Assert.Empty(_context.SavedBaskets);
        Assert.Empty(_context.AppUsers);
    }

    [Fact]
    public async Task Save_NameLongerThan100Characters_ReturnsBadRequestWithoutSaving()
    {
        var result = await _controller.Save(new SaveBasketRequestDto(_basketId, new string('a', 101)));

        var badRequest = Assert.IsType<BadRequestObjectResult>(result);
        var problems = Assert.IsType<System.Collections.Generic.List<string>>(badRequest.Value);
        Assert.Equal(new[] { "A saved basket name must be 100 characters or fewer." }, problems);
        Assert.Empty(_context.SavedBaskets);
        Assert.Empty(_context.AppUsers);
    }

    [Fact]
    public async Task GetMine_ReturnsOnlyCurrentUsersSavedBaskets()
    {
        await _controller.Save(new SaveBasketRequestDto(_basketId, "My basket"));

        var otherUser = new AppUser
        {
            Auth0Id = "auth0|another-user",
            Email = "another-user@example.com"
        };
        _context.AppUsers.Add(otherUser);
        _context.SavedBaskets.Add(new SavedBasket
        {
            AppUser = otherUser,
            BasketId = _basketId,
            Name = "Another user's basket",
            SavedAt = GeneratedAt
        });
        await _context.SaveChangesAsync();

        var result = await _controller.GetMine();

        var ok = Assert.IsType<OkObjectResult>(result);
        var savedBaskets = Assert.IsType<System.Collections.Generic.List<SavedBasketListItemDto>>(ok.Value);
        var savedBasket = Assert.Single(savedBaskets);
        Assert.Equal("My basket", savedBasket.Name);
        Assert.Equal(_basketId, savedBasket.BasketId);
        Assert.Equal("Maxima", savedBasket.StoreName);
        Assert.Equal(26.50m, savedBasket.GrandTotal);
        Assert.Equal(GeneratedAt, savedBasket.GeneratedAt);
    }

    [Fact]
    public async Task GetMine_WhenUserHasNoSavedBaskets_ReturnsEmptyList()
    {
        var result = await _controller.GetMine();

        var ok = Assert.IsType<OkObjectResult>(result);
        var savedBaskets = Assert.IsType<System.Collections.Generic.List<SavedBasketListItemDto>>(ok.Value);
        Assert.Empty(savedBaskets);
    }

    [Fact]
    public async Task GetMine_OrdersByWhenBasketWasSaved()
    {
        var olderSavedAt = GeneratedAt.AddMinutes(-1);
        var newerBasketId = Guid.NewGuid();
        var newerCreatedBasket = new Basket
        {
            Id = newerBasketId,
            StoreId = 1,
            StoreName = "Maxima",
            CreatedAt = GeneratedAt.AddDays(1),
            Strictness = BasketStrictness.Normal
        };
        _context.Baskets.Add(newerCreatedBasket);
        await _context.SaveChangesAsync();

        await _controller.Save(new SaveBasketRequestDto(newerBasketId, "Saved first"));
        await _controller.Save(new SaveBasketRequestDto(_basketId, "Saved second"));

        var savedEntries = await _context.SavedBaskets
            .OrderBy(s => s.Name)
            .ToListAsync();
        savedEntries.Single(s => s.Name == "Saved first").SavedAt = olderSavedAt;
        savedEntries.Single(s => s.Name == "Saved second").SavedAt = olderSavedAt.AddMinutes(1);
        await _context.SaveChangesAsync();

        var result = await _controller.GetMine();

        var ok = Assert.IsType<OkObjectResult>(result);
        var savedBaskets = Assert.IsType<System.Collections.Generic.List<SavedBasketListItemDto>>(ok.Value);
        Assert.Equal(
            new[] { "Saved second", "Saved first" },
            savedBaskets.Select(s => s.Name));
    }

    [Fact]
    public async Task GetById_OwnedEntry_ReturnsItsBasketSnapshot()
    {
        await _controller.Save(new SaveBasketRequestDto(_basketId, "My basket"));
        var savedEntry = await _context.SavedBaskets.SingleAsync();

        var result = await _controller.GetById(savedEntry.Id);

        var ok = Assert.IsType<OkObjectResult>(result);
        var basket = Assert.IsType<BasketResponseDto>(ok.Value);
        Assert.Equal(_basketId, basket.Id);
        Assert.Equal("Maxima", basket.StoreName);
        Assert.Equal(24.50m, basket.GroceriesTotal);
        Assert.Equal(2.00m, basket.TravelCost);
        Assert.Equal(26.50m, basket.GrandTotal);
        Assert.Equal(GeneratedAt, basket.CreatedAt);
    }

    [Fact]
    public async Task GetById_EntryOwnedByAnotherUser_ReturnsNotFound()
    {
        var otherUser = new AppUser
        {
            Auth0Id = "auth0|another-user",
            Email = "another-user@example.com"
        };
        var otherSavedEntry = new SavedBasket
        {
            AppUser = otherUser,
            BasketId = _basketId,
            Name = "Another user's basket",
            SavedAt = GeneratedAt
        };
        _context.SavedBaskets.Add(otherSavedEntry);
        await _context.SaveChangesAsync();

        var result = await _controller.GetById(otherSavedEntry.Id);

        Assert.IsType<NotFoundResult>(result);
    }

    [Fact]
    public async Task Delete_OwnedEntry_RemovesSavedEntryAndKeepsBasketSnapshot()
    {
        await _controller.Save(new SaveBasketRequestDto(_basketId, "My basket"));
        var savedEntry = await _context.SavedBaskets.SingleAsync();

        var result = await _controller.Delete(savedEntry.Id);

        Assert.IsType<NoContentResult>(result);
        Assert.Empty(_context.SavedBaskets);
        Assert.True(await _context.Baskets.AnyAsync(b => b.Id == _basketId));
    }

    [Fact]
    public async Task Delete_EntryOwnedByAnotherUser_ReturnsNotFoundAndKeepsEntry()
    {
        var otherUser = new AppUser
        {
            Auth0Id = "auth0|another-user",
            Email = "another-user@example.com"
        };
        var otherSavedEntry = new SavedBasket
        {
            AppUser = otherUser,
            BasketId = _basketId,
            Name = "Another user's basket",
            SavedAt = GeneratedAt
        };
        _context.SavedBaskets.Add(otherSavedEntry);
        await _context.SaveChangesAsync();

        var result = await _controller.Delete(otherSavedEntry.Id);

        Assert.IsType<NotFoundResult>(result);
        Assert.True(await _context.SavedBaskets.AnyAsync(s => s.Id == otherSavedEntry.Id));
    }

    [Fact]
    public async Task Recalculate_OwnedEntry_CreatesNewSnapshotWithoutLocationAndUpdatesSavedEntry()
    {
        _context.Items.Add(new Item { Id = 10, Name = "pienas" });
        _context.Stores.Add(new Store { Id = 1, Name = "Maxima" });
        _context.Prices.Add(new Price
        {
            ItemId = 10,
            StoreId = 1,
            Cost = 2.25m,
            RecordedAt = DateTime.UtcNow
        });
        _context.BasketRequestItems.Add(new BasketRequestItem
        {
            BasketId = _basketId,
            Position = 1,
            ItemId = 10,
            Quantity = 2
        });
        await _context.SaveChangesAsync();

        await _controller.Save(new SaveBasketRequestDto(_basketId, "My basket"));
        var savedEntry = await _context.SavedBaskets.SingleAsync();

        var result = await _controller.Recalculate(
            savedEntry.Id,
            new RecalculateBasketRequestDto());

        var ok = Assert.IsType<OkObjectResult>(result);
        var recalculated = Assert.IsType<BasketResponseDto>(ok.Value);
        var updatedEntry = await _context.SavedBaskets.SingleAsync();
        Assert.NotEqual(_basketId, recalculated.Id);
        Assert.Equal(recalculated.Id, updatedEntry.BasketId);
        Assert.Equal(0m, recalculated.TravelCost);
        Assert.Null(recalculated.DistanceKm);
        Assert.Null(recalculated.LocationAddress);
        Assert.Equal(4.50m, recalculated.GrandTotal);
        Assert.True(await _context.Baskets.AnyAsync(b => b.Id == _basketId));
        Assert.True(await _context.Baskets.AnyAsync(b => b.Id == recalculated.Id));
    }

    [Fact]
    public async Task Recalculate_WithLocationAndTravelSettings_IncludesTravelCost()
    {
        _context.Items.Add(new Item { Id = 10, Name = "pienas" });
        _context.Stores.Add(new Store { Id = 1, Name = "Maxima" });
        _context.Prices.Add(new Price
        {
            ItemId = 10,
            StoreId = 1,
            Cost = 2.25m,
            RecordedAt = DateTime.UtcNow
        });
        _context.StoreLocations.Add(new StoreLocation
        {
            StoreId = 1,
            Address = "Maxima street",
            Latitude = 54.6972,
            Longitude = 25.2797
        });
        _context.BasketRequestItems.Add(new BasketRequestItem
        {
            BasketId = _basketId,
            Position = 1,
            ItemId = 10,
            Quantity = 2
        });
        await _context.SaveChangesAsync();
        _distanceProvider.RoadKm.Add(("Maxima street", 3));

        await _controller.Save(new SaveBasketRequestDto(_basketId, "My basket"));
        var savedEntry = await _context.SavedBaskets.SingleAsync();

        var result = await _controller.Recalculate(
            savedEntry.Id,
            new RecalculateBasketRequestDto(54.6872, 25.2797, 0.5m, 100));

        var ok = Assert.IsType<OkObjectResult>(result);
        var recalculated = Assert.IsType<BasketResponseDto>(ok.Value);
        Assert.Equal(1, _distanceProvider.Calls);
        Assert.Equal(3.0, recalculated.DistanceKm);
        Assert.Equal("Maxima street", recalculated.LocationAddress);
        Assert.Equal(3.00m, recalculated.TravelCost);
        Assert.Equal(7.50m, recalculated.GrandTotal);
    }

    // Maxima has milk 2.25 and bread 2.00, Iki only milk for 1.00: with max stores 2 the saved basket becomes Iki + Maxima for 3.00.
    [Fact]
    public async Task Recalculate_WithMaxStores_PutsTheCombinationFirst()
    {
        _context.Items.AddRange(new Item { Id = 10, Name = "pienas" }, new Item { Id = 11, Name = "duona" });
        _context.Stores.AddRange(new Store { Id = 1, Name = "Maxima" }, new Store { Id = 2, Name = "Iki" });
        _context.Prices.AddRange(
            new Price { ItemId = 10, StoreId = 1, Cost = 2.25m, RecordedAt = DateTime.UtcNow },
            new Price { ItemId = 11, StoreId = 1, Cost = 2.00m, RecordedAt = DateTime.UtcNow },
            new Price { ItemId = 10, StoreId = 2, Cost = 1.00m, RecordedAt = DateTime.UtcNow });
        _context.BasketRequestItems.AddRange(
            new BasketRequestItem { BasketId = _basketId, Position = 1, ItemId = 10, Quantity = 1 },
            new BasketRequestItem { BasketId = _basketId, Position = 2, ItemId = 11, Quantity = 1 });
        await _context.SaveChangesAsync();

        await _controller.Save(new SaveBasketRequestDto(_basketId, "My basket"));
        var savedEntry = await _context.SavedBaskets.SingleAsync();

        var result = await _controller.Recalculate(
            savedEntry.Id,
            new RecalculateBasketRequestDto(MaxStores: 2));

        var ok = Assert.IsType<OkObjectResult>(result);
        var recalculated = Assert.IsType<BasketResponseDto>(ok.Value);
        Assert.Equal("Iki + Maxima", recalculated.StoreName);
        Assert.Equal(3.00m, recalculated.GrandTotal);
        Assert.Equal(new[] { "Iki", "Maxima" }, recalculated.Stops.Select(s => s.StoreName));
        Assert.Equal(new[] { "Maxima" }, recalculated.Alternatives.Select(a => a.StoreName));
    }

    [Fact]
    public async Task Recalculate_EntryOwnedByAnotherUser_ReturnsNotFoundWithoutCreatingSnapshot()
    {
        var otherUser = new AppUser
        {
            Auth0Id = "auth0|another-user",
            Email = "another-user@example.com"
        };
        var otherSavedEntry = new SavedBasket
        {
            AppUser = otherUser,
            BasketId = _basketId,
            Name = "Another user's basket",
            SavedAt = GeneratedAt
        };
        _context.SavedBaskets.Add(otherSavedEntry);
        await _context.SaveChangesAsync();

        var result = await _controller.Recalculate(
            otherSavedEntry.Id,
            new RecalculateBasketRequestDto());

        Assert.IsType<NotFoundResult>(result);
        Assert.Single(_context.Baskets);
        Assert.Equal(_basketId, otherSavedEntry.BasketId);
    }

    [Fact]
    public async Task Recalculate_WhenNoStoreHasItems_KeepsOriginalSnapshotReference()
    {
        _context.Items.Add(new Item { Id = 10, Name = "pienas" });
        _context.BasketRequestItems.Add(new BasketRequestItem
        {
            BasketId = _basketId,
            Position = 1,
            ItemId = 10,
            Quantity = 2
        });
        await _context.SaveChangesAsync();

        await _controller.Save(new SaveBasketRequestDto(_basketId, "My basket"));
        var savedEntry = await _context.SavedBaskets.SingleAsync();

        var result = await _controller.Recalculate(
            savedEntry.Id,
            new RecalculateBasketRequestDto());

        Assert.IsType<UnprocessableEntityObjectResult>(result);
        Assert.Equal(_basketId, savedEntry.BasketId);
        Assert.Single(_context.Baskets);
    }

    [Fact]
    public async Task Recalculate_WhenRequestedItemWasRemoved_ReturnsValidationProblems()
    {
        _context.Items.Add(new Item { Id = 10, Name = "pienas" });
        _context.BasketRequestItems.Add(new BasketRequestItem
        {
            BasketId = _basketId,
            Position = 1,
            ItemId = 10,
            Quantity = 2
        });
        await _context.SaveChangesAsync();

        await _controller.Save(new SaveBasketRequestDto(_basketId, "My basket"));
        var savedEntry = await _context.SavedBaskets.SingleAsync();
        _context.Items.Remove(await _context.Items.SingleAsync(item => item.Id == 10));
        await _context.SaveChangesAsync();

        var result = await _controller.Recalculate(
            savedEntry.Id,
            new RecalculateBasketRequestDto());

        var badRequest = Assert.IsType<BadRequestObjectResult>(result);
        var problems = Assert.IsType<System.Collections.Generic.List<string>>(badRequest.Value);
        Assert.Equal(new[] { "Item 10 does not exist." }, problems);
        Assert.Equal(_basketId, savedEntry.BasketId);
        Assert.Single(_context.Baskets);
    }

    private static ClaimsPrincipal CreatePrincipal()
    {
        var claims = new[]
        {
            new Claim("sub", Auth0Id),
            new Claim("https://grocery-price-comparison-api/email", Email)
        };
        return new ClaimsPrincipal(new ClaimsIdentity(claims, "Test"));
    }
}

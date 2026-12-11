using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using backend.Controllers;
using backend.Data;
using backend.DTOs;
using backend.Entities;
using backend.Repositories;
using backend.Services;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace backend.Tests.Integration;

public class WatchlistIntegrationTests
{
    private const int Maxima = 1;
    private const int Iki = 2;
    private const int Milk = 10;
    private const int Bread = 11;

    private readonly DbContextOptions<AppDbContext> _options;
    private readonly AppDbContext _context;
    private readonly WatchlistController _controller;

    public WatchlistIntegrationTests()
    {
        _options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        _context = new AppDbContext(_options);

        _context.Stores.Add(new Store { Id = Maxima, Name = "Maxima" });
        _context.Stores.Add(new Store { Id = Iki, Name = "Iki" });
        _context.Items.Add(new Item { Id = Milk, Name = "Pienas 2.5% 1 l" });
        _context.Items.Add(new Item { Id = Bread, Name = "Duona" });
        _context.Prices.Add(new Price { ItemId = Milk, StoreId = Maxima, Cost = 1.29m });
        _context.Prices.Add(new Price { ItemId = Bread, StoreId = Iki, Cost = 0.99m });
        // Postgres fills CatalogCurrentPrices from Prices by itself; the in-memory database does not.
        _context.CatalogCurrentPrices.Add(new CatalogCurrentPrice { ItemId = Milk, StoreId = Maxima, PriceId = 1, Cost = 1.29m, RecordedAt = DateTime.UtcNow });
        _context.CatalogCurrentPrices.Add(new CatalogCurrentPrice { ItemId = Bread, StoreId = Iki, PriceId = 2, Cost = 0.99m, RecordedAt = DateTime.UtcNow });
        _context.SaveChanges();

        var userService = new UserService(new UsersRepository(_context));
        var watchlistService = new WatchlistService(new WatchlistRepository(_context));
        var alertService = new AlertService(new WatchlistRepository(_context), null, null);
        _controller = new WatchlistController(userService, watchlistService, alertService);
        SignInAs("auth0|watchlist-test");
    }

    // Milk is sold at Maxima, so watching it there at 1.00 saves one watch for the signed-in user.
    [Fact]
    public async Task AddWatchlistItem_ItemSoldAtStore_SavesWatchForCurrentUser()
    {
        var result = await _controller.AddWatchlistItem(new AddWatchlistItemDto(Milk, Maxima, 1.00m));

        var created = Assert.IsType<ObjectResult>(result);
        Assert.Equal(StatusCodes.Status201Created, created.StatusCode);
        var response = Assert.IsType<WatchlistItemDto>(created.Value);
        Assert.Equal("Pienas 2.5% 1 l", response.ItemName);
        Assert.Equal("Maxima", response.StoreName);
        Assert.Equal(1.00m, response.TargetPrice);
        Assert.Equal(1.29m, response.CurrentPrice);

        var watch = await _context.WatchlistItems.SingleAsync();
        var user = await _context.AppUsers.SingleAsync();
        Assert.Equal(user.Id, watch.AppUserId);
        Assert.Null(watch.LastAlertedPrice);
    }

    // Milk has no price at Iki, so it cannot be watched there.
    [Fact]
    public async Task AddWatchlistItem_ItemNotSoldAtThatStore_ReturnsBadRequestWithoutSaving()
    {
        var result = await _controller.AddWatchlistItem(new AddWatchlistItemDto(Milk, Iki, 1.00m));

        var badRequest = Assert.IsType<BadRequestObjectResult>(result);
        var problems = Assert.IsType<List<string>>(badRequest.Value);
        Assert.Equal(new[] { "This item is not sold at that store." }, problems);
        Assert.Empty(_context.WatchlistItems);
    }

    // A target price of 0 can never be reached, so it is rejected.
    [Fact]
    public async Task AddWatchlistItem_TargetPriceZero_ReturnsBadRequestWithoutSaving()
    {
        var result = await _controller.AddWatchlistItem(new AddWatchlistItemDto(Milk, Maxima, 0m));

        var badRequest = Assert.IsType<BadRequestObjectResult>(result);
        var problems = Assert.IsType<List<string>>(badRequest.Value);
        Assert.Equal(new[] { "The target price must be more than 0." }, problems);
        Assert.Empty(_context.WatchlistItems);
    }

    // Watching milk at Maxima without a target price is allowed: the user only follows the price.
    [Fact]
    public async Task AddWatchlistItem_NoTargetPrice_SavesWatchWithoutTarget()
    {
        var result = await _controller.AddWatchlistItem(new AddWatchlistItemDto(Milk, Maxima, null));

        var created = Assert.IsType<ObjectResult>(result);
        Assert.Equal(StatusCodes.Status201Created, created.StatusCode);
        var watch = await _context.WatchlistItems.SingleAsync();
        Assert.Null(watch.TargetPrice);
    }

    // Watching milk at Maxima a second time is rejected and the first watch stays alone.
    [Fact]
    public async Task AddWatchlistItem_SameItemAndStoreTwice_ReturnsBadRequestTheSecondTime()
    {
        await _controller.AddWatchlistItem(new AddWatchlistItemDto(Milk, Maxima, 1.00m));

        var result = await _controller.AddWatchlistItem(new AddWatchlistItemDto(Milk, Maxima, 0.90m));

        var badRequest = Assert.IsType<BadRequestObjectResult>(result);
        var problems = Assert.IsType<List<string>>(badRequest.Value);
        Assert.Equal(new[] { "This item is already on your watchlist for that store." }, problems);
        Assert.Single(_context.WatchlistItems);
    }

    // Another user watches bread at Iki; my list shows only my milk watch.
    [Fact]
    public async Task GetWatchlist_ReturnsOnlyCurrentUsersWatches()
    {
        await _controller.AddWatchlistItem(new AddWatchlistItemDto(Milk, Maxima, 1.00m));
        var otherUser = AddOtherUser();
        _context.WatchlistItems.Add(new WatchlistItem { AppUserId = otherUser.Id, ItemId = Bread, StoreId = Iki, TargetPrice = 0.80m });
        await _context.SaveChangesAsync();

        var result = await _controller.GetWatchlist();

        var ok = Assert.IsType<OkObjectResult>(result);
        var watches = Assert.IsType<List<WatchlistItemDto>>(ok.Value);
        var watch = Assert.Single(watches);
        Assert.Equal(Milk, watch.ItemId);
    }

    // Milk is 1.29 at Maxima and 1.35 at Iki today; the watch is for Maxima, so the list shows 1.29.
    [Fact]
    public async Task GetWatchlist_FreshCurrentPrice_ShowsTheWatchedStoresPrice()
    {
        _context.CatalogCurrentPrices.Add(new CatalogCurrentPrice { ItemId = Milk, StoreId = Iki, PriceId = 3, Cost = 1.35m, RecordedAt = DateTime.UtcNow });
        await _context.SaveChangesAsync();
        await _controller.AddWatchlistItem(new AddWatchlistItemDto(Milk, Maxima, 1.00m));

        var result = await _controller.GetWatchlist();

        var watches = Assert.IsType<List<WatchlistItemDto>>(Assert.IsType<OkObjectResult>(result).Value);
        Assert.Equal(1.29m, Assert.Single(watches).CurrentPrice);
    }

    // Milk's newest Maxima price is 15 days old, older than the basket's 14 days, so the list shows none.
    [Fact]
    public async Task GetWatchlist_CurrentPriceOlderThanFreshnessDays_ShowsNoPrice()
    {
        var milkAtMaxima = await _context.CatalogCurrentPrices.SingleAsync(p => p.ItemId == Milk);
        milkAtMaxima.RecordedAt = DateTime.UtcNow.AddDays(-15);
        await _context.SaveChangesAsync();
        await _controller.AddWatchlistItem(new AddWatchlistItemDto(Milk, Maxima, 1.00m));

        var result = await _controller.GetWatchlist();

        var watches = Assert.IsType<List<WatchlistItemDto>>(Assert.IsType<OkObjectResult>(result).Value);
        Assert.Null(Assert.Single(watches).CurrentPrice);
    }

    // My milk watch already alerted at today's 1.29 under target 2.00; the new target 1.50 is saved and that alert is forgotten.
    [Fact]
    public async Task UpdateWatchlistItem_NewTarget_SavesItAndClearsLastAlert()
    {
        var watch = await AddMyAlertedMilkWatch();

        var result = await _controller.UpdateWatchlistItem(watch.Id, new UpdateWatchlistItemDto(1.50m));

        var response = Assert.IsType<WatchlistItemDto>(Assert.IsType<OkObjectResult>(result).Value);
        Assert.Equal(1.50m, response.TargetPrice);
        Assert.Equal(1.29m, response.CurrentPrice);
        var saved = await SavedData().WatchlistItems.SingleAsync();
        Assert.Equal(1.50m, saved.TargetPrice);
        Assert.Null(saved.LastAlertedPrice);
    }

    // Saving the same target 2.00 again keeps the alert at today's 1.29, so the next check does not send it again.
    [Fact]
    public async Task UpdateWatchlistItem_SameTarget_KeepsLastAlert()
    {
        var watch = await AddMyAlertedMilkWatch();

        await _controller.UpdateWatchlistItem(watch.Id, new UpdateWatchlistItemDto(2.00m));

        var saved = await SavedData().WatchlistItems.SingleAsync();
        Assert.Equal(1.29m, saved.LastAlertedPrice);
    }

    // My milk watch alerted at 1.29 under target 2.00; after I change the target to 1.50 that alert still shows 2.00.
    [Fact]
    public async Task UpdateWatchlistItem_AfterAnAlert_AlertKeepsItsTarget()
    {
        var watch = await AddMyAlertedMilkWatch();
        _context.Alerts.Add(new Alert { WatchlistItemId = watch.Id, Price = 1.29m, TargetPrice = 2.00m });
        await _context.SaveChangesAsync();

        await _controller.UpdateWatchlistItem(watch.Id, new UpdateWatchlistItemDto(1.50m));

        var alerts = Assert.IsType<List<AlertDto>>(Assert.IsType<OkObjectResult>(await _controller.GetAlerts()).Value);
        Assert.Equal(2.00m, Assert.Single(alerts).TargetPrice);
    }

    // Removing the target keeps the watch: from now on I only follow milk's price.
    [Fact]
    public async Task UpdateWatchlistItem_EmptyTarget_KeepsWatchWithoutTarget()
    {
        var watch = await AddMyAlertedMilkWatch();

        var result = await _controller.UpdateWatchlistItem(watch.Id, new UpdateWatchlistItemDto(null));

        Assert.IsType<OkObjectResult>(result);
        var saved = await SavedData().WatchlistItems.SingleAsync();
        Assert.Null(saved.TargetPrice);
        Assert.Null(saved.LastAlertedPrice);
    }

    // A target of 0 can never be reached, so it is rejected and 2.00 stays.
    [Fact]
    public async Task UpdateWatchlistItem_TargetPriceZero_ReturnsBadRequestWithoutSaving()
    {
        var watch = await AddMyAlertedMilkWatch();

        var result = await _controller.UpdateWatchlistItem(watch.Id, new UpdateWatchlistItemDto(0m));

        var problems = Assert.IsType<List<string>>(Assert.IsType<BadRequestObjectResult>(result).Value);
        Assert.Equal(new[] { "The target price must be more than 0." }, problems);
        var saved = await SavedData().WatchlistItems.SingleAsync();
        Assert.Equal(2.00m, saved.TargetPrice);
    }

    // The database keeps 2 decimals, so a target of 1.999 is rejected and 2.00 stays.
    [Fact]
    public async Task UpdateWatchlistItem_TargetWithThreeDecimals_ReturnsBadRequestWithoutSaving()
    {
        var watch = await AddMyAlertedMilkWatch();

        var result = await _controller.UpdateWatchlistItem(watch.Id, new UpdateWatchlistItemDto(1.999m));

        var problems = Assert.IsType<List<string>>(Assert.IsType<BadRequestObjectResult>(result).Value);
        Assert.Equal(new[] { "The target price can have at most 2 decimal places." }, problems);
        var saved = await SavedData().WatchlistItems.SingleAsync();
        Assert.Equal(2.00m, saved.TargetPrice);
    }

    // Another user's bread watch cannot be changed by me, so its target stays 0.80.
    [Fact]
    public async Task UpdateWatchlistItem_OtherUsersWatch_ReturnsNotFoundAndKeepsTarget()
    {
        var otherUser = AddOtherUser();
        var othersWatch = new WatchlistItem { AppUserId = otherUser.Id, ItemId = Bread, StoreId = Iki, TargetPrice = 0.80m };
        _context.WatchlistItems.Add(othersWatch);
        await _context.SaveChangesAsync();

        var result = await _controller.UpdateWatchlistItem(othersWatch.Id, new UpdateWatchlistItemDto(0.50m));

        Assert.IsType<NotFoundResult>(result);
        var saved = await SavedData().WatchlistItems.SingleAsync();
        Assert.Equal(0.80m, saved.TargetPrice);
    }

    // Deleting my own milk watch removes it.
    [Fact]
    public async Task DeleteWatchlistItem_OwnWatch_ReturnsNoContentAndRemovesIt()
    {
        await _controller.AddWatchlistItem(new AddWatchlistItemDto(Milk, Maxima, 1.00m));
        var watch = await _context.WatchlistItems.SingleAsync();

        var result = await _controller.DeleteWatchlistItem(watch.Id);

        Assert.IsType<NoContentResult>(result);
        Assert.Empty(_context.WatchlistItems);
    }

    // Another user's bread watch cannot be deleted by me, so it stays.
    [Fact]
    public async Task DeleteWatchlistItem_OtherUsersWatch_ReturnsNotFoundAndKeepsIt()
    {
        var otherUser = AddOtherUser();
        var othersWatch = new WatchlistItem { AppUserId = otherUser.Id, ItemId = Bread, StoreId = Iki, TargetPrice = 0.80m };
        _context.WatchlistItems.Add(othersWatch);
        await _context.SaveChangesAsync();

        var result = await _controller.DeleteWatchlistItem(othersWatch.Id);

        Assert.IsType<NotFoundResult>(result);
        Assert.Single(_context.WatchlistItems);
    }

    // My milk watch alerted at 1.80 two days ago and at 1.50 today; the list shows today's first.
    [Fact]
    public async Task GetAlerts_ReturnsMyAlertsNewestFirst()
    {
        await _controller.AddWatchlistItem(new AddWatchlistItemDto(Milk, Maxima, 2.00m));
        var watch = await _context.WatchlistItems.SingleAsync();
        _context.Alerts.Add(new Alert { WatchlistItemId = watch.Id, Price = 1.80m, TargetPrice = 2.00m, CreatedAt = DateTime.UtcNow.AddDays(-2), IsRead = true });
        _context.Alerts.Add(new Alert { WatchlistItemId = watch.Id, Price = 1.50m, TargetPrice = 2.00m, CreatedAt = DateTime.UtcNow });
        await _context.SaveChangesAsync();

        var result = await _controller.GetAlerts();

        var alerts = Assert.IsType<List<AlertDto>>(Assert.IsType<OkObjectResult>(result).Value);
        Assert.Equal(new[] { 1.50m, 1.80m }, alerts.Select(a => a.Price));
        Assert.Equal("Pienas 2.5% 1 l", alerts[0].ItemName);
        Assert.Equal("Maxima", alerts[0].StoreName);
        Assert.Equal(2.00m, alerts[0].TargetPrice);
        Assert.False(alerts[0].IsRead);
        Assert.True(alerts[1].IsRead);
    }

    // Another user's bread watch has an alert; my list stays empty.
    [Fact]
    public async Task GetAlerts_DoesNotShowOtherUsersAlerts()
    {
        var otherUser = AddOtherUser();
        var othersWatch = new WatchlistItem { AppUserId = otherUser.Id, ItemId = Bread, StoreId = Iki, TargetPrice = 0.80m };
        _context.WatchlistItems.Add(othersWatch);
        await _context.SaveChangesAsync();
        _context.Alerts.Add(new Alert { WatchlistItemId = othersWatch.Id, Price = 0.75m });
        await _context.SaveChangesAsync();

        var result = await _controller.GetAlerts();

        var alerts = Assert.IsType<List<AlertDto>>(Assert.IsType<OkObjectResult>(result).Value);
        Assert.Empty(alerts);
    }

    // Marking my unread milk alert as read saves it as read.
    [Fact]
    public async Task MarkAlertRead_OwnAlert_MarksItRead()
    {
        await _controller.AddWatchlistItem(new AddWatchlistItemDto(Milk, Maxima, 2.00m));
        var watch = await _context.WatchlistItems.SingleAsync();
        var alert = new Alert { WatchlistItemId = watch.Id, Price = 1.80m };
        _context.Alerts.Add(alert);
        await _context.SaveChangesAsync();

        var result = await _controller.MarkAlertRead(alert.Id);

        Assert.IsType<NoContentResult>(result);
        Assert.True((await SavedData().Alerts.SingleAsync()).IsRead);
    }

    // Another user's bread alert cannot be marked by me, so it stays unread.
    [Fact]
    public async Task MarkAlertRead_OtherUsersAlert_ReturnsNotFoundAndKeepsItUnread()
    {
        var otherUser = AddOtherUser();
        var othersWatch = new WatchlistItem { AppUserId = otherUser.Id, ItemId = Bread, StoreId = Iki, TargetPrice = 0.80m };
        _context.WatchlistItems.Add(othersWatch);
        await _context.SaveChangesAsync();
        var othersAlert = new Alert { WatchlistItemId = othersWatch.Id, Price = 0.75m };
        _context.Alerts.Add(othersAlert);
        await _context.SaveChangesAsync();

        var result = await _controller.MarkAlertRead(othersAlert.Id);

        Assert.IsType<NotFoundResult>(result);
        Assert.False((await _context.Alerts.SingleAsync()).IsRead);
    }

    // I have two unread milk alerts and another user has one bread alert; only mine become read.
    [Fact]
    public async Task MarkAllAlertsRead_MarksOnlyMyAlertsRead()
    {
        await _controller.AddWatchlistItem(new AddWatchlistItemDto(Milk, Maxima, 2.00m));
        var myWatch = await _context.WatchlistItems.SingleAsync();
        var otherUser = AddOtherUser();
        var othersWatch = new WatchlistItem { AppUserId = otherUser.Id, ItemId = Bread, StoreId = Iki, TargetPrice = 0.80m };
        _context.WatchlistItems.Add(othersWatch);
        await _context.SaveChangesAsync();
        _context.Alerts.Add(new Alert { WatchlistItemId = myWatch.Id, Price = 1.80m });
        _context.Alerts.Add(new Alert { WatchlistItemId = myWatch.Id, Price = 1.50m });
        _context.Alerts.Add(new Alert { WatchlistItemId = othersWatch.Id, Price = 0.75m });
        await _context.SaveChangesAsync();

        var result = await _controller.MarkAllAlertsRead();

        Assert.IsType<NoContentResult>(result);
        var saved = SavedData();
        Assert.All(saved.Alerts.Where(a => a.WatchlistItemId == myWatch.Id), a => Assert.True(a.IsRead));
        Assert.False(saved.Alerts.Single(a => a.WatchlistItemId == othersWatch.Id).IsRead);
    }

    // After turning email off and leaving in-app on, the settings show exactly that.
    [Fact]
    public async Task GetAlertSettings_AfterTurningEmailOff_ShowsEmailOffInAppOn()
    {
        await _controller.SaveAlertSettings(new AlertSettingsDto(EmailAlertsEnabled: false, InAppAlertsEnabled: true));

        var result = await _controller.GetAlertSettings();

        var settings = Assert.IsType<AlertSettingsDto>(Assert.IsType<OkObjectResult>(result).Value);
        Assert.False(settings.EmailAlertsEnabled);
        Assert.True(settings.InAppAlertsEnabled);
    }

    // Turning email alerts off saves it and leaves in-app alerts on.
    [Fact]
    public async Task SaveAlertSettings_EmailOff_SavesIt()
    {
        var result = await _controller.SaveAlertSettings(new AlertSettingsDto(EmailAlertsEnabled: false, InAppAlertsEnabled: true));

        Assert.IsType<NoContentResult>(result);
        var user = await SavedData().AppUsers.SingleAsync();
        Assert.False(user.EmailAlertsEnabled);
        Assert.True(user.InAppAlertsEnabled);
    }

    // My milk watch at Maxima with target 2.00 that already alerted at today's price, 1.29.
    private async Task<WatchlistItem> AddMyAlertedMilkWatch()
    {
        await _controller.AddWatchlistItem(new AddWatchlistItemDto(Milk, Maxima, 2.00m));
        var watch = await _context.WatchlistItems.SingleAsync();
        watch.LastAlertedPrice = 1.29m;
        await _context.SaveChangesAsync();
        return watch;
    }

    private AppUser AddOtherUser()
    {
        var otherUser = new AppUser { Auth0Id = "auth0|another-user", Email = "another-user@example.com" };
        _context.AppUsers.Add(otherUser);
        _context.SaveChanges();
        return otherUser;
    }

    private void SignInAs(string sub)
    {
        var claims = new List<Claim>
        {
            new Claim("sub", sub),
            new Claim("https://grocery-price-comparison-api/email", "watchlist-test@example.com")
        };
        var principal = new ClaimsPrincipal(new ClaimsIdentity(claims, "Test"));
        _controller.ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = principal } };
    }

    // A second connection to the same test database, so the asserts read what was really saved.
    private AppDbContext SavedData()
    {
        return new AppDbContext(_options);
    }
}

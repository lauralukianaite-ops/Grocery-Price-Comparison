using System;
using System.Threading.Tasks;
using backend.Data;
using backend.Entities;
using backend.Repositories;
using backend.Services;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace backend.Tests.Integration;

public class AlertCheckIntegrationTests
{
    private const int Maxima = 1;
    private const int Iki = 2;
    private const int Milk = 10;

    private readonly DbContextOptions<AppDbContext> _options;
    private readonly AppDbContext _context;
    private readonly AlertService _alertService;

    public AlertCheckIntegrationTests()
    {
        _options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        _context = new AppDbContext(_options);

        _context.Stores.Add(new Store { Id = Maxima, Name = "Maxima" });
        _context.Stores.Add(new Store { Id = Iki, Name = "Iki" });
        _context.Items.Add(new Item { Id = Milk, Name = "Pienas 2.5% 1 l" });
        _context.SaveChanges();

        _alertService = new AlertService(new WatchlistRepository(_context));
    }

    // Milk at Maxima is 1.80 today and the target is 2.00, so the check saves an alert and remembers 1.80.
    [Fact]
    public async Task CheckAlerts_PriceUnderTarget_SavesAlertAndRemembersPrice()
    {
        SetMilkPrice(1.80m, DateTime.UtcNow);
        var watch = AddMilkWatch(inAppAlertsEnabled: true, lastAlertedPrice: null);

        await _alertService.CheckAlertsAsync();

        var saved = SavedData();
        var alert = await saved.Alerts.SingleAsync();
        Assert.Equal(watch.Id, alert.WatchlistItemId);
        Assert.Equal(1.80m, alert.Price);
        Assert.Equal(1.80m, (await saved.WatchlistItems.SingleAsync()).LastAlertedPrice);
    }

    // The check runs every hour; the same 1.80 on the second run must not send a second alert.
    [Fact]
    public async Task CheckAlerts_RunTwiceAtSamePrice_SavesOneAlert()
    {
        SetMilkPrice(1.80m, DateTime.UtcNow);
        AddMilkWatch(inAppAlertsEnabled: true, lastAlertedPrice: null);

        await _alertService.CheckAlertsAsync();
        await _alertService.CheckAlertsAsync();

        Assert.Single(SavedData().Alerts);
    }

    // Milk is 1.50 at Iki but 2.20 at Maxima; the watch is for Maxima, so the cheaper Iki price sends nothing.
    [Fact]
    public async Task CheckAlerts_CheaperAtOtherStore_SendsNoAlert()
    {
        SetMilkPrice(2.20m, DateTime.UtcNow);
        _context.CatalogCurrentPrices.Add(new CatalogCurrentPrice { ItemId = Milk, StoreId = Iki, PriceId = 2, Cost = 1.50m, RecordedAt = DateTime.UtcNow });
        _context.SaveChanges();
        AddMilkWatch(inAppAlertsEnabled: true, lastAlertedPrice: null);

        await _alertService.CheckAlertsAsync();

        Assert.Empty(SavedData().Alerts);
    }

    // In-app alerts are off: no alert is saved, but 1.80 is still remembered.
    [Fact]
    public async Task CheckAlerts_InAppAlertsOff_SavesNoAlertButRemembersPrice()
    {
        SetMilkPrice(1.80m, DateTime.UtcNow);
        AddMilkWatch(inAppAlertsEnabled: false, lastAlertedPrice: null);

        await _alertService.CheckAlertsAsync();

        var saved = SavedData();
        Assert.Empty(saved.Alerts);
        Assert.Equal(1.80m, (await saved.WatchlistItems.SingleAsync()).LastAlertedPrice);
    }

    // Alerted at 1.80 before, now 2.20 above the target: no alert, and the remembered price is reset.
    [Fact]
    public async Task CheckAlerts_PriceBackAboveTarget_ResetsLastAlertedPrice()
    {
        SetMilkPrice(2.20m, DateTime.UtcNow);
        AddMilkWatch(inAppAlertsEnabled: true, lastAlertedPrice: 1.80m);

        await _alertService.CheckAlertsAsync();

        var saved = SavedData();
        Assert.Empty(saved.Alerts);
        Assert.Null((await saved.WatchlistItems.SingleAsync()).LastAlertedPrice);
    }

    // Milk's newest Maxima price is 20 days old, older than the 14 days, so the check leaves the watch alone.
    [Fact]
    public async Task CheckAlerts_NoFreshPrice_ChangesNothing()
    {
        SetMilkPrice(1.80m, DateTime.UtcNow.AddDays(-20));
        AddMilkWatch(inAppAlertsEnabled: true, lastAlertedPrice: null);

        await _alertService.CheckAlertsAsync();

        var saved = SavedData();
        Assert.Empty(saved.Alerts);
        Assert.Null((await saved.WatchlistItems.SingleAsync()).LastAlertedPrice);
    }

    private void SetMilkPrice(decimal cost, DateTime recordedAt)
    {
        // Postgres fills CatalogCurrentPrices from Prices by itself; the in-memory database does not.
        _context.CatalogCurrentPrices.Add(new CatalogCurrentPrice { ItemId = Milk, StoreId = Maxima, PriceId = 1, Cost = cost, RecordedAt = recordedAt });
        _context.SaveChanges();
    }

    private WatchlistItem AddMilkWatch(bool inAppAlertsEnabled, decimal? lastAlertedPrice)
    {
        var user = new AppUser { Auth0Id = "auth0|alert-test", Email = "alert-test@example.com", InAppAlertsEnabled = inAppAlertsEnabled };
        var watch = new WatchlistItem { AppUser = user, ItemId = Milk, StoreId = Maxima, TargetPrice = 2.00m, LastAlertedPrice = lastAlertedPrice };
        _context.WatchlistItems.Add(watch);
        _context.SaveChanges();
        return watch;
    }

    // A second connection to the same test database, so the asserts read what was really saved.
    private AppDbContext SavedData()
    {
        return new AppDbContext(_options);
    }
}

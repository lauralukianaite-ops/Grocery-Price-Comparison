using System;
using System.Threading.Tasks;
using backend.Data;
using backend.Entities;
using backend.Repositories;
using backend.Services;
using backend.Services.Interfaces;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using Xunit;

namespace backend.Tests.Integration;

public class AlertCheckIntegrationTests
{
    private const int Maxima = 1;
    private const int Iki = 2;
    private const int Milk = 10;

    private readonly DbContextOptions<AppDbContext> _options;
    private readonly AppDbContext _context;
    private readonly Mock<IEmailSender> _emailSender = new();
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

        _alertService = new AlertService(new WatchlistRepository(_context), _emailSender.Object, NullLogger<AlertService>.Instance);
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
        Assert.Equal(2.00m, alert.TargetPrice);
        Assert.Equal(1.80m, (await saved.WatchlistItems.SingleAsync()).LastAlertedPrice);
    }

    // The check runs every 6 hours; the same 1.80 on the second run must not alert or email again.
    [Fact]
    public async Task CheckAlerts_RunTwiceAtSamePrice_AlertsAndEmailsOnce()
    {
        SetMilkPrice(1.80m, DateTime.UtcNow);
        AddMilkWatch(inAppAlertsEnabled: true, lastAlertedPrice: null);

        await _alertService.CheckAlertsAsync();
        await _alertService.CheckAlertsAsync();

        Assert.Single(SavedData().Alerts);
        _emailSender.Verify(s => s.SendAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>()), Times.Once);
    }

    // Milk at Maxima drops to 1.80 under the 2.00 target, so the user gets one email naming the item and store.
    [Fact]
    public async Task CheckAlerts_PriceUnderTarget_EmailsTheUser()
    {
        SetMilkPrice(1.80m, DateTime.UtcNow);
        AddMilkWatch(inAppAlertsEnabled: true, lastAlertedPrice: null);

        await _alertService.CheckAlertsAsync();

        _emailSender.Verify(s => s.SendAsync(
            "alert-test@example.com",
            "Price drop on your watchlist",
            It.Is<string>(body => body.Contains("Pienas 2.5% 1 l at Maxima: 1,80"))), Times.Once);
    }

    // Milk drops under the target at both Maxima and Iki in the same check, so the user gets one email listing both.
    [Fact]
    public async Task CheckAlerts_TwoAlertsForOneUser_SendsOneEmail()
    {
        SetMilkPrice(1.80m, DateTime.UtcNow);
        _context.CatalogCurrentPrices.Add(new CatalogCurrentPrice { ItemId = Milk, StoreId = Iki, PriceId = 2, Cost = 1.50m, RecordedAt = DateTime.UtcNow });
        var maximaWatch = AddMilkWatch(inAppAlertsEnabled: true, lastAlertedPrice: null);
        _context.WatchlistItems.Add(new WatchlistItem { AppUserId = maximaWatch.AppUserId, ItemId = Milk, StoreId = Iki, TargetPrice = 2.00m });
        _context.SaveChanges();

        await _alertService.CheckAlertsAsync();

        _emailSender.Verify(s => s.SendAsync(
            "alert-test@example.com",
            "Price drop on your watchlist",
            It.Is<string>(body => body.Contains("at Maxima") && body.Contains("at Iki"))), Times.Once);
    }

    // Email alerts are off: the in-app alert is saved, but no email goes out.
    [Fact]
    public async Task CheckAlerts_EmailAlertsOff_SendsNoEmail()
    {
        SetMilkPrice(1.80m, DateTime.UtcNow);
        AddMilkWatch(inAppAlertsEnabled: true, lastAlertedPrice: null, emailAlertsEnabled: false);

        await _alertService.CheckAlertsAsync();

        Assert.Single(SavedData().Alerts);
        _emailSender.Verify(s => s.SendAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>()), Times.Never);
    }

    // Gmail fails: the check carries on, and the alert was saved first, so it still counts and 1.80 is remembered.
    [Fact]
    public async Task CheckAlerts_EmailFails_AlertStillCounts()
    {
        _emailSender
            .Setup(s => s.SendAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>()))
            .ThrowsAsync(new InvalidOperationException("Gmail is down"));
        SetMilkPrice(1.80m, DateTime.UtcNow);
        AddMilkWatch(inAppAlertsEnabled: true, lastAlertedPrice: null);

        await _alertService.CheckAlertsAsync();

        var saved = SavedData();
        Assert.Single(saved.Alerts);
        Assert.Equal(1.80m, (await saved.WatchlistItems.SingleAsync()).LastAlertedPrice);
    }

    // Two users get an alert; the first email fails, and the check still sends the second one.
    [Fact]
    public async Task CheckAlerts_OneEmailFails_OtherUsersStillGetTheirs()
    {
        _emailSender
            .SetupSequence(s => s.SendAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>()))
            .ThrowsAsync(new InvalidOperationException("Gmail rejected it"))
            .Returns(Task.CompletedTask);
        SetMilkPrice(1.80m, DateTime.UtcNow);
        AddMilkWatch(inAppAlertsEnabled: true, lastAlertedPrice: null);
        var secondUser = new AppUser { Auth0Id = "auth0|second-user", Email = "second-user@example.com" };
        _context.WatchlistItems.Add(new WatchlistItem { AppUser = secondUser, ItemId = Milk, StoreId = Maxima, TargetPrice = 2.00m });
        _context.SaveChanges();

        await _alertService.CheckAlertsAsync();

        _emailSender.Verify(s => s.SendAsync(It.IsAny<string>(), It.IsAny<string>(), It.IsAny<string>()), Times.Exactly(2));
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

    // In-app alerts are off: no alert is saved, but 1.80 is still remembered and the email still goes out.
    [Fact]
    public async Task CheckAlerts_InAppAlertsOff_SavesNoAlertButStillEmails()
    {
        SetMilkPrice(1.80m, DateTime.UtcNow);
        AddMilkWatch(inAppAlertsEnabled: false, lastAlertedPrice: null);

        await _alertService.CheckAlertsAsync();

        var saved = SavedData();
        Assert.Empty(saved.Alerts);
        Assert.Equal(1.80m, (await saved.WatchlistItems.SingleAsync()).LastAlertedPrice);
        _emailSender.Verify(s => s.SendAsync("alert-test@example.com", It.IsAny<string>(), It.IsAny<string>()), Times.Once);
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

    private WatchlistItem AddMilkWatch(bool inAppAlertsEnabled, decimal? lastAlertedPrice, bool emailAlertsEnabled = true)
    {
        var user = new AppUser { Auth0Id = "auth0|alert-test", Email = "alert-test@example.com", InAppAlertsEnabled = inAppAlertsEnabled, EmailAlertsEnabled = emailAlertsEnabled };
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

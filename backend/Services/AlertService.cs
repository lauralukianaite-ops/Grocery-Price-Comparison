using System.Globalization;
using backend.DTOs;
using backend.Entities;
using backend.Enums;
using backend.Repositories;
using backend.Services.Interfaces;

namespace backend.Services;

public class AlertService : IAlertService
{
    private static readonly CultureInfo LithuanianPrices = CultureInfo.GetCultureInfo("lt-LT");

    private readonly IWatchlistRepository _watchlistRepository;
    private readonly IEmailSender _emailSender;
    private readonly ILogger<AlertService> _logger;

    public AlertService(IWatchlistRepository watchlistRepository, IEmailSender emailSender, ILogger<AlertService> logger)
    {
        _watchlistRepository = watchlistRepository;
        _emailSender = emailSender;
        _logger = logger;
    }

    public async Task CheckAlertsAsync()
    {
        var watches = await _watchlistRepository.GetWatchlistItemsWithTargetAsync();
        var itemIds = watches.Select(w => w.ItemId).Distinct().ToList();
        var currentPrices = await _watchlistRepository.GetFreshCurrentPricesAsync(itemIds, WatchlistService.FreshPricesSince());
        var newAlerts = new List<Alert>();
        var alertedWatches = new List<WatchlistItem>();

        foreach (var watch in watches)
        {
            var currentPrice = currentPrices
                .FirstOrDefault(p => p.ItemId == watch.ItemId && p.StoreId == watch.StoreId);

            // No fresh price: nothing to compare.
            if (currentPrice is null)
                continue;

            var decision = DecideAlert(watch, currentPrice.Cost);
            if (decision == AlertDecision.ResetLastAlert)
            {
                watch.LastAlertedPrice = null;
            }
            else if (decision == AlertDecision.SendAlert)
            {
                // The price is remembered even with in-app alerts off, so switching them on later brings up no old drop.
                watch.LastAlertedPrice = currentPrice.Cost;
                alertedWatches.Add(watch);
                if (watch.AppUser!.InAppAlertsEnabled)
                    newAlerts.Add(new Alert { WatchlistItemId = watch.Id, Price = currentPrice.Cost, TargetPrice = watch.TargetPrice });
            }
        }

        await _watchlistRepository.SaveAlertCheckAsync(newAlerts);
        await SendAlertEmailsAsync(alertedWatches);
    }

    public async Task<List<AlertDto>> GetAlertsAsync(int appUserId)
    {
        var alerts = await _watchlistRepository.GetAlertsAsync(appUserId);
        return alerts
            .Select(a => new AlertDto(
                a.Id,
                a.WatchlistItemId,
                a.WatchlistItem!.Item!.Name,
                a.WatchlistItem.Store!.Name,
                a.Price,
                a.TargetPrice,
                a.CreatedAt,
                a.IsRead))
            .ToList();
    }

    public async Task<bool> MarkAlertReadAsync(int appUserId, int alertId)
    {
        return await _watchlistRepository.MarkAlertReadAsync(appUserId, alertId);
    }

    public async Task MarkAllAlertsReadAsync(int appUserId)
    {
        await _watchlistRepository.MarkAllAlertsReadAsync(appUserId);
    }

    public async Task SaveAlertSettingsAsync(int appUserId, AlertSettingsDto settings)
    {
        await _watchlistRepository.UpdateAlertSettingsAsync(appUserId, settings.EmailAlertsEnabled, settings.InAppAlertsEnabled);
    }

    public AlertDecision DecideAlert(WatchlistItem watch, decimal newPrice)
    {
        // No target: the user is only watching the price.
        if (watch.TargetPrice is null)
            return AlertDecision.NoChange;

        // Back above the target: reset the last alert, so the next drop alerts again.
        if (newPrice > watch.TargetPrice)
            return AlertDecision.ResetLastAlert;

        // Already alerted at this price or a lower one.
        if (watch.LastAlertedPrice is not null && newPrice >= watch.LastAlertedPrice)
            return AlertDecision.NoChange;

        return AlertDecision.SendAlert;
    }

    // One email per user, listing every watch that alerted in this check.
    private async Task SendAlertEmailsAsync(List<WatchlistItem> alertedWatches)
    {
        var watchesByUser = alertedWatches
            .Where(w => w.AppUser!.EmailAlertsEnabled)
            .GroupBy(w => w.AppUser!);

        foreach (var userWatches in watchesByUser)
        {
            var itemLines = userWatches.Select(w =>
                $"- {w.Item!.Name} at {w.Store!.Name}: {w.LastAlertedPrice?.ToString("C", LithuanianPrices)} (your target: {w.TargetPrice?.ToString("C", LithuanianPrices)})");

            var body =
                "These items on your watchlist are now at or below your target price:\n\n" +
                string.Join("\n", itemLines) +
                "\n\nYou can turn these emails off in your settings.";

            try
            {
                await _emailSender.SendAsync(userWatches.Key.Email, "Price drop on your watchlist", body);
            }
            catch (Exception exception)
            {
                _logger.LogWarning(exception, "The alert email to user {AppUserId} failed.", userWatches.Key.Id);
            }
        }
    }
}

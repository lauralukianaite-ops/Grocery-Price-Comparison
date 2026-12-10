using backend.Entities;
using backend.Enums;
using backend.Repositories;

namespace backend.Services;

public class AlertService
{
    private readonly IWatchlistRepository _watchlistRepository;

    public AlertService(IWatchlistRepository watchlistRepository)
    {
        _watchlistRepository = watchlistRepository;
    }

    public async Task CheckAlertsAsync()
    {
        var watches = await _watchlistRepository.GetWatchlistItemsWithTargetAsync();
        var itemIds = watches.Select(w => w.ItemId).Distinct().ToList();
        var currentPrices = await _watchlistRepository.GetFreshCurrentPricesAsync(itemIds, WatchlistService.FreshPricesSince());
        var newAlerts = new List<Alert>();

        foreach (var watch in watches)
        {
            var currentPrice = currentPrices
                .FirstOrDefault(p => p.ItemId == watch.ItemId && p.StoreId == watch.StoreId);

            // No price from the last 14 days: nothing to compare.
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
                if (watch.AppUser!.InAppAlertsEnabled)
                    newAlerts.Add(new Alert { WatchlistItemId = watch.Id, Price = currentPrice.Cost });
            }
        }

        await _watchlistRepository.SaveAlertCheckAsync(newAlerts);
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
}

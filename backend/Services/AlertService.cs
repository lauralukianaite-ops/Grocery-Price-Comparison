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

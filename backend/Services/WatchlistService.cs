using backend.Common;
using backend.DTOs;
using backend.Entities;
using backend.Repositories;
using backend.Services.Interfaces;

namespace backend.Services;

public class WatchlistService : IWatchlistService
{
    private readonly IWatchlistRepository _watchlistRepository;

    public WatchlistService(IWatchlistRepository watchlistRepository)
    {
        _watchlistRepository = watchlistRepository;
    }

    public async Task<List<string>> FindProblemsAsync(int appUserId, AddWatchlistItemDto request)
    {
        var problems = FindTargetPriceProblems(request.TargetPrice);

        if (!await _watchlistRepository.IsSoldAtStoreAsync(request.ItemId, request.StoreId))
            problems.Add("This item is not sold at that store.");
        if (await _watchlistRepository.WatchlistItemExistsAsync(appUserId, request.ItemId, request.StoreId))
            problems.Add("This item is already on your watchlist for that store.");

        return problems;
    }

    public List<string> FindTargetPriceProblems(decimal? targetPrice)
    {
        var problems = new List<string>();

        // No target price is fine: the user is only watching the price and gets no alerts.
        if (targetPrice is not null && targetPrice <= 0)
            problems.Add("The target price must be more than 0.");
        // The database keeps 2 decimals, so 1.999 would be saved as 2.00.
        if (targetPrice is not null && decimal.Round(targetPrice.Value, 2) != targetPrice)
            problems.Add("The target price can have at most 2 decimal places.");

        return problems;
    }

    public async Task<WatchlistItemDto> AddWatchlistItemAsync(int appUserId, AddWatchlistItemDto request)
    {
        var watch = new WatchlistItem
        {
            AppUserId = appUserId,
            ItemId = request.ItemId,
            StoreId = request.StoreId,
            TargetPrice = request.TargetPrice
        };
        await _watchlistRepository.AddOrUpdateWatchlistItemAsync(watch);

        // Read it back so the item and store names come with it.
        var saved = await _watchlistRepository.GetWatchlistItemAsync(appUserId, watch.Id)
            ?? throw new InvalidOperationException("The new watchlist item could not be read back.");
        var currentPrices = await _watchlistRepository.GetFreshCurrentPricesAsync(new List<int> { saved.ItemId }, FreshPricesSince());
        return ToDto(saved, currentPrices);
    }

    public async Task<List<WatchlistItemDto>> GetWatchlistAsync(int appUserId)
    {
        var watches = await _watchlistRepository.GetWatchlistAsync(appUserId);
        var itemIds = watches.Select(w => w.ItemId).Distinct().ToList();
        var currentPrices = await _watchlistRepository.GetFreshCurrentPricesAsync(itemIds, FreshPricesSince());
        return watches.Select(w => ToDto(w, currentPrices)).ToList();
    }

    public async Task<WatchlistItemDto?> UpdateWatchlistItemAsync(int appUserId, int watchlistItemId, UpdateWatchlistItemDto request)
    {
        var watch = await _watchlistRepository.GetWatchlistItemAsync(appUserId, watchlistItemId);
        if (watch is null)
            return null;

        // A new target starts fresh, so a price already at or below it alerts on the next check.
        // Saving the same target again changes nothing, so the same alert is never sent twice.
        if (watch.TargetPrice != request.TargetPrice)
        {
            watch.TargetPrice = request.TargetPrice;
            watch.LastAlertedPrice = null;
            await _watchlistRepository.AddOrUpdateWatchlistItemAsync(watch);
        }

        var currentPrices = await _watchlistRepository.GetFreshCurrentPricesAsync(new List<int> { watch.ItemId }, FreshPricesSince());
        return ToDto(watch, currentPrices);
    }

    public async Task<bool> DeleteWatchlistItemAsync(int appUserId, int watchlistItemId)
    {
        return await _watchlistRepository.DeleteWatchlistItemAsync(appUserId, watchlistItemId);
    }

    // A price older than the basket's freshness window does not count, the same rule as the basket.
    public static DateTime FreshPricesSince()
    {
        return DateTime.UtcNow.Date.AddDays(-PriceFreshness.Days);
    }

    private static WatchlistItemDto ToDto(WatchlistItem watch, List<CatalogCurrentPrice> currentPrices)
    {
        var currentPrice = currentPrices
            .FirstOrDefault(p => p.ItemId == watch.ItemId && p.StoreId == watch.StoreId);

        return new WatchlistItemDto(
            watch.Id,
            watch.ItemId,
            watch.Item!.Name,
            watch.StoreId,
            watch.Store!.Name,
            watch.TargetPrice,
            currentPrice?.Cost);
    }
}

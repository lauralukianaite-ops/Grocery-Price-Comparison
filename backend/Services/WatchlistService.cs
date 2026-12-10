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
        var problems = new List<string>();

        // No target price is fine: the user is only watching the price and gets no alerts.
        if (request.TargetPrice is not null && request.TargetPrice <= 0)
            problems.Add("The target price must be more than 0.");
        if (!await _watchlistRepository.IsSoldAtStoreAsync(request.ItemId, request.StoreId))
            problems.Add("This item is not sold at that store.");
        if (await _watchlistRepository.ExistsAsync(appUserId, request.ItemId, request.StoreId))
            problems.Add("This item is already on your watchlist for that store.");

        return problems;
    }

    public async Task<WatchlistItemDto> AddAsync(int appUserId, AddWatchlistItemDto request)
    {
        var watch = new WatchlistItem
        {
            AppUserId = appUserId,
            ItemId = request.ItemId,
            StoreId = request.StoreId,
            TargetPrice = request.TargetPrice
        };
        await _watchlistRepository.AddAsync(watch);

        // Read it back so the item and store names come with it.
        var saved = await _watchlistRepository.GetByIdAndUserIdAsync(watch.Id, appUserId)
            ?? throw new InvalidOperationException("The new watchlist item could not be read back.");
        return ToDto(saved);
    }

    public async Task<List<WatchlistItemDto>> GetByUserAsync(int appUserId)
    {
        var watches = await _watchlistRepository.GetByUserIdAsync(appUserId);
        return watches.Select(ToDto).ToList();
    }

    public async Task<bool> DeleteAsync(int appUserId, int watchlistItemId)
    {
        return await _watchlistRepository.DeleteAsync(watchlistItemId, appUserId);
    }

    private static WatchlistItemDto ToDto(WatchlistItem watch)
    {
        return new WatchlistItemDto(
            watch.Id,
            watch.ItemId,
            watch.Item!.Name,
            watch.StoreId,
            watch.Store!.Name,
            watch.TargetPrice);
    }
}

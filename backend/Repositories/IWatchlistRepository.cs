using backend.Entities;

namespace backend.Repositories;

public interface IWatchlistRepository
{
    Task<bool> IsSoldAtStoreAsync(int itemId, int storeId);
    Task<bool> WatchlistItemExistsAsync(int appUserId, int itemId, int storeId);
    Task AddWatchlistItemAsync(WatchlistItem watch);
    Task<List<WatchlistItem>> GetWatchlistAsync(int appUserId);
    Task<WatchlistItem?> GetWatchlistItemAsync(int watchlistItemId, int appUserId);
    Task<bool> DeleteWatchlistItemAsync(int watchlistItemId, int appUserId);
}

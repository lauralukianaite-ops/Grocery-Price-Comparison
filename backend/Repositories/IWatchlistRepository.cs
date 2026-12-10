using backend.Entities;

namespace backend.Repositories;

public interface IWatchlistRepository
{
    Task<bool> IsSoldAtStoreAsync(int itemId, int storeId);
    Task<bool> ExistsAsync(int appUserId, int itemId, int storeId);
    Task AddAsync(WatchlistItem watch);
    Task<List<WatchlistItem>> GetByUserIdAsync(int appUserId);
    Task<WatchlistItem?> GetByIdAndUserIdAsync(int watchlistItemId, int appUserId);
    Task<bool> DeleteAsync(int watchlistItemId, int appUserId);
}

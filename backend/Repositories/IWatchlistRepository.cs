using backend.Entities;

namespace backend.Repositories;

public interface IWatchlistRepository
{
    Task<bool> IsSoldAtStoreAsync(int itemId, int storeId);
    Task<bool> WatchlistItemExistsAsync(int appUserId, int itemId, int storeId);
    Task AddOrUpdateWatchlistItemAsync(WatchlistItem watch);
    Task<List<WatchlistItem>> GetWatchlistAsync(int appUserId);
    Task<WatchlistItem?> GetWatchlistItemAsync(int appUserId, int watchlistItemId);
    Task<bool> DeleteWatchlistItemAsync(int appUserId, int watchlistItemId);
    Task<List<CatalogCurrentPrice>> GetFreshCurrentPricesAsync(List<int> itemIds, DateTime since);
    Task<List<WatchlistItem>> GetWatchlistItemsWithTargetAsync();
    Task SaveAlertCheckAsync(List<Alert> newAlerts);
    Task<List<Alert>> GetAlertsAsync(int appUserId);
    Task<bool> MarkAlertReadAsync(int appUserId, int alertId);
    Task MarkAllAlertsReadAsync(int appUserId);
    Task UpdateAlertSettingsAsync(int appUserId, bool emailAlertsEnabled, bool inAppAlertsEnabled);
}

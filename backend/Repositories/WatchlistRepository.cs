using backend.Data;
using backend.Entities;
using Microsoft.EntityFrameworkCore;

namespace backend.Repositories;

public class WatchlistRepository : IWatchlistRepository
{
    private readonly AppDbContext _context;

    public WatchlistRepository(AppDbContext context)
    {
        _context = context;
    }

    // An item is sold at a store when the scraper has saved at least one price for it there.
    public async Task<bool> IsSoldAtStoreAsync(int itemId, int storeId)
    {
        return await _context.Prices
            .AnyAsync(p => p.ItemId == itemId && p.StoreId == storeId);
    }

    public async Task<bool> WatchlistItemExistsAsync(int appUserId, int itemId, int storeId)
    {
        return await _context.WatchlistItems
            .AnyAsync(w => w.AppUserId == appUserId && w.ItemId == itemId && w.StoreId == storeId);
    }

    // A new watch has no id yet, so it is added; a watch read through this repository is
    // already tracked, so saving writes its changes.
    public async Task AddOrUpdateWatchlistItemAsync(WatchlistItem watch)
    {
        if (watch.Id == 0)
            _context.WatchlistItems.Add(watch);
        await _context.SaveChangesAsync();
    }

    public async Task<List<WatchlistItem>> GetWatchlistAsync(int appUserId)
    {
        return await _context.WatchlistItems
            .Where(w => w.AppUserId == appUserId)
            .Include(w => w.Item)
            .Include(w => w.Store)
            .OrderByDescending(w => w.Id)
            .ToListAsync();
    }

    public async Task<WatchlistItem?> GetWatchlistItemAsync(int appUserId, int watchlistItemId)
    {
        return await _context.WatchlistItems
            .Where(w => w.Id == watchlistItemId && w.AppUserId == appUserId)
            .Include(w => w.Item)
            .Include(w => w.Store)
            .FirstOrDefaultAsync();
    }

    public async Task<bool> DeleteWatchlistItemAsync(int appUserId, int watchlistItemId)
    {
        var watch = await _context.WatchlistItems
            .FirstOrDefaultAsync(w => w.Id == watchlistItemId && w.AppUserId == appUserId);
        if (watch is null) return false;

        _context.WatchlistItems.Remove(watch);
        await _context.SaveChangesAsync();
        return true;
    }

    public async Task<List<CatalogCurrentPrice>> GetFreshCurrentPricesAsync(List<int> itemIds, DateTime since)
    {
        return await _context.CatalogCurrentPrices
            .Where(p => itemIds.Contains(p.ItemId) && p.RecordedAt >= since)
            .ToListAsync();
    }

    public async Task<List<WatchlistItem>> GetWatchlistItemsWithTargetAsync()
    {
        return await _context.WatchlistItems
            .Where(w => w.TargetPrice != null)
            .Include(w => w.AppUser)
            .Include(w => w.Item)
            .Include(w => w.Store)
            .ToListAsync();
    }

    public async Task SaveAlertCheckAsync(List<Alert> newAlerts)
    {
        _context.Alerts.AddRange(newAlerts);
        await _context.SaveChangesAsync();
    }

    public async Task<List<Alert>> GetAlertsAsync(int appUserId)
    {
        return await _context.Alerts
            .Where(a => a.WatchlistItem!.AppUserId == appUserId)
            .Include(a => a.WatchlistItem!.Item)
            .Include(a => a.WatchlistItem!.Store)
            .OrderByDescending(a => a.CreatedAt)
            .ToListAsync();
    }

    public async Task<bool> MarkAlertReadAsync(int appUserId, int alertId)
    {
        var alert = await _context.Alerts
            .FirstOrDefaultAsync(a => a.Id == alertId && a.WatchlistItem!.AppUserId == appUserId);
        if (alert is null) return false;

        alert.IsRead = true;
        await _context.SaveChangesAsync();
        return true;
    }

    public async Task MarkAllAlertsReadAsync(int appUserId)
    {
        var unreadAlerts = await _context.Alerts
            .Where(a => a.WatchlistItem!.AppUserId == appUserId && !a.IsRead)
            .ToListAsync();

        foreach (var alert in unreadAlerts)
            alert.IsRead = true;

        await _context.SaveChangesAsync();
    }

    public async Task UpdateAlertSettingsAsync(int appUserId, bool emailAlertsEnabled, bool inAppAlertsEnabled)
    {
        var user = await _context.AppUsers.SingleAsync(u => u.Id == appUserId);
        user.EmailAlertsEnabled = emailAlertsEnabled;
        user.InAppAlertsEnabled = inAppAlertsEnabled;
        await _context.SaveChangesAsync();
    }
}

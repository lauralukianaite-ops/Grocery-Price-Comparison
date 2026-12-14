using backend.Data;
using backend.Entities;
using Microsoft.EntityFrameworkCore;

namespace backend.Repositories;

public class ItemsRepository : IItemsRepository
{
    private readonly AppDbContext _context;

    public ItemsRepository(AppDbContext context)
    {
        _context = context;
    }

    public async Task<List<Item>> GetItemsWithPriceAndStoreAsync()
    {
        return await _context.Items
            .Include(i => i.Prices)
            .ThenInclude(p => p.Store)
            .ToListAsync();
    }

    public async Task<bool> ExistsAsync(int itemId)
    {
        return await _context.Items.AnyAsync(i => i.Id == itemId);
    }

    public async Task<bool> ExistsAsync(int itemId, int storeId)
    {
        return await _context.Prices.AnyAsync(price =>
            price.ItemId == itemId &&
            price.StoreId == storeId);
    }

    public async Task<List<Price>> GetPriceWithStoreByItemIdAsync(int itemId)
    {
        return await _context.Prices
            .Where(p => p.ItemId == itemId)
            .Include(p => p.Store)
            .ToListAsync();
    }

    public Task<List<Item>> GetItemsWithRecentPricesAsync(
        IReadOnlyCollection<int> itemIds, DateTime since, CancellationToken cancellationToken) =>
        _context.Items.AsNoTracking()
            .Where(item => itemIds.Contains(item.Id))
            .Include(item => item.Prices.Where(price => price.RecordedAt >= since))
            .ThenInclude(price => price.Store)
            .ToListAsync(cancellationToken);

    public Task<HashSet<int>> GetExistingItemIdsAsync(int[] itemIds, CancellationToken cancellationToken) =>
        _context.Items.Where(item => itemIds.Contains(item.Id))
            .Select(item => item.Id)
            .ToHashSetAsync(cancellationToken);

    public Task<List<Item>> GetItemNamesAsync(int[] itemIds, CancellationToken cancellationToken) =>
        _context.Items.AsNoTracking()
            .Where(item => itemIds.Contains(item.Id))
            .Select(item => new Item { Id = item.Id, Name = item.Name })
            .ToListAsync(cancellationToken);

    public Task<List<Price>> GetLatestOffersAsync(int[] itemIds, DateTime since, CancellationToken cancellationToken)
    {
        var offers = _context.Prices.AsNoTracking()
            .Where(price => itemIds.Contains(price.ItemId) && price.RecordedAt >= since);
        var latestDates = offers
            .GroupBy(price => new { price.ItemId, price.StoreId })
            .Select(prices => new
            {
                prices.Key.ItemId,
                prices.Key.StoreId,
                RecordedAt = prices.Max(price => price.RecordedAt)
            });

        var latestOffers = from price in offers
                           join latest in latestDates
                               on new { price.ItemId, price.StoreId, price.RecordedAt } equals latest
                           where !offers.Any(other => other.ItemId == price.ItemId &&
                               other.StoreId == price.StoreId && other.RecordedAt == price.RecordedAt &&
                               other.Id > price.Id)
                           select price;

        return latestOffers
            .Include(price => price.Store)
            .Include(price => price.Item)
            .ToListAsync(cancellationToken);
    }
}

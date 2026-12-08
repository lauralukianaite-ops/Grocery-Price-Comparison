using backend.Entities;
using Microsoft.EntityFrameworkCore;

namespace backend.Repositories;

internal static class CatalogOffers
{
    public static IQueryable<Price> QueryLatestPerItemAndStore(IQueryable<Price> prices)
    {
        var latestDates = prices
            .GroupBy(price => new { price.ItemId, price.StoreId })
            .Select(offers => new
            {
                offers.Key.ItemId,
                offers.Key.StoreId,
                RecordedAt = offers.Max(price => price.RecordedAt)
            });

        // Only rows at the newest timestamp need the ID tie-breaker.
        return from price in prices
               join date in latestDates
                   on new { price.ItemId, price.StoreId, price.RecordedAt } equals date
               where !prices.Any(other => other.ItemId == price.ItemId && other.StoreId == price.StoreId &&
                   other.RecordedAt == price.RecordedAt && other.Id > price.Id)
               select price;
    }

    public static async Task PopulateLatestOffersAsync(
        IReadOnlyCollection<Item> items, IQueryable<Price> prices,
        CancellationToken cancellationToken = default)
    {
        if (items.Count == 0)
            return;

        var itemIds = items.Select(item => item.Id).ToArray();
        var pagePrices = prices.Where(price => itemIds.Contains(price.ItemId));
        var offers = await QueryLatestPerItemAndStore(pagePrices)
            .Include(price => price.Store)
            .ToListAsync(cancellationToken);
        SetOffers(items, offers);
    }

    public static async Task PopulateCurrentOffersAsync(
        IReadOnlyCollection<Item> items, IQueryable<CatalogCurrentPrice> currentPrices,
        CancellationToken cancellationToken)
    {
        if (items.Count == 0)
            return;

        var itemIds = items.Select(item => item.Id).ToArray();
        var offers = await currentPrices.Where(price => itemIds.Contains(price.ItemId))
            .Select(price => new Price
            {
                Id = price.PriceId,
                ItemId = price.ItemId,
                StoreId = price.StoreId,
                Store = price.Store,
                Cost = price.Cost,
                RetailCost = price.RetailCost,
                RecordedAt = price.RecordedAt
            })
            .ToListAsync(cancellationToken);
        SetOffers(items, offers);
    }

    private static void SetOffers(IEnumerable<Item> items, IEnumerable<Price> offers)
    {
        var offersByItem = offers.ToLookup(price => price.ItemId);
        foreach (var item in items)
            item.Prices = offersByItem[item.Id].ToList();
    }
}

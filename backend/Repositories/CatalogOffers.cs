using backend.Data;
using backend.Entities;
using Microsoft.EntityFrameworkCore;

namespace backend.Repositories;

internal static class CatalogOffers
{
    public static IQueryable<Price> QueryLatestPerItemAndStore(AppDbContext context) =>
        context.Prices.AsNoTracking().Where(price => !context.Prices.Any(newer =>
            newer.ItemId == price.ItemId && newer.StoreId == price.StoreId &&
            (newer.RecordedAt > price.RecordedAt ||
             (newer.RecordedAt == price.RecordedAt && newer.Id > price.Id))));

    public static async Task PopulateLatestOffersAsync(
        IReadOnlyCollection<Item> items, IQueryable<Price> latestOffers,
        CancellationToken cancellationToken = default)
    {
        if (items.Count == 0)
            return;

        var itemIds = items.Select(item => item.Id).ToArray();
        var offers = await latestOffers
            .Where(price => itemIds.Contains(price.ItemId))
            .Include(price => price.Store)
            .ToListAsync(cancellationToken);
        var offersByItem = offers.ToLookup(price => price.ItemId);
        foreach (var item in items)
            item.Prices = offersByItem[item.Id].ToList();
    }
}

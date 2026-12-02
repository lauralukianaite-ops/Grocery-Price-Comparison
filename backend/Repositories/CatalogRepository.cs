using backend.Data;
using backend.Entities;
using backend.Common;
using backend.ValueObjects;
using Microsoft.EntityFrameworkCore;
using backend.Enums;

namespace backend.Repositories;

public class CatalogRepository : ICatalogRepository, ISimilarityFallbackRepository
{
    private readonly AppDbContext _context;

    public CatalogRepository(AppDbContext context)
    {
        _context = context;
    }

    public async Task<PageResult<Item>> GetCatalogPageAsync(CatalogQuery query)
    {
        var storeFilter = string.IsNullOrWhiteSpace(query.Store)
            ? null
            : query.Store.Trim().ToLower();

        var latestPrices = CatalogOffers.QueryLatestPerItemAndStore(_context);

        if (storeFilter is not null)
            latestPrices = latestPrices.Where(p => p.Store!.Name.ToLower() == storeFilter);

        if (query.StoreIds is { Count: > 0 })
        {
            latestPrices = latestPrices.Where(price => query.StoreIds.Contains(price.StoreId));
        }

        var itemsQuery = _context.Items.AsNoTracking().AsQueryable();

        if(query.ItemIds != null)
        {
            itemsQuery = itemsQuery.Where(i => query.ItemIds.Contains(i.Id));
        }

        if (!string.IsNullOrWhiteSpace(query.Search))
            itemsQuery = FindMatchingNames(itemsQuery, TextSimilarity.Normalize(query.Search))
                .Select(match => match.Item);

        var perItem = latestPrices
            .GroupBy(p => p.ItemId)
            .Select(g => new
            {
                ItemId = g.Key,
                BestPrice = g.Min(p => p.Cost),
                BestDiscount = g.Max(p =>
                    p.RetailCost != null && p.RetailCost > 0 && p.RetailCost > p.Cost
                        ? (p.RetailCost.Value - p.Cost) / p.RetailCost.Value
                        : 0m)
            });

        var joined = itemsQuery.Join(
            perItem,
            item => item.Id,
            stats => stats.ItemId,
            (item, stats) => new { Item = item, stats.BestPrice, stats.BestDiscount });

        if (query.MinPrice != null)
        {
            joined = joined.Where(entry => entry.BestPrice >= query.MinPrice.Value);
        }

        if (query.MaxPrice != null)
        {
            joined = joined.Where(entry => entry.BestPrice <= query.MaxPrice.Value);
        }

        if (query.DiscountedOnly)
        {
            joined = joined.Where(entry => entry.BestDiscount > 0);
        }

        var sorted = query.Sort switch
        {
            CatalogSort.PriceLow => joined.OrderBy(x => x.BestPrice)
                .ThenBy(x => x.Item.Name).ThenBy(x => x.Item.Id),
            CatalogSort.PriceHigh => joined.OrderByDescending(x => x.BestPrice)
                .ThenBy(x => x.Item.Name).ThenBy(x => x.Item.Id),
            CatalogSort.Name => joined.OrderBy(x => x.Item.Name).ThenBy(x => x.Item.Id),
            CatalogSort.NameDescending => joined.OrderByDescending(x => x.Item.Name)
                .ThenBy(x => x.Item.Id),
            CatalogSort.DiscountLow => joined.OrderBy(x => x.BestDiscount)
                .ThenBy(x => x.BestPrice).ThenBy(x => x.Item.Name)
                .ThenBy(x => x.Item.Id),
            _ => joined.OrderByDescending(x => x.BestDiscount)
                .ThenBy(x => x.BestPrice).ThenBy(x => x.Item.Name).ThenBy(x => x.Item.Id)
        };

        var totalCount = await sorted.CountAsync();

        var pageItems = await sorted
            .Skip((query.Page - 1) * query.PageSize)
            .Take(query.PageSize)
            .Select(x => x.Item)
            .ToListAsync();

        await CatalogOffers.PopulateLatestOffersAsync(pageItems, latestPrices);
        return new PageResult<Item>(pageItems, totalCount);
    }

    public async Task<List<Item>> FindSimilarityFallbackItemsAsync(
        string normalizedName, int limit, CancellationToken cancellationToken)
    {
        var pricedItems = _context.Items.AsNoTracking().Where(item => item.Prices.Any());
        var items = await FindMatchingNames(pricedItems, normalizedName)
            .OrderByDescending(match => match.NormalizedName == normalizedName)
            .ThenByDescending(match => match.NormalizedName.StartsWith(normalizedName))
            .ThenBy(match => match.NormalizedName)
            .ThenBy(match => match.Item.Id)
            .Take(limit)
            .Select(match => match.Item)
            .ToListAsync(cancellationToken);
        var latestOffers = CatalogOffers.QueryLatestPerItemAndStore(_context);
        await CatalogOffers.PopulateLatestOffersAsync(items, latestOffers, cancellationToken);
        return items;
    }

    private static IQueryable<SearchableItem> FindMatchingNames(IQueryable<Item> items, string term)
    {
        // Match names without Lithuanian accents before selecting candidates.
        var searchableItems = items.Select(item => new SearchableItem
        {
            Item = item,
            NormalizedName = item.Name.ToLower()
        });

        foreach (var letter in "ąčęėįšųūž")
        {
            var accented = letter.ToString();
            var plain = TextSimilarity.Normalize(accented);
            searchableItems = searchableItems.Select(item => new SearchableItem
            {
                Item = item.Item,
                NormalizedName = item.NormalizedName.Replace(accented, plain)
            });
        }

        return searchableItems.Where(item => item.NormalizedName.Contains(term));
    }

    private sealed class SearchableItem
    {
        public required Item Item { get; init; }
        public required string NormalizedName { get; init; }
    }
}

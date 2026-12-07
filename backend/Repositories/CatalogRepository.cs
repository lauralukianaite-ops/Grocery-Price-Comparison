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
        var itemsQuery = _context.Items.AsNoTracking();
        if (query.ItemIds is not null)
            itemsQuery = itemsQuery.Where(i => query.ItemIds.Contains(i.Id));

        if (!string.IsNullOrWhiteSpace(query.Search))
            itemsQuery = FindMatchingNames(itemsQuery, TextSimilarity.Normalize(query.Search))
                .Select(match => match.Item);

        var matchingPrices = FilterOffers(_context.Prices.AsNoTracking(), query);
        var latestPrices = CatalogOffers.QueryLatestPerItemAndStore(matchingPrices);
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

        // Price limits and discount filters need current offers. Other counts only need a matching store offer.
        var totalCount = query.MinPrice.HasValue || query.MaxPrice.HasValue || query.DiscountedOnly
            ? await joined.CountAsync()
            : await itemsQuery.CountAsync(item => matchingPrices.Any(price => price.ItemId == item.Id));

        var offset = (query.Page - 1L) * query.PageSize;
        if (offset >= totalCount)
            return new PageResult<Item>([], totalCount);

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

        var pageItems = await sorted
            .Skip((int)offset)
            .Take(query.PageSize)
            .Select(x => x.Item)
            .ToListAsync();

        await CatalogOffers.PopulateLatestOffersAsync(pageItems, matchingPrices);
        return new PageResult<Item>(pageItems, totalCount);
    }

    private static IQueryable<Price> FilterOffers(IQueryable<Price> offers, CatalogQuery query)
    {
        if (!string.IsNullOrWhiteSpace(query.Store))
        {
            var storeName = query.Store.Trim().ToLower();
            offers = offers.Where(price => price.Store!.Name.ToLower() == storeName);
        }

        if (query.StoreIds is { Count: > 0 })
            offers = offers.Where(price => query.StoreIds.Contains(price.StoreId));

        if (query.ItemIds is not null)
            offers = offers.Where(price => query.ItemIds.Contains(price.ItemId));

        return offers;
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
        await CatalogOffers.PopulateLatestOffersAsync(items, _context.Prices.AsNoTracking(), cancellationToken);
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

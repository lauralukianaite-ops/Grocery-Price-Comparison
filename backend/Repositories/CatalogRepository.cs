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

        var latestPrices = CatalogOffers.Latest(_context);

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
            itemsQuery = FindByName(itemsQuery, TextSimilarity.Normalize(query.Search));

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

        await CatalogOffers.LoadForItemsAsync(_context, pageItems, latestPrices);
        return new PageResult<Item>(pageItems, totalCount);
    }

    public async Task<List<Item>> FindSimilarityFallbackItemsAsync(
        string normalizedName, int limit, CancellationToken cancellationToken)
    {
        var pricedItems = _context.Items.AsNoTracking().Where(item => item.Prices.Any());
        var items = await FindByName(pricedItems, normalizedName, prioritizeMatches: true)
            .Take(limit)
            .ToListAsync(cancellationToken);
        await CatalogOffers.LoadForItemsAsync(_context, items, cancellationToken: cancellationToken);
        return items;
    }

    private static IQueryable<Item> FindByName(IQueryable<Item> items, string term, bool prioritizeMatches = false)
    {
        // Match names without Lithuanian accents before selecting candidates.
        var searchableItems = items.Select(item => new { Item = item, Name = item.Name.ToLower() });
        foreach (var letter in "ąčęėįšųūž")
        {
            var accented = letter.ToString();
            var plain = TextSimilarity.Normalize(accented);
            searchableItems = searchableItems.Select(item => new
            {
                item.Item,
                Name = item.Name.Replace(accented, plain)
            });
        }

        var matches = searchableItems.Where(item => item.Name.Contains(term));
        if (prioritizeMatches)
        {
            matches = matches.OrderByDescending(item => item.Name == term)
                .ThenByDescending(item => item.Name.StartsWith(term))
                .ThenBy(item => item.Name)
                .ThenBy(item => item.Item.Id);
        }

        return matches.Select(item => item.Item);
    }

}

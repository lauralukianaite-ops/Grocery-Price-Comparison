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

    public async Task<PageResult<Item>> GetCatalogPageAsync(
        CatalogQuery query, CancellationToken cancellationToken = default)
    {
        var items = _context.Items.AsNoTracking();
        if (query.ItemIds is not null)
            items = items.Where(item => query.ItemIds.Contains(item.Id));

        IQueryable<SearchableItem>? rankedMatches = null;
        if (!string.IsNullOrWhiteSpace(query.Search))
        {
            rankedMatches = FindMatchingNames(items, TextSimilarity.Normalize(query.Search));
            items = rankedMatches.Select(match => match.Item);
        }

        var freshSince = DateTime.UtcNow.Date.AddDays(-PriceFreshness.Days);
        var matchingPrices = _context.CatalogCurrentPrices.AsNoTracking();

        // Catalog shows only fresh prices, lookups by id (product page, basket) also return older ones.
        if (query.ItemIds is null)
            matchingPrices = matchingPrices.Where(price => price.RecordedAt >= freshSince);
        else
            matchingPrices = matchingPrices.Where(price => query.ItemIds.Contains(price.ItemId));

        if (!string.IsNullOrWhiteSpace(query.Store))
        {
            var storeName = query.Store.Trim().ToLower();
            matchingPrices = matchingPrices.Where(price => price.Store!.Name.ToLower() == storeName);
        }
        if (query.StoreIds is { Count: > 0 })
            matchingPrices = matchingPrices.Where(price => query.StoreIds.Contains(price.StoreId));

        var pricedItems = items.Where(item => matchingPrices.Any(price => price.ItemId == item.Id));
        var hasPriceFilters = query.MinPrice.HasValue || query.MaxPrice.HasValue || query.DiscountedOnly;
        IQueryable<Item> itemsToCount = pricedItems;
        IQueryable<Item> sortedItems;

        if (!hasPriceFilters && query.Sort is CatalogSort.Name or CatalogSort.NameDescending)
        {
            // Name sorting needs only an offer existence check until the page is known.
            sortedItems = query.Sort == CatalogSort.Name
                ? pricedItems.OrderBy(item => item.Name).ThenBy(item => item.Id)
                : pricedItems.OrderByDescending(item => item.Name).ThenBy(item => item.Id);
        }
        else
        {
            var matches = QueryOfferStats(items, matchingPrices);
            if (query.MinPrice is decimal minPrice)
                matches = matches.Where(entry => entry.BestPrice >= minPrice);
            if (query.MaxPrice is decimal maxPrice)
                matches = matches.Where(entry => entry.BestPrice <= maxPrice);
            if (query.DiscountedOnly)
                matches = matches.Where(entry => entry.BestDiscount > 0);

            if (hasPriceFilters)
                itemsToCount = matches.Select(entry => entry.Item);

            var orderedMatches = query.Sort == CatalogSort.Relevance && rankedMatches is not null
               ? SortByRelevance(matches, rankedMatches)
               : SortByCatalogOrder(matches, query.Sort);
            sortedItems = orderedMatches.Select(entry => entry.Item);
        }

        var totalCount = await itemsToCount.CountAsync(cancellationToken);
        var offset = (query.Page - 1L) * query.PageSize;
        if (offset >= totalCount)
            return new PageResult<Item>([], totalCount);

        var pageItems = await sortedItems.Skip((int)offset).Take(query.PageSize).ToListAsync(cancellationToken);
        await CatalogOffers.PopulateCurrentOffersAsync(pageItems, matchingPrices, cancellationToken);
        return new PageResult<Item>(pageItems, totalCount);
    }

    private static IQueryable<CatalogItemStats> QueryOfferStats(
        IQueryable<Item> items, IQueryable<CatalogCurrentPrice> currentPrices)
    {
        var perItem = currentPrices
            .GroupBy(offer => offer.ItemId)
            .Select(offers => new
            {
                ItemId = offers.Key,
                BestPrice = offers.Min(offer => offer.Cost),
                BestDiscount = offers.Max(offer =>
                    offer.RetailCost != null && offer.RetailCost > 0 && offer.RetailCost > offer.Cost
                        ? (offer.RetailCost.Value - offer.Cost) / offer.RetailCost.Value
                        : 0m)
            });

        return from item in items
               join stats in perItem on item.Id equals stats.ItemId
               select new CatalogItemStats
               {
                   Item = item,
                   BestPrice = stats.BestPrice,
                   BestDiscount = stats.BestDiscount
               };
    }

    private static IOrderedQueryable<CatalogItemStats> SortByCatalogOrder(
        IQueryable<CatalogItemStats> items, CatalogSort sort) =>
        sort switch
        {
            CatalogSort.PriceLow => items.OrderBy(entry => entry.BestPrice)
                .ThenBy(entry => entry.Item.Name).ThenBy(entry => entry.Item.Id),
            CatalogSort.PriceHigh => items.OrderByDescending(entry => entry.BestPrice)
                .ThenBy(entry => entry.Item.Name).ThenBy(entry => entry.Item.Id),
            CatalogSort.Name => items.OrderBy(entry => entry.Item.Name).ThenBy(entry => entry.Item.Id),
            CatalogSort.NameDescending => items.OrderByDescending(entry => entry.Item.Name)
                .ThenBy(entry => entry.Item.Id),
            CatalogSort.DiscountLow => items.OrderBy(entry => entry.BestDiscount)
                .ThenBy(entry => entry.BestPrice).ThenBy(entry => entry.Item.Name)
                .ThenBy(entry => entry.Item.Id),
            _ => items.OrderByDescending(entry => entry.BestDiscount)
                .ThenBy(entry => entry.BestPrice).ThenBy(entry => entry.Item.Name).ThenBy(entry => entry.Item.Id)
        };

    private static IQueryable<CatalogItemStats> SortByRelevance(
        IQueryable<CatalogItemStats> items, IQueryable<SearchableItem> rankedMatches) =>
        from entry in items
        join match in rankedMatches on entry.Item.Id equals match.Item.Id
        orderby match.Rank, entry.BestDiscount descending, entry.BestPrice, entry.Item.Name, entry.Item.Id
        select entry;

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

        // 0: the name starts with the search, 1: the search is a whole word, 2: the search sits inside a longer word.
        return searchableItems
            .Where(item => item.NormalizedName.Contains(term))
            .Select(item => new SearchableItem
            {
                Item = item.Item,
                NormalizedName = item.NormalizedName,
                Rank = item.NormalizedName == term || item.NormalizedName.StartsWith(term + " ") ? 0
                    : (" " + item.NormalizedName + " ").Contains(" " + term + " ") ? 1
                    : 2
            });
    }

    private sealed class SearchableItem
    {
        public required Item Item { get; init; }
        public required string NormalizedName { get; init; }
        public int Rank { get; init; }
    }

    private sealed class CatalogItemStats
    {
        public required Item Item { get; init; }
        public decimal BestPrice { get; init; }
        public decimal BestDiscount { get; init; }
    }
}

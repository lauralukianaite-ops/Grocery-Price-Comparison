using backend.Data;
using backend.Entities;
using backend.Common;
using backend.ValueObjects;
using Microsoft.EntityFrameworkCore;

namespace backend.Repositories;

public class CatalogRepository : ICatalogRepository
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

        var latestPrices = _context.Prices.AsNoTracking()
            .Where(p => !_context.Prices.Any(n =>
                n.ItemId == p.ItemId &&
                n.StoreId == p.StoreId &&
                (n.RecordedAt > p.RecordedAt ||
                 (n.RecordedAt == p.RecordedAt && n.Id > p.Id))));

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

        if(!string.IsNullOrWhiteSpace(query.Search))
        {
            var term = TextSimilarity.Normalize(query.Search);
            // Match names without Lithuanian accents before counting results and selecting the page.
            var searchableItems = itemsQuery.Select(item => new { Item = item, Name = item.Name.ToLower() });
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
            itemsQuery = searchableItems.Where(item => item.Name.Contains(term)).Select(item => item.Item);

        }

        throw new NotImplementedException();
    }

}

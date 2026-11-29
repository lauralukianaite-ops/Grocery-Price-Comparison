using backend.Data;
using backend.Entities;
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

        throw new NotImplementedException();
    }

}

using backend.Data;
using backend.Entities;
using backend.ValueObjects;

namespace backend.Repositories;

public class CatalogRepository : ICatalogRepository
{
    private readonly AppDbContext _context;

    public CatalogRepository (AppDbContext context)
    {
        _context = context;
    }

    public async Task<PageResult<Item>> GetCatalogPageAsync(CatalogQuery query)
    {
        throw new NotImplementedException();
    }

}

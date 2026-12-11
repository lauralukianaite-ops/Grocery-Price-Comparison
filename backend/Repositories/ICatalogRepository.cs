using backend.Entities;
using backend.ValueObjects;

namespace backend.Repositories;

public interface ICatalogRepository
{
    Task<PageResult<Item>> GetCatalogPageAsync(CatalogQuery query, CancellationToken cancellationToken = default);
}

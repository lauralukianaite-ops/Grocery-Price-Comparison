using backend.DTOs;
using backend.ValueObjects;

namespace backend.Services.Interfaces;

public interface ICatalogService
{
    Task<PagedResponse<CatalogItemDto>> GetCatalogAsync(CatalogQuery query, CancellationToken cancellationToken = default);

    Task<List<StoreDto>> GetStoresAsync();
}


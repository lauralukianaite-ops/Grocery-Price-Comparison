using backend.DTOs;
using backend.Repositories;
using backend.ValueObjects;
using backend.Services.Interfaces;

namespace backend.Services;

public class CatalogService : ICatalogService
{
    public const int MaximumPageSize = 100;

    private readonly ICatalogRepository _catalogRepository;
    private readonly IStoresRepository _storesRepository;

    public CatalogService(ICatalogRepository catalogRepository, IStoresRepository storesRepository)
    {
        _catalogRepository = catalogRepository;
        _storesRepository = storesRepository;
    }

    public async Task<PagedResponse<CatalogItemDto>> GetCatalogAsync(
        CatalogQuery query, CancellationToken cancellationToken = default)
    {
        var normalized = query with
        {
            Page = Math.Max(query.Page, 1),
            PageSize = Math.Clamp(query.PageSize, 1, MaximumPageSize),
        };

        var result = await _catalogRepository.GetCatalogPageAsync(normalized, cancellationToken);

        var catalogItems = result.Items.Select(item => new CatalogItemDto(
            item.Id,
            item.Name,
            item.Prices
                .Where(price => price.Store is not null)
                .OrderBy(price => price.Store!.Name)
                .Select(price => new CatalogOfferDto(
                    price.StoreId,
                    price.Store!.Name,
                    price.Cost,
                    price.RetailCost,
                    price.RecordedAt))
                .ToList()))
            .ToList();

        return new PagedResponse<CatalogItemDto>(catalogItems, result.TotalCount, normalized.Page, normalized.PageSize);
    }

    public async Task<List<StoreDto>> GetStoresAsync()
    {
        var stores = await _storesRepository.GetAllAsync();
        return stores.Select(s => new StoreDto(s.Id, s.Name)).ToList();
    }
}


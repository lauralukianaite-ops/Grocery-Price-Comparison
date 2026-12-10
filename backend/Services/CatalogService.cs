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
    private readonly IPriceReportsRepository _priceReportsRepository;

    public CatalogService(
        ICatalogRepository catalogRepository,
        IStoresRepository storesRepository,
        IPriceReportsRepository priceReportsRepository)
    {
        _catalogRepository = catalogRepository;
        _storesRepository = storesRepository;
        _priceReportsRepository = priceReportsRepository;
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
        var itemIds = result.Items.Select(item => item.Id).ToList();
        var reportCounts = await _priceReportsRepository.CountRecentAsync(
            itemIds,
            DateTime.UtcNow.AddDays(-7),
            cancellationToken);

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
                .ToList(),
            reportCounts.GetValueOrDefault(item.Id)))
            .ToList();

        return new PagedResponse<CatalogItemDto>(catalogItems, result.TotalCount, normalized.Page, normalized.PageSize);
    }

    public async Task<List<StoreDto>> GetStoresAsync()
    {
        var stores = await _storesRepository.GetAllAsync();
        return stores.Select(s => new StoreDto(s.Id, s.Name)).ToList();
    }
}


namespace backend.DTOs;

public record CatalogOfferDto(
    int StoreId,
    string StoreName,
    decimal Cost,
    decimal? RetailCost,
    DateTime RecordedAt,
    int PriceReportCount
);

public record CatalogItemDto(
    int Id,
    string Name,
    List<CatalogOfferDto> Offers,
    int PriceReportCount
);

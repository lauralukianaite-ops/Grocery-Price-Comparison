namespace backend.DTOs;
public record WatchlistItemDto(
    int Id,
    int ItemId,
    string ItemName,
    int StoreId,
    string StoreName,
    decimal? TargetPrice,
    decimal? CurrentPrice
);

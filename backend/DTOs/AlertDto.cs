namespace backend.DTOs;
public record AlertDto(
    int Id,
    int WatchlistItemId,
    string ItemName,
    string StoreName,
    decimal Price,
    decimal? TargetPrice,
    DateTime CreatedAt,
    bool IsRead
);

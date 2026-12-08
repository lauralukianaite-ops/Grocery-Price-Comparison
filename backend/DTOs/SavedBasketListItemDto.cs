namespace backend.DTOs;
public record SavedBasketListItemDto(
    int Id,
    string Name,
    Guid BasketId,
    string StoreName,
    decimal GrandTotal,
    DateTime GeneratedAt
);
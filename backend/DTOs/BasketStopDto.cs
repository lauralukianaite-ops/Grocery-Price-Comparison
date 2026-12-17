namespace backend.DTOs;

public record BasketStopDto(
    int StoreId,
    string StoreName,
    string? LocationAddress
);

namespace backend.DTOs;

public record AlternativeBasketDto(
    int StoreId,
    string StoreName,
    decimal GroceriesTotal,
    decimal TravelCost,
    double? DistanceKm,
    string? LocationAddress,
    decimal GrandTotal,
    List<BasketRowDto> Rows
);

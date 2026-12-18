namespace backend.DTOs;

public record RecalculateBasketRequestDto(
    double? Latitude = null,
    double? Longitude = null,
    decimal? CostPerKm = null,
    double? MaxKm = null,
    int? MaxStores = null
);

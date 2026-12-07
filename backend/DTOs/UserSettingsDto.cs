namespace backend.DTOs;

public record UserSettingsDto(
    string? StartAddress,
    double? StartLatitude,
    double? StartLongitude,
    decimal? CostPerKm,
    double? FuelLitersPer100Km,
    decimal? FuelPricePerLitre,
    double? MaxKm,
    int? MaxStores
);
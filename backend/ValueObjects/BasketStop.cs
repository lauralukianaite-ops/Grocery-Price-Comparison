namespace backend.ValueObjects;

public sealed record BasketStop(int StoreId, string StoreName, string? Address, double? Latitude, double? Longitude);

namespace backend.Entities;

public class UserSettings
{
    public int Id { get; set; }
    public int AppUserId { get; set; }
    public AppUser AppUser { get; set; } = null!;
    public string? StartAddress { get; set; }
    public double? StartLatitude { get; set; }
    public double? StartLongitude { get; set; }
    public decimal? CostPerKm { get; set; }
    public double? FuelLitersPer100Km { get; set; }
    public decimal? FuelPricePerLitre { get; set; }
    public double? MaxKm { get; set; }
    public int? MaxStores { get; set; }
}
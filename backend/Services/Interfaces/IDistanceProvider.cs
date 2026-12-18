using backend.Entities;

namespace backend.Services.Interfaces;

public interface IDistanceProvider
{
    Task<List<double?>> RoadDistanceKmAsync(double userLatitude, double userLongitude, List<StoreLocation> destinations);

    // Row 0 is from the user, then one row per shop.
    Task<List<List<double?>>> RoadKmBetweenAsync(double userLatitude, double userLongitude, List<StoreLocation> shops);
}
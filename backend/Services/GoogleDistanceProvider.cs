using backend.DTOs;
using backend.Entities;
using backend.Exceptions;
using backend.Services.Interfaces;

namespace backend.Services;

public class GoogleDistanceProvider : IDistanceProvider
{
    private readonly HttpClient _httpClient;
    
    public GoogleDistanceProvider(HttpClient httpClient, IConfiguration configuration)
    {
        _httpClient = httpClient;
        _httpClient.DefaultRequestHeaders.Add("X-Goog-Api-Key", configuration["GoogleMaps:ApiKey"]); //header for the request, for them to know whos calling and who to bill
        _httpClient.DefaultRequestHeaders.Add("X-Goog-FieldMask", "originIndex,destinationIndex,distanceMeters,condition"); //fields asked for to be in the response
    }
    
    // takes a starting point (the user or a shop), gives the amount of km by road to each of the locations
    public async Task<List<double?>> RoadDistanceKmAsync(double userLatitude, double userLongitude, List<StoreLocation> destinations)
    {
        if (destinations.Count == 0) return new List<double?>();
        
        var url = "https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix";

        var request = new
        {
            origins = new List<object>
            {
                new { waypoint = new { location = new { latLng = new { latitude = userLatitude, longitude = userLongitude } } } }
            },
            destinations = destinations
                .Select(d => new { waypoint = new { location = new { latLng = new { latitude = d.Latitude, longitude = d.Longitude } } } })
                .ToList(),
            travelMode = "DRIVE"
        };

        try
        {
            var response = await _httpClient.PostAsJsonAsync(url, request); // google's answer
            response.EnsureSuccessStatusCode(); // throw if error
            var routes = await response.Content.ReadFromJsonAsync<List<GoogleRouteDto>>(); // one per destination

            return routes! // give list of km, in same order.
                .OrderBy(route => route.DestinationIndex)
                .Select(Km)
                .ToList();
        }
        catch (Exception ex)
        {
            throw new DistanceUnavailableException("Google did not return road distances", ex);
        }
    }

    // null when google found no road
    private static double? Km(GoogleRouteDto route)
    {
        if (route.Condition != "ROUTE_EXISTS") return null;
        return route.DistanceMeters / 1000.0;
    }

    public async Task<List<List<double?>>> RoadKmBetweenAsync(double userLatitude, double userLongitude, List<StoreLocation> shops)
    {
        var rows = new List<List<double?>> { await RoadDistanceKmAsync(userLatitude, userLongitude, shops) };
        foreach (var shop in shops)
        {
            rows.Add(await RoadDistanceKmAsync(shop.Latitude!.Value, shop.Longitude!.Value, shops));
        }
        return rows;
    }
}
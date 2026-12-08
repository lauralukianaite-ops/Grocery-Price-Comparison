using System.Text.Json;
using System.Threading.RateLimiting;
using backend.Entities;
using backend.Exceptions;
using backend.Services.Interfaces;
using backend.ValueObjects;

namespace backend.Services;

public class GoogleDistanceProvider : IDistanceProvider
{
    private const string MatrixUrl = "https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix";
    private static readonly ConcurrencyLimiter RequestLimiter = new(new ConcurrencyLimiterOptions
    {
        PermitLimit = 4,
        QueueLimit = 16,
        QueueProcessingOrder = QueueProcessingOrder.OldestFirst,
    });

    private readonly HttpClient _httpClient;

    public int MaximumElementsPerRequest => 625;

    public GoogleDistanceProvider(HttpClient httpClient, IConfiguration configuration)
    {
        _httpClient = httpClient;
        _httpClient.DefaultRequestHeaders.Add("X-Goog-Api-Key", configuration["GoogleMaps:ApiKey"]);
        _httpClient.DefaultRequestHeaders.Add("X-Goog-FieldMask", "originIndex,destinationIndex,status,condition,distanceMeters");
    }

    public async Task<List<double?>> RoadDistanceKmAsync(
        double userLatitude, double userLongitude, List<StoreLocation> destinations)
    {
        RoadPoint[] origins = [new(userLatitude, userLongitude)];
        var points = destinations.Select(location => new RoadPoint(location.Latitude!.Value, location.Longitude!.Value)).ToArray();
        var matrix = await RoadDistancesKmAsync(origins, points, CancellationToken.None);
        return Enumerable.Range(0, points.Length).Select(index => matrix[0, index]).ToList();
    }

    public async Task<double?[,]> RoadDistancesKmAsync(
        IReadOnlyList<RoadPoint> origins,
        IReadOnlyList<RoadPoint> destinations,
        CancellationToken cancellationToken)
    {
        cancellationToken.ThrowIfCancellationRequested();
        if ((long)origins.Count * destinations.Count > MaximumElementsPerRequest)
            throw new DistanceUnavailableException("The road distance request exceeds the supported matrix size.");

        var distances = new double?[origins.Count, destinations.Count];
        if (origins.Count == 0 || destinations.Count == 0) return distances;

        using var lease = await RequestLimiter.AcquireAsync(1, cancellationToken);
        if (!lease.IsAcquired)
            throw new DistanceUnavailableException("The road distance provider is busy.");

        var request = new
        {
            origins = origins.Select(ToWaypoint).ToArray(),
            destinations = destinations.Select(ToWaypoint).ToArray(),
            travelMode = "DRIVE"
        };

        try
        {
            using var response = await _httpClient.PostAsJsonAsync(MatrixUrl, request, cancellationToken);
            response.EnsureSuccessStatusCode();
            var elements = await response.Content.ReadFromJsonAsync<MatrixElement[]>(cancellationToken)
                ?? throw new JsonException("Missing route matrix response.");
            var received = new HashSet<(int Origin, int Destination)>();
            foreach (var element in elements)
            {
                if (element.OriginIndex < 0 || element.OriginIndex >= origins.Count ||
                    element.DestinationIndex < 0 || element.DestinationIndex >= destinations.Count)
                    throw new JsonException("Route matrix returned an unexpected waypoint index.");
                if (!received.Add((element.OriginIndex, element.DestinationIndex)))
                    throw new JsonException("Route matrix returned a duplicate waypoint pair.");
                if (element.Status?.Code is int code && code != 0)
                    throw new DistanceUnavailableException($"Google could not calculate a road distance (status {code}).");
                distances[element.OriginIndex, element.DestinationIndex] = element.Condition switch
                {
                    "ROUTE_EXISTS" => element.DistanceMeters / 1000d,
                    "ROUTE_NOT_FOUND" => null,
                    _ => throw new JsonException("Route matrix returned an unknown route condition.")
                };
            }
            if (received.Count != origins.Count * destinations.Count)
                throw new JsonException("Route matrix did not return every waypoint pair.");
            return distances;
        }
        catch (Exception exception) when (exception is HttpRequestException or JsonException ||
            exception is OperationCanceledException && !cancellationToken.IsCancellationRequested)
        {
            throw new DistanceUnavailableException("Google did not return road distances.", exception);
        }
    }

    private static object ToWaypoint(RoadPoint point) =>
        new { waypoint = new { location = new { latLng = new { latitude = point.Latitude, longitude = point.Longitude } } } };

    private sealed record MatrixElement(int OriginIndex, int DestinationIndex, MatrixStatus? Status, string? Condition, int DistanceMeters);
    private sealed record MatrixStatus(int Code);
}

using System.Text.Json;
using System.Text.Json.Serialization;
using backend.ValueObjects;

namespace backend.Data;

internal static class BasketStopsJson
{
    // Keep the stored field names stable independently of the HTTP contract.
    private sealed record StoredStop(
        [property: JsonPropertyName("StoreId")] int StoreId,
        [property: JsonPropertyName("StoreName")] string StoreName,
        [property: JsonPropertyName("Address")] string? Address,
        [property: JsonPropertyName("Latitude")] double? Latitude,
        [property: JsonPropertyName("Longitude")] double? Longitude);

    public static string Write(IReadOnlyList<BasketStop> stops) =>
        JsonSerializer.Serialize(stops.Select(stop => new StoredStop(
            stop.StoreId, stop.StoreName, stop.Address, stop.Latitude, stop.Longitude)));

    public static IReadOnlyList<BasketStop> Read(string json) =>
        (JsonSerializer.Deserialize<StoredStop[]>(json) ?? []).Select(stop => new BasketStop(
            stop.StoreId, stop.StoreName, stop.Address, stop.Latitude, stop.Longitude)).ToArray();

    public static int Hash(IReadOnlyList<BasketStop>? stops)
    {
        var hash = new HashCode();
        if (stops is not null)
            foreach (var stop in stops) hash.Add(stop);
        return hash.ToHashCode();
    }
}

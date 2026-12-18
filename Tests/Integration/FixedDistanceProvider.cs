using System.Collections.Generic;
using System.Linq;
using System.Net.Http;
using System.Threading.Tasks;
using backend.Entities;
using backend.Exceptions;
using backend.Services.Interfaces;

namespace backend.Tests.Integration;

// Stands in for Google in tests: answers with the road km written here, found by shop address, and counts the calls for the single stores.
public class FixedDistanceProvider : IDistanceProvider
{
    public List<(string Address, double? Km)> RoadKm { get; } = new();
    public bool Fails { get; set; }
    public int Calls { get; private set; }

    // A pair not listed has no road.
    public List<(string From, string To, double? Km)> RoadKmBetweenShops { get; } = new();
    public bool FailsBetweenShops { get; set; }

    public Task<List<double?>> RoadDistanceKmAsync(double userLatitude, double userLongitude, List<StoreLocation> destinations)
    {
        Calls++;
        if (Fails) throw new DistanceUnavailableException("Google does not answer.");
        var km = destinations
            .Select(d => RoadKm.First(r => r.Address == d.Address).Km)
            .ToList();
        return Task.FromResult(km);
    }

    public Task<List<List<double?>>> RoadKmBetweenAsync(double userLatitude, double userLongitude, List<StoreLocation> shops)
    {
        if (FailsBetweenShops) throw new DistanceUnavailableException("Google does not answer.");
        var rows = new List<List<double?>> { shops.Select(to => RoadKm.First(r => r.Address == to.Address).Km).ToList() };
        foreach (var from in shops)
        {
            rows.Add(shops.Select(to => RoadKmBetweenShops.FirstOrDefault(r => r.From == from.Address && r.To == to.Address).Km).ToList());
        }
        return Task.FromResult(rows);
    }
}

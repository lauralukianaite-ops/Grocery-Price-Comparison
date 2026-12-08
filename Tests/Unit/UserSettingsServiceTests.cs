using backend.DTOs;
using backend.Repositories;
using backend.Services;
using backend.Services.Interfaces;
using Moq;
using Xunit;

namespace backend.Tests;

public class UserSettingsServiceTests
{
    private readonly UserSettingsService _service = new UserSettingsService(
        Mock.Of<IUserService>(),
        Mock.Of<IUserSettingsRepository>()
    );

    private static UserSettingsDto ValidSettings()
    {
        return new UserSettingsDto(
            StartAddress: "Gedimino pr. 1, Vilnius",
            StartLatitude: 54.6872,
            StartLongitude: 25.2797,
            CostPerKm: null,
            FuelLitersPer100Km: 6.5,
            FuelPricePerLitre: 1.659m,
            MaxKm: 10,
            MaxStores: 2
        );
    }

    [Fact]
    public void FindProblems_ValidSettings_ReturnsEmpty()
    {
        var problems = _service.FindProblems(ValidSettings());
        Assert.Empty(problems);
    }

    [Fact]
    public void FindProblems_AllFieldsAreNull_ReturnsEmpty()
    {
        var empty = new UserSettingsDto(
            StartAddress: null,
            StartLatitude: null,
            StartLongitude: null,
            CostPerKm: null,
            FuelLitersPer100Km: null,
            FuelPricePerLitre: null,
            MaxKm: null,
            MaxStores: null
        );
        var problems = _service.FindProblems(empty);
        Assert.Empty(problems);
    }

    [Fact]
    public void FindProblems_CostPerKmWithoutFuel_ReturnsEmpty()
    {
        var problems = _service.FindProblems(ValidSettings() with { CostPerKm = 0.2m, FuelLitersPer100Km = null, FuelPricePerLitre = null });
        Assert.Empty(problems);
    }

    [Fact]
    public void FindProblems_NegativeMaxKm_ReturnsProblem()
    {
        var problems = _service.FindProblems(ValidSettings() with { MaxKm = -10 });
        Assert.Contains("Maximum distance must be more than 0 km.", problems);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(4)]
    public void FindProblems_MaxStoresOutsideBasketLimit_ReturnsProblem(int limit)
    {
        var problems = _service.FindProblems(ValidSettings() with { MaxStores = limit });
        Assert.Contains("Maximum number of stores must be between 1 and 3.", problems);
    }

    [Fact]
    public void FindProblems_FuelWithoutPrice_ReturnsProblem()
    {
        var problems = _service.FindProblems(ValidSettings() with { FuelPricePerLitre = null });
        Assert.Contains("Fuel price is missing.", problems);
    }

    [Fact]
    public void FindProblems_CostPerKmAndFuel_ReturnsProblem()
    {
        var problems = _service.FindProblems(ValidSettings() with { CostPerKm = 0.2m });
        Assert.Contains("Set either cost per km or fuel consumption and price, not both.", problems);
    }

    [Theory]
    [InlineData(90.0001)]
    [InlineData(-90.0001)]
    public void FindProblems_LatitudeOutOfRange_ReturnsProblem(double latitude)
    {
        var problems = _service.FindProblems(ValidSettings() with { StartLatitude = latitude });
        Assert.Contains("Latitude must be between -90 and 90.", problems);
    }

    [Theory]
    [InlineData(90)]
    [InlineData(-90)]
    public void FindProblems_LatitudeOnBoundary_ReturnsEmpty(double latitude)
    {
        var problems = _service.FindProblems(ValidSettings() with { StartLatitude = latitude });
        Assert.Empty(problems);
    }
}

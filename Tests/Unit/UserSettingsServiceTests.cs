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
    public void FindProblems_NegativeMaxKm_ReturnsProblem()
    {
        var problems = _service.FindProblems(ValidSettings() with { MaxKm = -10 });
        Assert.Contains("Maximum distance must be more than 0 km.", problems);
    }

    [Fact]
    public void FindProblems_MaxStoresEqualsZero_ReturnsProblem()
    {
        var problems = _service.FindProblems(ValidSettings() with { MaxStores = 0 });
        Assert.Contains("Maximum number of stores must be at least 1.", problems);
    }

    [Fact]
    public void FindProblems_ConsumptionWithoutFuelPriceProvided_ReturnsProblem()
    {
        var problems = _service.FindProblems(ValidSettings() with { FuelPricePerLitre = null });
        Assert.Contains("Fuel price is missing.", problems);
    }

    [Fact]
    public void FindProblems_BothCostPerKmAndFuelAreProvided_ReturnsProblem()
    {
        var problems = _service.FindProblems(ValidSettings() with { CostPerKm = 0.2m });
        Assert.Contains("Set either cost per km or fuel consumption and price, not both.", problems);
    }
}
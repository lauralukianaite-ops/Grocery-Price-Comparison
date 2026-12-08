using System.Security.Claims;
using backend.DTOs;
using backend.Entities;
using backend.Repositories;
using backend.Services.Interfaces;

namespace backend.Services;

public class UserSettingsService : IUserSettingsService
{
    private readonly IUserService _userService;
    private readonly IUserSettingsRepository _userSettingsRepository;

    public UserSettingsService(IUserService userService, IUserSettingsRepository userSettingsRepository)
    {
        _userService = userService;
        _userSettingsRepository = userSettingsRepository;
    }

    public async Task<UserSettingsDto> GetAsync(ClaimsPrincipal principal)
    {
        var user = await _userService.GetOrCreateCurrentUserAsync(principal);
        var settings = await _userSettingsRepository.GetByUserIdAsync(user.Id);

        if (settings == null)
        {
            return new UserSettingsDto(
                StartAddress: null,
                StartLatitude: null,
                StartLongitude: null,
                CostPerKm: null,
                FuelLitersPer100Km: null,
                FuelPricePerLitre: null,
                MaxKm: null,
                MaxStores: null
            );
        }
        return ToDto(settings);
    }

    public List<string> FindProblems(UserSettingsDto settings)
    {
        var problems = new List<string>();

        if (settings.StartLatitude is null && settings.StartLongitude is not null)
            problems.Add("Latitude is missing.");
        if (settings.StartLatitude is not null && settings.StartLongitude is null)
            problems.Add("Longitude is missing.");
        if (settings.StartLatitude < -90 || settings.StartLatitude > 90)
            problems.Add("Latitude must be between -90 and 90.");
        if (settings.StartLongitude < -180 || settings.StartLongitude > 180)
            problems.Add("Longitude must be between -180 and 180.");
        if (settings.StartAddress is not null && (settings.StartLatitude is null || settings.StartLongitude is null))
            problems.Add("A starting address needs coordinates.");

        if (settings.CostPerKm < 0)
            problems.Add("Cost per km must be 0 or more.");
        if (settings.FuelLitersPer100Km <= 0)
            problems.Add("Fuel consumption must be more than 0.");
        if (settings.FuelPricePerLitre <= 0)
            problems.Add("Fuel price must be more than 0.");
        if (settings.FuelLitersPer100Km is not null && settings.FuelPricePerLitre is null)
            problems.Add("Fuel price is missing.");
        if (settings.FuelLitersPer100Km is null && settings.FuelPricePerLitre is not null)
            problems.Add("Fuel consumption is missing.");
        if (settings.CostPerKm is not null && (settings.FuelLitersPer100Km is not null || settings.FuelPricePerLitre is not null))
            problems.Add("Set either cost per km or fuel consumption and price, not both.");

        if (settings.MaxKm <= 0)
            problems.Add("Maximum distance must be more than 0 km.");
        if (settings.MaxStores is < 1 or > 3)
            problems.Add("Maximum number of stores must be between 1 and 3.");

        return problems;
    }

    public async Task<UserSettingsDto> SaveAsync(ClaimsPrincipal principal, UserSettingsDto dto)
    {
        var user = await _userService.GetOrCreateCurrentUserAsync(principal);
        var settings = await _userSettingsRepository.GetByUserIdAsync(user.Id);

        if (settings == null)
            settings = new UserSettings { AppUserId = user.Id };

        settings.StartAddress = dto.StartAddress;
        settings.StartLatitude = dto.StartLatitude;
        settings.StartLongitude = dto.StartLongitude;
        settings.CostPerKm = dto.CostPerKm;
        settings.FuelLitersPer100Km = dto.FuelLitersPer100Km;
        settings.FuelPricePerLitre = dto.FuelPricePerLitre;
        settings.MaxKm = dto.MaxKm;
        settings.MaxStores = dto.MaxStores;

        await _userSettingsRepository.AddOrUpdateUserSettingsAsync(settings);
        return ToDto(settings);
    }

    private static UserSettingsDto ToDto(UserSettings settings)
    {
        return new UserSettingsDto(
            StartAddress: settings.StartAddress,
            StartLatitude: settings.StartLatitude,
            StartLongitude: settings.StartLongitude,
            CostPerKm: settings.CostPerKm,
            FuelLitersPer100Km: settings.FuelLitersPer100Km,
            FuelPricePerLitre: settings.FuelPricePerLitre,
            MaxKm: settings.MaxKm,
            MaxStores: settings.MaxStores
        );
    }
}

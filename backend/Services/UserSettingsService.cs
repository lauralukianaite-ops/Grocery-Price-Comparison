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

        if(settings == null)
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
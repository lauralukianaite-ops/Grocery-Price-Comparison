using System.Security.Claims;
using backend.DTOs;

namespace backend.Services.Interfaces;

public interface IUserSettingsService
{
    Task<UserSettingsDto> GetAsync(ClaimsPrincipal principal);
    List<string> FindProblems(UserSettingsDto settings);
    Task<UserSettingsDto> SaveAsync(ClaimsPrincipal principal, UserSettingsDto dto);
}
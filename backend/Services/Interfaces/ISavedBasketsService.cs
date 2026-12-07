using System.Security.Claims;
using backend.DTOs;

namespace backend.Services.Interfaces;

public interface ISavedBasketsService
{
    Task<SavedBasketListItemDto?> SaveAsync(ClaimsPrincipal principal, SaveBasketRequestDto request);
}
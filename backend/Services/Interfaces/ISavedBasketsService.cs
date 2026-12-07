using System.Security.Claims;
using backend.DTOs;
using backend.Enums;

namespace backend.Services.Interfaces;

public interface ISavedBasketsService
{
    Task<SavedBasketListItemDto?> SaveAsync(ClaimsPrincipal principal, SaveBasketRequestDto request);
    Task<List<SavedBasketListItemDto>> GetByUserAsync(ClaimsPrincipal principal);
    Task<BasketResponseDto?> GetByIdAsync(ClaimsPrincipal principal, int id);
    Task<bool> DeleteAsync(ClaimsPrincipal principal, int id);
    Task<BasketResult?> RecalculateAsync(ClaimsPrincipal principal, int id);
}
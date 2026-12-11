using System.Security.Claims;
using backend.DTOs;
using backend.Enums;
using backend.ValueObjects;

namespace backend.Services.Interfaces;

public interface ISavedBasketsService
{
    List<string> FindProblems(SaveBasketRequestDto request);
    Task<SavedBasketListItemDto?> SaveAsync(ClaimsPrincipal principal, SaveBasketRequestDto request);
    Task<List<SavedBasketListItemDto>> GetByUserAsync(ClaimsPrincipal principal);
    Task<BasketResponseDto?> GetByIdAsync(ClaimsPrincipal principal, int id);
    Task<bool> DeleteAsync(ClaimsPrincipal principal, int id);
    Task<BasketResult?> RecalculateAsync(
        ClaimsPrincipal principal,
        int id,
        RecalculateBasketRequestDto? options);
}
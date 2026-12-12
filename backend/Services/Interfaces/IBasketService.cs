using backend.DTOs;
using backend.Entities;
using backend.ValueObjects;

namespace backend.Services.Interfaces;

public interface IBasketService
{
    Task<List<string>> FindProblemsAsync(BasketRequestDto request);
    Task<BasketResult> CreateAsync(BasketRequestDto request);
    Task<BasketResponseDto?> GetAsync(Guid id);
    BasketResponseDto ToResponse(Basket basket);
}

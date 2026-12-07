using System.Security.Claims;
using backend.DTOs;
using backend.Entities;
using backend.Repositories;
using backend.Services.Interfaces;

namespace backend.Services;

public class SavedBasketsService : ISavedBasketsService
{
    private readonly ISavedBasketsRepository _savedBasketsRepository;
    private readonly IBasketService _basketService;
    private readonly IUserService _userService;

    public SavedBasketsService(
        ISavedBasketsRepository savedBasketsRepository,
        IBasketService basketService,
        IUserService userService)
    {
        _savedBasketsRepository = savedBasketsRepository;
        _basketService = basketService;
        _userService = userService;
    }

    public async Task<SavedBasketListItemDto?> SaveAsync(
        ClaimsPrincipal principal,
        SaveBasketRequestDto request)
    {
        var name = request.Name?.Trim();
        if (string.IsNullOrWhiteSpace(name))
            throw new ArgumentException("A saved basket name is required.", nameof(request));
        if (name.Length > 100)
            throw new ArgumentException("A saved basket name must be 100 characters or fewer.", nameof(request));

        var basket = await _basketService.GetAsync(request.BasketId);
        if (basket is null) return null;

        var user = await _userService.GetOrCreateCurrentUserAsync(principal);
        var savedBasket = new SavedBasket
        {
            AppUserId = user.Id,
            BasketId = basket.Id,
            Name = name,
            SavedAt = DateTime.UtcNow
        };

        await _savedBasketsRepository.AddAsync(savedBasket);

        return new SavedBasketListItemDto(
            savedBasket.Id,
            savedBasket.Name,
            basket.Id,
            basket.StoreName,
            basket.GrandTotal,
            basket.CreatedAt);
    }
}
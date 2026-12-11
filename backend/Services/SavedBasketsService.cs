using System.Security.Claims;
using backend.DTOs;
using backend.Entities;
using backend.Enums;
using backend.Repositories;
using backend.Services.Interfaces;
using backend.ValueObjects;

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

    public List<string> FindProblems(SaveBasketRequestDto request)
    {
        var problems = new List<string>();
        var name = request.Name?.Trim();

        if (string.IsNullOrWhiteSpace(name))
            problems.Add("A saved basket name is required.");
        else if (name.Length > 100)
            problems.Add("A saved basket name must be 100 characters or fewer.");

        return problems;
    }

    public async Task<SavedBasketListItemDto?> SaveAsync(
        ClaimsPrincipal principal,
        SaveBasketRequestDto request)
    {
        var name = request.Name.Trim();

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

    public async Task<List<SavedBasketListItemDto>> GetByUserAsync(
        ClaimsPrincipal principal)
    {
        var user = await _userService.GetOrCreateCurrentUserAsync(principal);
        var savedBaskets = await _savedBasketsRepository.GetByUserIdAsync(user.Id);

        return savedBaskets.Select(s =>
        {
            var basket = _basketService.ToResponse(s.Basket!);
            return new SavedBasketListItemDto(
                s.Id,
                s.Name,
                s.BasketId,
                basket.StoreName,
                basket.GrandTotal,
                basket.CreatedAt);
        }).ToList();
    }

    public async Task<BasketResponseDto?> GetByIdAsync(
        ClaimsPrincipal principal,
        int id)
    {
        var user = await _userService.GetOrCreateCurrentUserAsync(principal);

        var savedBasket = await _savedBasketsRepository
            .GetByIdAndUserIdAsync(id, user.Id);

        if (savedBasket is null)
            return null;

        return await _basketService.GetAsync(savedBasket.BasketId);
    }

    public async Task<bool> DeleteAsync(ClaimsPrincipal principal, int id)
    {
        var user = await _userService.GetOrCreateCurrentUserAsync(principal);
        return await _savedBasketsRepository.DeleteAsync(id, user.Id);
    }

    public async Task<BasketResult?> RecalculateAsync(
        ClaimsPrincipal principal,
        int id,
        RecalculateBasketRequestDto? options)
    {
        var user = await _userService.GetOrCreateCurrentUserAsync(principal);
        var savedBasket = await _savedBasketsRepository.GetByIdAndUserIdAsync(id, user.Id);
        if (savedBasket is null)
            return null;

        var basket = savedBasket.Basket
            ?? throw new InvalidOperationException("The saved basket snapshot could not be loaded.");

        var request = new BasketRequestDto(
            basket.RequestItems
                .OrderBy(item => item.Position)
                .Select(item => new BasketRequestItemDto(item.ItemId, item.Quantity))
                .ToList(),
            basket.Strictness.ToString(),
            basket.BannedItems.Select(item => item.ItemId).ToList(),
            options?.Latitude,
            options?.Longitude,
            options?.CostPerKm,
            options?.MaxKm);

        var problems = await _basketService.FindProblemsAsync(request);
        if (problems.Count > 0)
            return new BasketResult(BasketOutcome.InvalidRequest, null, problems);

        var result = await _basketService.CreateAsync(request);
        if (result.Outcome != BasketOutcome.Created)
            return result;

        var newBasket = result.Basket
            ?? throw new InvalidOperationException("Basket recalculation succeeded without returning a snapshot.");

        var updated = await _savedBasketsRepository.UpdateBasketAsync(id, user.Id, newBasket.Id);
        if (!updated)
            return null;

        return result;
    }
}
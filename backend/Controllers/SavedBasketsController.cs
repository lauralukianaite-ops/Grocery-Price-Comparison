using backend.DTOs;
using backend.Enums;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace backend.Controllers;

[Authorize]
[ApiController]
[Route("api/saved-baskets")]
public class SavedBasketsController : ControllerBase
{
    private readonly ISavedBasketsService _savedBasketsService;

    public SavedBasketsController(ISavedBasketsService savedBasketsService)
    {
        _savedBasketsService = savedBasketsService;
    }

    [HttpPost]
    public async Task<IActionResult> Save([FromBody] SaveBasketRequestDto request)
    {
        try
        {
            var savedBasket = await _savedBasketsService.SaveAsync(User, request);

            if (savedBasket is null)
                return NotFound("Basket snapshot was not found.");

            return StatusCode(StatusCodes.Status201Created, savedBasket);
        }
        catch (ArgumentException ex)
        {
            return BadRequest(new { message = ex.Message });
        }
    }
    
    [HttpGet]
    public async Task<IActionResult> GetMine()
    {
        var savedBaskets = await _savedBasketsService.GetByUserAsync(User);
        return Ok(savedBaskets);
    }

    [HttpGet("{id:int}")]
    public async Task<IActionResult> GetById(int id)
    {
        var basket = await _savedBasketsService.GetByIdAsync(User, id);

        if (basket is null)
            return NotFound();

        return Ok(basket);
    }

    [HttpDelete("{id:int}")]
    public async Task<IActionResult> Delete(int id)
    {
        var deleted = await _savedBasketsService.DeleteAsync(User, id);

        if (!deleted)
            return NotFound();

        return NoContent();
    }

    [HttpPost("{id:int}/recalculate")]
    public async Task<IActionResult> Recalculate(int id)
    {
        var result = await _savedBasketsService.RecalculateAsync(User, id);
        if (result is null)
            return NotFound();

        if (result.Outcome == BasketOutcome.Created)
            return Ok(result.Basket);
        if (result.Outcome == BasketOutcome.NoCompleteBasket)
            return UnprocessableEntity(
                "No store has all these items. Try a broader search or a smaller basket.");
        if (result.Outcome == BasketOutcome.NoStoreInRange)
            return UnprocessableEntity("No store with all these items is available.");
        if (result.Outcome == BasketOutcome.DistanceUnavailable)
            return StatusCode(StatusCodes.Status503ServiceUnavailable, "Travel distance unavailable.");

        throw new InvalidOperationException($"Unexpected basket outcome: {result.Outcome}.");
    }
}
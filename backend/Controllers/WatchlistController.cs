using backend.DTOs;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace backend.Controllers;

[Authorize]
[ApiController]
[Route("api/watchlist")]
public class WatchlistController : ControllerBase
{
    private readonly IUserService _userService;
    private readonly IWatchlistService _watchlistService;

    public WatchlistController(IUserService userService, IWatchlistService watchlistService)
    {
        _userService = userService;
        _watchlistService = watchlistService;
    }

    [HttpPost]
    public async Task<IActionResult> AddWatchlistItem([FromBody] AddWatchlistItemDto request)
    {
        var user = await _userService.GetOrCreateCurrentUserAsync(User);

        var problems = await _watchlistService.FindProblemsAsync(user.Id, request);
        if (problems.Count > 0)
            return BadRequest(problems);

        var watch = await _watchlistService.AddWatchlistItemAsync(user.Id, request);
        return StatusCode(201, watch);
    }

    [HttpGet]
    public async Task<IActionResult> GetWatchlist()
    {
        var user = await _userService.GetOrCreateCurrentUserAsync(User);
        var watches = await _watchlistService.GetWatchlistAsync(user.Id);
        return Ok(watches);
    }

    [HttpDelete("{watchlistItemId:int}")]
    public async Task<IActionResult> DeleteWatchlistItem(int watchlistItemId)
    {
        var user = await _userService.GetOrCreateCurrentUserAsync(User);

        var deleted = await _watchlistService.DeleteWatchlistItemAsync(user.Id, watchlistItemId);
        if (!deleted)
            return NotFound();

        return NoContent();
    }
}

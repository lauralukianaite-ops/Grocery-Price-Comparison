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
    private readonly IAlertService _alertService;

    public WatchlistController(IUserService userService, IWatchlistService watchlistService, IAlertService alertService)
    {
        _userService = userService;
        _watchlistService = watchlistService;
        _alertService = alertService;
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

    [HttpPut("{watchlistItemId:int}")]
    public async Task<IActionResult> UpdateWatchlistItem(int watchlistItemId, [FromBody] UpdateWatchlistItemDto request)
    {
        var user = await _userService.GetOrCreateCurrentUserAsync(User);

        var problems = _watchlistService.FindTargetPriceProblems(request.TargetPrice);
        if (problems.Count > 0)
            return BadRequest(problems);

        var watch = await _watchlistService.UpdateWatchlistItemAsync(user.Id, watchlistItemId, request);
        if (watch is null)
            return NotFound();

        return Ok(watch);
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

    [HttpGet("alerts")]
    public async Task<IActionResult> GetAlerts()
    {
        var user = await _userService.GetOrCreateCurrentUserAsync(User);
        var alerts = await _alertService.GetAlertsAsync(user.Id);
        return Ok(alerts);
    }

    [HttpPut("alerts/{alertId:int}/read")]
    public async Task<IActionResult> MarkAlertRead(int alertId)
    {
        var user = await _userService.GetOrCreateCurrentUserAsync(User);

        var marked = await _alertService.MarkAlertReadAsync(user.Id, alertId);
        if (!marked)
            return NotFound();

        return NoContent();
    }

    [HttpPut("alerts/read")]
    public async Task<IActionResult> MarkAllAlertsRead()
    {
        var user = await _userService.GetOrCreateCurrentUserAsync(User);
        await _alertService.MarkAllAlertsReadAsync(user.Id);
        return NoContent();
    }

    [HttpGet("alert-settings")]
    public async Task<IActionResult> GetAlertSettings()
    {
        var user = await _userService.GetOrCreateCurrentUserAsync(User);
        return Ok(new AlertSettingsDto(user.EmailAlertsEnabled, user.InAppAlertsEnabled));
    }

    [HttpPut("alert-settings")]
    public async Task<IActionResult> SaveAlertSettings([FromBody] AlertSettingsDto settings)
    {
        var user = await _userService.GetOrCreateCurrentUserAsync(User);
        await _alertService.SaveAlertSettingsAsync(user.Id, settings);
        return NoContent();
    }
}

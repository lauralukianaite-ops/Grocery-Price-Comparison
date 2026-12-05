using backend.DTOs;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace backend.Controllers;

[ApiController]
[Route("api/[controller]")]
public class UsersController : ControllerBase
{
    private readonly IUserService _userService;
    private readonly IUserSettingsService _userSettingsService;

    public UsersController(IUserService userService, IUserSettingsService userSettingsService)
    {
        _userSettingsService = userSettingsService;
        _userService = userService;
    }

    [HttpGet("me")]
    [Authorize]
    public async Task<IActionResult> GetMe()
    {
        var user = await _userService.GetOrCreateCurrentUserAsync(User);
        return Ok(new UserDto(user.Id, user.Email));
    }

    [HttpGet("me/settings")]
    [Authorize]
    public async Task<IActionResult> GetSettings()
    {
        var settings = await _userSettingsService.GetAsync(User);
        return Ok(settings);
    }
}
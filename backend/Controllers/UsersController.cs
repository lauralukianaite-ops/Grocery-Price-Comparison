using backend.DTOs;
using backend.Services.Interfaces;
using backend.Authorization;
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
    [Authorize(Policy = Auth0AccountToken.Policy)]
    public async Task<IActionResult> GetMe()
    {
        var user = await _userService.GetOrCreateCurrentUserAsync(User);
        return Ok(new UserDto(user.Id, user.Email));
    }

    [HttpGet("me/settings")]
    [Authorize(Policy = Auth0AccountToken.Policy)]
    public async Task<IActionResult> GetSettings()
    {
        var settings = await _userSettingsService.GetAsync(User);
        return Ok(settings);
    }

    [HttpPut("me/settings")]
    [Authorize(Policy = Auth0AccountToken.Policy)]
    public async Task<IActionResult> SaveSettings([FromBody] UserSettingsDto dto)
    {
        var problems = _userSettingsService.FindProblems(dto);
        if (problems.Count > 0)
            return BadRequest(problems);
        
        var saved = await _userSettingsService.SaveAsync(User, dto);
        return Ok(saved);
    }
}

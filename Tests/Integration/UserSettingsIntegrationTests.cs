using System;
using System.Collections.Generic;
using System.Security.Claims;
using System.Threading.Tasks;
using backend.Controllers;
using backend.Data;
using backend.DTOs;
using backend.Repositories;
using backend.Services;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace backend.Tests.Integration;

public class UserSettingsIntegrationTests
{
    private readonly AppDbContext _context;
    private readonly DbContextOptions<AppDbContext> _options;
    private readonly UsersController _controller;
    
    public UserSettingsIntegrationTests()
    {
        _options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        _context = new AppDbContext(_options);

        var usersRepository = new UsersRepository(_context);
        var userSettingsRepository = new UserSettingsRepository(_context);
        
        var userService = new UserService(usersRepository);
        var userSettingsService = new UserSettingsService(userService, userSettingsRepository);

        _controller = new UsersController(userService,userSettingsService);
    }

    private void SignInWith(string? sub, string? email)
    {
        var claims = new List<Claim>();
        if (sub != null) claims.Add(new Claim("sub", sub));
        if (email != null) claims.Add(new Claim("https://grocery-price-comparison-api/email", email));
        var principal = new ClaimsPrincipal(new ClaimsIdentity(claims, "Test"));
        _controller.ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = principal } };
    }

    private static UserSettingsDto ValidSettings()
    {
        return new UserSettingsDto(
            StartAddress: "Gedimino pr. 1, Vilnius",
            StartLatitude: 54.6872,
            StartLongitude: 25.2797,
            CostPerKm: null,
            FuelLitersPer100Km: 6.5,
            FuelPricePerLitre: 1.659m,
            MaxKm: 10,
            MaxStores: 2
        );
    }

    //Jonas never saved anything: GET returns a DTO where every field is null.
    [Fact]
    public async Task GetSettings_NoneSaved_ReturnsAllNulls()
    {
        SignInWith("google-oauth2|1048", "jonas@gmail.com");
        var result = await _controller.GetSettings();
        var ok = Assert.IsType<OkObjectResult>(result);
        var dto = Assert.IsType<UserSettingsDto>(ok.Value);
        Assert.Null(dto.StartAddress);
        Assert.Null(dto.StartLatitude);
        Assert.Null(dto.StartLongitude);
        Assert.Null(dto.CostPerKm);
        Assert.Null(dto.FuelLitersPer100Km);
        Assert.Null(dto.FuelPricePerLitre);
        Assert.Null(dto.MaxKm);
        Assert.Null(dto.MaxStores);
    }

    // Jonas saves his settings, then reads them: GET returns the same values.
    [Fact]
    public async Task PutSettings_ThenGet_ReturnsSavedValues()
    {
        SignInWith("google-oauth2|1048", "jonas@gmail.com");
        var sent = ValidSettings();

        await _controller.SaveSettings(sent);
        var result = await _controller.GetSettings();

        var ok = Assert.IsType<OkObjectResult>(result);
        var dto = Assert.IsType<UserSettingsDto>(ok.Value);
        Assert.Equal(sent, dto);
    }
    
    // Jonas saves twice: there is still one settings row, and it holds the second values.
    [Fact]
    public async Task PutSettings_Twice_UpdatesSameRow()
    {
        SignInWith("google-oauth2|1048", "jonas@gmail.com");
        var first = ValidSettings();
        await _controller.SaveSettings(first);
        var second = first with { MaxKm = 20, MaxStores = 3 };
        await _controller.SaveSettings(second);

        using var freshContext = new AppDbContext(_options);
        var row = Assert.Single(freshContext.UserSettings);
        Assert.Equal(second.MaxKm, row.MaxKm);
        Assert.Equal(second.MaxStores, row.MaxStores);
    }

    // Jonas sends a negative max distance: he gets 400, and nothing is saved. 
    [Fact]
    public async Task PutSettings_InvalidData_ReturnsBadRequest()
    {
        SignInWith("google-oauth2|1048", "jonas@gmail.com");
        var first = ValidSettings();
        var second = first with { MaxKm = -10, MaxStores = 3 };
        var result = await _controller.SaveSettings(second);

        var badRequest = Assert.IsType<BadRequestObjectResult>(result);
        using var freshContext = new AppDbContext(_options);
        Assert.Empty(freshContext.UserSettings);
    }

    // There are two users, who cannot see each others settings: when ona signs in - she cannot see Jonas's settings
    [Fact]
    public async Task TwoUsers_DoNotSeeEachOthersSettings()
    {
        SignInWith("google-oauth2|1048", "jonas@gmail.com");
        var sent = ValidSettings();
        await _controller.SaveSettings(sent);
        SignInWith("google-oauth2|1049", "ona@gmail.com");
        var result = await _controller.GetSettings();

        var ok = Assert.IsType<OkObjectResult>(result);
        var dto = Assert.IsType<UserSettingsDto>(ok.Value);
        Assert.Null(dto.StartAddress);
        Assert.Null(dto.StartLatitude);
        Assert.Null(dto.StartLongitude);
        Assert.Null(dto.CostPerKm);
        Assert.Null(dto.FuelLitersPer100Km);
        Assert.Null(dto.FuelPricePerLitre);
        Assert.Null(dto.MaxKm);
        Assert.Null(dto.MaxStores);
    }
    
} 
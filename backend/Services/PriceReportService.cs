using System.Security.Claims;
using backend.DTOs;
using backend.Entities;
using backend.Enums;
using backend.Repositories;
using backend.Services.Interfaces;

namespace backend.Services;

public class PriceReportService : IPriceReportService
{
    private readonly IItemsRepository _itemsRepository;
    private readonly IPriceReportsRepository _priceReportsRepository;
    private readonly IUserService _userService;

    public PriceReportService(
        IItemsRepository itemsRepository,
        IPriceReportsRepository priceReportsRepository,
        IUserService userService)
    {
        _itemsRepository = itemsRepository;
        _priceReportsRepository = priceReportsRepository;
        _userService = userService;
    }

    public async Task<PriceReportResult> ReportAsync(
        ClaimsPrincipal principal,
        int itemId,
        CreatePriceReportDto dto,
        CancellationToken cancellationToken = default)
    {
        if (dto.ReportedPrice <= 0)
            return new PriceReportResult(PriceReportOutcome.InvalidPrice);

        if (!await _itemsRepository.ExistsAsync(itemId))
            return new PriceReportResult(PriceReportOutcome.ItemNotFound);

        var user = await _userService.GetOrCreateCurrentUserAsync(principal);
        var utcNow = DateTime.UtcNow;
        var vilniusZone = TimeZoneInfo.FindSystemTimeZoneById("Europe/Vilnius");
        var reportDate = DateOnly.FromDateTime(
            TimeZoneInfo.ConvertTimeFromUtc(utcNow, vilniusZone));

        if (await _priceReportsRepository.HasReportAsync(
            user.Id,
            itemId,
            reportDate,
            cancellationToken))
        {
            return new PriceReportResult(PriceReportOutcome.AlreadyReported);
        }

        var report = new PriceReport
        {
            ItemId = itemId,
            AppUserId = user.Id,
            ReportedPrice = dto.ReportedPrice,
            ReportedAtUtc = utcNow,
            ReportDate = reportDate
        };

        var added = await _priceReportsRepository.TryAddAsync(
            report,
            cancellationToken);

        if (!added)
            return new PriceReportResult(PriceReportOutcome.AlreadyReported);

        return new PriceReportResult(
            PriceReportOutcome.Created,
            report.Id);
    }

    public async Task<List<PriceReportDto>> GetRecentAsync(
    int itemId,
    CancellationToken cancellationToken)
    {
        var sinceUtc = DateTime.UtcNow.AddDays(-7);

        return await _priceReportsRepository.GetRecentAsync(
            itemId,
            sinceUtc,
            cancellationToken);
    }
}

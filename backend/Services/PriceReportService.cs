using System.Security.Claims;
using backend.DTOs;
using backend.Entities;
using backend.Enums;
using backend.Repositories;
using backend.Services.Interfaces;

namespace backend.Services;

public class PriceReportService : IPriceReportService
{
    public const decimal MaxReportedPrice = 1000m;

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

    public async Task<List<PriceReportDto>> GetRecentAsync(
        int itemId,
        int storeId,
        CancellationToken cancellationToken = default)
    {
        return await _priceReportsRepository.GetRecentAsync(
            itemId,
            storeId,
            cancellationToken);
    }

    public async Task<PriceReportResult> ReportAsync(
        ClaimsPrincipal principal,
        int itemId,
        CreatePriceReportDto dto,
        CancellationToken cancellationToken = default)
    {
        if (dto.ReportedPrice <= 0 || dto.ReportedPrice > MaxReportedPrice)
            return new PriceReportResult(PriceReportOutcome.InvalidPrice);

        if (!await _itemsRepository.ExistsAsync(itemId, dto.StoreId))
            return new PriceReportResult(PriceReportOutcome.ItemNotFound);

        var user = await _userService.GetOrCreateCurrentUserAsync(principal);
        var utcNow = DateTime.UtcNow;
        var vilniusZone = TimeZoneInfo.FindSystemTimeZoneById("Europe/Vilnius");
        var reportDate = DateOnly.FromDateTime(
            TimeZoneInfo.ConvertTimeFromUtc(utcNow, vilniusZone));

        if (await _priceReportsRepository.HasReportAsync(
            user.Id,
            itemId,
            dto.StoreId,
            reportDate,
            cancellationToken))
        {
            return new PriceReportResult(PriceReportOutcome.AlreadyReported);
        }

        var report = new PriceReport
        {
            ItemId = itemId,
            StoreId = dto.StoreId,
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
}

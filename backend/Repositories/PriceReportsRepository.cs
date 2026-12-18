using backend.Data;
using backend.DTOs;
using backend.Entities;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace backend.Repositories;

public class PriceReportsRepository : IPriceReportsRepository
{
    private const int RecentReportDays = 7;
    private readonly AppDbContext _context;

    public PriceReportsRepository(AppDbContext context)
    {
        _context = context;
    }

    public async Task<bool> HasReportAsync(
        int appUserId,
        int itemId,
        int storeId,
        DateOnly reportDate,
        CancellationToken cancellationToken)
    {
        return await _context.PriceReports.AnyAsync(report =>
            report.AppUserId == appUserId &&
            report.ItemId == itemId &&
            report.StoreId == storeId &&
            report.ReportDate == reportDate,
            cancellationToken);
    }

    public async Task<bool> TryAddAsync(
        PriceReport report,
        CancellationToken cancellationToken)
    {
        _context.PriceReports.Add(report);

        try
        {
            await _context.SaveChangesAsync(cancellationToken);
            return true;
        }
        catch (DbUpdateException exception)
            when (exception.InnerException is PostgresException postgresException &&
                  postgresException.SqlState == PostgresErrorCodes.UniqueViolation)
        {
            _context.Entry(report).State = EntityState.Detached;
            return false;
        }
    }

    public async Task<List<PriceReportDto>> GetRecentAsync(
        int itemId,
        int storeId,
        CancellationToken cancellationToken)
    {
        var sinceUtc = DateTime.UtcNow.AddDays(-RecentReportDays);

        return await _context.PriceReports
            .AsNoTracking()
            .Where(report =>
                report.ItemId == itemId &&
                report.StoreId == storeId &&
                report.ReportedAtUtc >= sinceUtc)
            .OrderByDescending(report => report.ReportedAtUtc)
            .Select(report => new PriceReportDto(
                report.ReportedAtUtc,
                report.ReportedPrice,
                report.StoreId))
            .ToListAsync(cancellationToken);
    }

    public async Task<Dictionary<(int ItemId, int StoreId), int>> CountRecentAsync(
        IReadOnlyCollection<(int ItemId, int StoreId)> itemStorePairs,
        CancellationToken cancellationToken)
    {
        var sinceUtc = DateTime.UtcNow.AddDays(-RecentReportDays);
        var itemIds = itemStorePairs.Select(pair => pair.ItemId).Distinct().ToList();
        var storeIds = itemStorePairs.Select(pair => pair.StoreId).Distinct().ToList();

        var reports = await _context.PriceReports
            .AsNoTracking()
            .Where(report =>
                itemIds.Contains(report.ItemId) &&
                storeIds.Contains(report.StoreId) &&
                report.ReportedAtUtc >= sinceUtc)
            .Select(group => new
            {
                group.ItemId,
                group.StoreId
            })
            .ToListAsync(cancellationToken);

        return reports
            .Where(report => itemStorePairs.Contains((report.ItemId, report.StoreId)))
            .GroupBy(report => (report.ItemId, report.StoreId))
            .ToDictionary(
                group => group.Key,
                group => group.Count());
    }

    public Task<Dictionary<(int ItemId, int StoreId), int>> CountRecentAsync(
        IReadOnlyCollection<Item> items,
        CancellationToken cancellationToken)
    {
        var itemStorePairs = items
            .SelectMany(item => item.Prices
                .Where(price => price.Store is not null)
                .Select(price => (item.Id, price.StoreId)))
            .Distinct()
            .ToList();

        return CountRecentAsync(itemStorePairs, cancellationToken);
    }

    public async Task<Dictionary<(int ItemId, int StoreId), int>> CountRecentForBasketAsync(
        Basket basket,
        CancellationToken cancellationToken)
    {
        var pairs = basket.Items
            .Select(item => (item.ItemId, item.StoreId ?? basket.StoreId))
            .Concat(basket.Alternatives.SelectMany(alternative =>
                alternative.Items.Select(item => (item.ItemId, alternative.StoreId))))
            .Distinct()
            .ToList();

        return await CountRecentAsync(pairs, cancellationToken);
    }
}

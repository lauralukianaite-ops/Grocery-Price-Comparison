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
        DateOnly reportDate,
        CancellationToken cancellationToken)
    {
        return await _context.PriceReports.AnyAsync(report =>
            report.AppUserId == appUserId &&
            report.ItemId == itemId &&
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
    DateTime sinceUtc,
    CancellationToken cancellationToken)
    {
        return await _context.PriceReports
            .AsNoTracking()
            .Where(report =>
                report.ItemId == itemId &&
                report.ReportedAtUtc >= sinceUtc)
            .OrderByDescending(report => report.ReportedAtUtc)
            .Select(report => new PriceReportDto(
                report.ReportedAtUtc,
                report.ReportedPrice))
            .ToListAsync(cancellationToken);
    }

    public async Task<Dictionary<int, int>> CountRecentAsync(
        IReadOnlyCollection<int> itemIds,
        CancellationToken cancellationToken)
    {
        var sinceUtc = DateTime.UtcNow.AddDays(-RecentReportDays);

        var counts = await _context.PriceReports
            .AsNoTracking()
            .Where(report =>
                itemIds.Contains(report.ItemId) &&
                report.ReportedAtUtc >= sinceUtc)
            .GroupBy(report => report.ItemId)
            .Select(group => new
            {
                ItemId = group.Key,
                Count = group.Count()
            })
            .ToListAsync(cancellationToken);

        return counts.ToDictionary(
            result => result.ItemId,
            result => result.Count);
    }

    public Task<Dictionary<int, int>> CountRecentForBasketAsync(
        Basket basket,
        CancellationToken cancellationToken)
    {
        var itemIds = basket.Items
            .Select(item => item.ItemId)
            .Distinct()
            .ToList();

        return CountRecentAsync(itemIds, cancellationToken);
    }
}

using backend.Data;
using backend.Entities;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace backend.Repositories;

public class PriceReportsRepository : IPriceReportsRepository
{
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

    public async Task<int> CountRecentAsync(
        int itemId,
        DateTime sinceUtc,
        CancellationToken cancellationToken)
    {
        return await _context.PriceReports.CountAsync(
            report =>
                report.ItemId == itemId &&
                report.ReportedAtUtc >= sinceUtc,
            cancellationToken);
    }
}

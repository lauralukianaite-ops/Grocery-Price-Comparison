using backend.DTOs;
using backend.Entities;

namespace backend.Repositories;

public interface IPriceReportsRepository
{
    Task<bool> HasReportAsync(
        int appUserId,
        int itemId,
        DateOnly reportDate,
        CancellationToken cancellationToken);

    Task<bool> TryAddAsync(
        PriceReport report,
        CancellationToken cancellationToken);

    Task<List<PriceReportDto>> GetRecentAsync(
        int itemId,
        DateTime sinceUtc,
        CancellationToken cancellationToken);

    Task<Dictionary<int, int>> CountRecentAsync(
        IReadOnlyCollection<int> itemIds,
        DateTime sinceUtc,
        CancellationToken cancellationToken);
}

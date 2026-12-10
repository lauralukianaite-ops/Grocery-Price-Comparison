using backend.DTOs;
using backend.Entities;

namespace backend.Repositories;

public interface IPriceReportsRepository
{
    Task<bool> HasReportAsync(
        int appUserId,
        int itemId,
        int storeId,
        DateOnly reportDate,
        CancellationToken cancellationToken);

    Task<bool> TryAddAsync(
        PriceReport report,
        CancellationToken cancellationToken);

    Task<List<PriceReportDto>> GetRecentAsync(
        int itemId,
        int storeId,
        CancellationToken cancellationToken);

    Task<Dictionary<(int ItemId, int StoreId), int>> CountRecentAsync(
        IReadOnlyCollection<(int ItemId, int StoreId)> itemStorePairs,
        CancellationToken cancellationToken);

    Task<Dictionary<(int ItemId, int StoreId), int>> CountRecentAsync(
        IReadOnlyCollection<Item> items,
        CancellationToken cancellationToken);

    Task<Dictionary<(int ItemId, int StoreId), int>> CountRecentForBasketAsync(
        Basket basket,
        CancellationToken cancellationToken);
}

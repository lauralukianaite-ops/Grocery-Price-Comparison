using backend.Entities;

namespace backend.Repositories;

public interface IItemsRepository
{
    Task<List<Item>>GetItemsWithPriceAndStoreAsync();
    Task<bool> ExistsAsync(int itemId);
    Task<bool> ExistsAsync(int itemId, int storeId);
    Task<List<Price>> GetPriceWithStoreByItemIdAsync(int itemId);
    Task<List<Item>> GetItemsWithRecentPricesAsync(
        IReadOnlyCollection<int> itemIds, DateTime since, CancellationToken cancellationToken);
    Task<List<Item>> GetItemsAsync();
    Task<List<Price>> GetNewestPricesWithStoreAndItemSinceAsync(DateTime since, List<int>? bannedIds = null);
}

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
    Task<HashSet<int>> GetExistingItemIdsAsync(int[] itemIds, CancellationToken cancellationToken);
    Task<List<Item>> GetItemNamesAsync(int[] itemIds, CancellationToken cancellationToken);
    Task<List<Price>> GetLatestOffersAsync(int[] itemIds, DateTime since, CancellationToken cancellationToken);
}

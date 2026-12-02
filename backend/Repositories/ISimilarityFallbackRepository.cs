using backend.Entities;

namespace backend.Repositories;

public interface ISimilarityFallbackRepository
{
    Task<List<Item>> FindSimilarityFallbackItemsAsync(string normalizedName, int limit, CancellationToken cancellationToken);
}

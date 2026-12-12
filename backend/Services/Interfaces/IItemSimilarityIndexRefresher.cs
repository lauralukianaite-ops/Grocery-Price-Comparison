using backend.DTOs;

namespace backend.Services.Interfaces;

public interface IItemSimilarityIndexRefresher
{
    SimilarityIndexStatusDto GetStatus();
    Task EnsureIndexReadyAsync(CancellationToken cancellationToken);
    Task RebuildIndexAsync(CancellationToken cancellationToken);
}

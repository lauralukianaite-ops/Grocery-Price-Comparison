namespace backend.Services.Interfaces;

public interface IItemSimilarityIndexRefresher
{
    Task EnsureIndexReadyAsync(CancellationToken cancellationToken);
    Task RebuildIndexAsync(CancellationToken cancellationToken);
}

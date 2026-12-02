namespace backend.Services.Interfaces;

public interface IItemSimilarityIndexRefresher
{
    Task RefreshAsync(CancellationToken cancellationToken, bool onlyIfMissing = false);
}

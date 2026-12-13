using backend.DTOs;
using backend.Enums;

namespace backend.Services.Interfaces;

public interface IItemSimilarityIndexRefresher
{
    SimilarityIndexStatusDto GetStatus();
    void SetStartupPhase(SimilarityIndexStartupPhase phase);
    Task EnsureIndexReadyAsync(CancellationToken cancellationToken);
    Task RebuildIndexAsync(CancellationToken cancellationToken);
}

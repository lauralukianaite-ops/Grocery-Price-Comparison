using backend.Entities;

namespace backend.Repositories;

public interface ISimilarityIndexRepository
{
    Task<List<Item>> LoadSnapshotAsync(
        Action<SimilarityIndexLoadProgress> reportProgress, CancellationToken cancellationToken);
}

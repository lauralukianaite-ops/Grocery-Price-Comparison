using backend.Entities;

namespace backend.Services.Interfaces;

public interface IItemSimilarityIndex
{
    bool IsReady { get; }
    List<SimilarItemMatch> Find(string query, double threshold);
    void BuildOrUpdateIndex(IEnumerable<Item> items, CancellationToken cancellationToken = default,
        Action<int>? reportProgress = null);
}

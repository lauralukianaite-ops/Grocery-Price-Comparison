using backend.Common;
using backend.Entities;
using backend.Services.Interfaces;

namespace backend.Services;

internal record PrecomputedItem(
    Item Item,
    string NormalizedName,
    HashSet<string> Trigrams
);

public class ItemSimilarityIndex : IItemSimilarityIndex
{
    private static readonly char[] Separators = { ' ', ',', '-' };

    private volatile IReadOnlyList<PrecomputedItem>? _indexedItems;

    public bool IsReady => _indexedItems is not null;

    public void BuildOrUpdateIndex(IEnumerable<Item> items, CancellationToken cancellationToken = default)
    {
        var newSnapshot = new List<PrecomputedItem>();
        foreach (var item in items)
        {
            cancellationToken.ThrowIfCancellationRequested();
            var normalized = TextSimilarity.Normalize(item.Name);
            var trigrams = TextSimilarity.ExtractTrigrams(normalized);
            newSnapshot.Add(new PrecomputedItem(item, normalized, trigrams));
        }

        cancellationToken.ThrowIfCancellationRequested();
        _indexedItems = newSnapshot;
    }

    public List<SimilarItemMatch> Find(string query, double threshold)
    {
        var currentItems = _indexedItems;
        var normalizedQuery = TextSimilarity.Normalize(query);

        if (string.IsNullOrEmpty(normalizedQuery) || currentItems is null || currentItems.Count == 0)
            return new List<SimilarItemMatch>();

        var queryTrigrams = TextSimilarity.ExtractTrigrams(normalizedQuery);
        var queryWords = normalizedQuery.Split(Separators, StringSplitOptions.RemoveEmptyEntries).Where(w => w.Length > 2).ToArray();

        var results = new List<SimilarItemMatch>();

        foreach(var precomputed in currentItems)
        {
            bool containsWord = queryWords.Any(w => precomputed.NormalizedName.Contains(w, StringComparison.Ordinal));
            double similarity = TextSimilarity.CalculateJaccard(queryTrigrams, precomputed.Trigrams);

            if((similarity>0 && similarity >= threshold) || containsWord)
            {
                results.Add(new SimilarItemMatch(precomputed.Item,similarity));
            }
        }
        return results.OrderByDescending(x => x.Score).ToList();
    }
};

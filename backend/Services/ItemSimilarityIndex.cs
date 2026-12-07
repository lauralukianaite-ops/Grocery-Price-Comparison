using backend.Common;
using backend.Entities;
using backend.Services.Interfaces;

namespace backend.Services;

public class ItemSimilarityIndex : IItemSimilarityIndex
{
    private static readonly char[] Separators = { ' ', ',', '-' };
    private volatile IndexSnapshot? _snapshot;

    private sealed record IndexedItem(Item Item, string NormalizedName, int TrigramCount);

    private sealed record IndexSnapshot(
        IReadOnlyList<IndexedItem> Items,
        IReadOnlyDictionary<string, List<int>> ItemsByTrigram);

    public bool IsReady => _snapshot is not null;

    public void BuildOrUpdateIndex(IEnumerable<Item> items, CancellationToken cancellationToken = default)
    {
        var indexedItems = new List<IndexedItem>();
        var itemsByTrigram = new Dictionary<string, List<int>>(StringComparer.Ordinal);
        foreach (var item in items)
        {
            cancellationToken.ThrowIfCancellationRequested();
            var normalized = TextSimilarity.Normalize(item.Name);
            var trigrams = TextSimilarity.ExtractTrigrams(normalized);
            var position = indexedItems.Count;
            indexedItems.Add(new IndexedItem(item, normalized, trigrams.Count));

            foreach (var trigram in trigrams)
            {
                if (!itemsByTrigram.TryGetValue(trigram, out var positions))
                {
                    positions = [];
                    itemsByTrigram.Add(trigram, positions);
                }

                positions.Add(position);
            }
        }

        cancellationToken.ThrowIfCancellationRequested();
        _snapshot = new IndexSnapshot(indexedItems, itemsByTrigram);
    }

    public List<SimilarItemMatch> Find(string query, double threshold)
    {
        var snapshot = _snapshot;
        if (snapshot is null || snapshot.Items.Count == 0)
            return [];

        var normalizedQuery = TextSimilarity.Normalize(query);
        var queryTrigrams = TextSimilarity.ExtractTrigrams(normalizedQuery);
        if (queryTrigrams.Count == 0)
            return [];

        // A substring match for a word of at least three characters also shares a trigram.
        var sharedCounts = new Dictionary<int, int>();
        foreach (var trigram in queryTrigrams)
        {
            if (!snapshot.ItemsByTrigram.TryGetValue(trigram, out var positions))
                continue;

            foreach (var position in positions)
                sharedCounts[position] = sharedCounts.GetValueOrDefault(position) + 1;
        }

        var queryWords = normalizedQuery.Split(Separators, StringSplitOptions.RemoveEmptyEntries)
            .Where(word => word.Length >= 3)
            .ToArray();
        var matches = new List<(int Position, double Score)>();
        foreach (var (position, sharedCount) in sharedCounts)
        {
            var item = snapshot.Items[position];
            var score = TextSimilarity.CalculateJaccard(queryTrigrams.Count, item.TrigramCount, sharedCount);
            if (score >= threshold || queryWords.Any(word => item.NormalizedName.Contains(word, StringComparison.Ordinal)))
                matches.Add((position, score));
        }

        return matches
            .OrderByDescending(match => match.Score)
            .ThenBy(match => match.Position)
            .Select(match => new SimilarItemMatch(snapshot.Items[match.Position].Item, match.Score))
            .ToList();
    }
}

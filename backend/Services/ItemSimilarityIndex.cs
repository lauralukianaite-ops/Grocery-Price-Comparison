using System.Buffers;
using backend.Common;
using backend.Entities;
using backend.Services.Interfaces;

namespace backend.Services;

public class ItemSimilarityIndex : IItemSimilarityIndex
{
    private const int ProgressInterval = 1000;
    private static readonly char[] Separators = { ' ', ',', '-' };
    private volatile IndexSnapshot? _snapshot;

    private sealed record IndexedItem(Item Item, string NormalizedName, int TrigramCount);

    private sealed record IndexSnapshot(
        IReadOnlyList<IndexedItem> Items,
        IReadOnlyDictionary<string, List<int>> ItemsByTrigram);

    public bool IsReady => _snapshot is not null;

    public void BuildOrUpdateIndex(IEnumerable<Item> items, CancellationToken cancellationToken = default,
        Action<int>? reportProgress = null)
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

            if (reportProgress is not null && indexedItems.Count % ProgressInterval == 0)
                reportProgress(indexedItems.Count);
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

        int[]? sharedCounts = null;
        try
        {
            // A substring match for a word of at least three characters also shares a trigram.
            foreach (var trigram in queryTrigrams)
            {
                if (!snapshot.ItemsByTrigram.TryGetValue(trigram, out var positions))
                    continue;

                if (sharedCounts is null)
                {
                    sharedCounts = ArrayPool<int>.Shared.Rent(snapshot.Items.Count);
                    Array.Clear(sharedCounts, 0, snapshot.Items.Count);
                }

                foreach (var position in positions)
                    sharedCounts[position]++;
            }

            return sharedCounts is null
                ? []
                : ScoreMatches(snapshot.Items, sharedCounts, normalizedQuery, queryTrigrams.Count, threshold);
        }
        finally
        {
            if (sharedCounts is not null)
                ArrayPool<int>.Shared.Return(sharedCounts);
        }
    }

    private static List<SimilarItemMatch> ScoreMatches(
        IReadOnlyList<IndexedItem> items, int[] sharedCounts, string normalizedQuery,
        int queryTrigramCount, double threshold)
    {
        var queryWords = normalizedQuery.Split(Separators, StringSplitOptions.RemoveEmptyEntries)
            .Where(word => word.Length >= 3)
            .ToArray();
        var matches = new List<(int Position, double Score)>();
        for (var position = 0; position < items.Count; position++)
        {
            var sharedCount = sharedCounts[position];
            if (sharedCount == 0)
                continue;

            var item = items[position];
            var score = TextSimilarity.CalculateJaccard(queryTrigramCount, item.TrigramCount, sharedCount);
            if (score >= threshold || ContainsQueryWord(item.NormalizedName, queryWords))
                matches.Add((position, score));
        }

        matches.Sort(static (left, right) =>
        {
            var scoreOrder = right.Score.CompareTo(left.Score);
            return scoreOrder != 0 ? scoreOrder : left.Position.CompareTo(right.Position);
        });

        var result = new List<SimilarItemMatch>(matches.Count);
        foreach (var (position, score) in matches)
            result.Add(new SimilarItemMatch(items[position].Item, score));

        return result;
    }

    private static bool ContainsQueryWord(string normalizedName, string[] words)
    {
        foreach (var word in words)
        {
            if (normalizedName.Contains(word, StringComparison.Ordinal))
                return true;
        }

        return false;
    }
}

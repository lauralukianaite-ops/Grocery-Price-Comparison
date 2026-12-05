using backend.Common;
using backend.DTOs;
using backend.Repositories;
using backend.Services.Interfaces;

namespace backend.Services;

public class ItemSimilarityService : IItemSimilarityService
{
    public const double DefaultThreshold = 0.3;
    private const int FallbackItemLimit = 50;
    private readonly IItemSimilarityIndex _similarityIndex;
    private readonly ISimilarityFallbackRepository _fallbackRepository;

    public ItemSimilarityService(IItemSimilarityIndex similarityIndex, ISimilarityFallbackRepository fallbackRepository)
    {
        _similarityIndex = similarityIndex ?? throw new ArgumentNullException(nameof(similarityIndex));
        _fallbackRepository = fallbackRepository ?? throw new ArgumentNullException(nameof(fallbackRepository));
    }

    public async Task<SimilarItemsResponseDto> GetSimilarItemsAsync(
        string itemName, double threshold = DefaultThreshold, CancellationToken cancellationToken = default)
    {
        if (threshold < 0 || threshold > 1)
            throw new ArgumentOutOfRangeException(nameof(threshold), "Threshold must be between 0 and 1.");

        if (string.IsNullOrWhiteSpace(itemName))
            throw new ArgumentException("Item name can't be empty.");

        var matches = _similarityIndex.IsReady
            ? _similarityIndex.Find(itemName, threshold)
            : await FindFallbackMatchesAsync(itemName, threshold, cancellationToken);

        var similarItems = matches.SelectMany(ToDtos).ToList();

        return new SimilarItemsResponseDto(
            BaseItemName: itemName,
            Threshold: threshold,
            SimilarItems: similarItems
        );
    }

    private async Task<List<SimilarItemMatch>> FindFallbackMatchesAsync(
        string itemName, double threshold, CancellationToken cancellationToken)
    {
        var normalizedQuery = TextSimilarity.Normalize(itemName);
        if (normalizedQuery.Length == 0)
            return [];

        var candidates = await _fallbackRepository.FindSimilarityFallbackItemsAsync(
            normalizedQuery, FallbackItemLimit, cancellationToken);
        var queryTrigrams = TextSimilarity.ExtractTrigrams(normalizedQuery);

        return candidates
            .Select(item =>
            {
                var nameTrigrams = TextSimilarity.ExtractTrigrams(TextSimilarity.Normalize(item.Name));
                var score = TextSimilarity.CalculateJaccard(queryTrigrams, nameTrigrams);
                return new SimilarItemMatch(item, score);
            })
            .Where(match => match.Score >= threshold)
            .OrderByDescending(match => match.Score)
            .ToList();
    }

    public double CalculateSimilarity(string firstName, string secondName)
    {
        if (string.IsNullOrWhiteSpace(firstName) || string.IsNullOrWhiteSpace(secondName))
            return 0.0;

        var normalisedFirst = TextSimilarity.Normalize(firstName);
        var normalisedSecond = TextSimilarity.Normalize(secondName);

        var trigramsFirst = TextSimilarity.ExtractTrigrams(normalisedFirst);
        var trigramsSecond = TextSimilarity.ExtractTrigrams(normalisedSecond);

        return TextSimilarity.CalculateJaccard(trigramsFirst,trigramsSecond);
    }

    public static IEnumerable<SimilarItemDto> ToDtos (SimilarItemMatch match)
    {
        var latestPricePerStore = match.Item.Prices
            .Where(p => p.Store != null)
            .GroupBy(p => p.Store!.Name)
            .Select(g => g.OrderByDescending(p => p.RecordedAt).First());
 
        foreach (var price in latestPricePerStore)
        {
            yield return new SimilarItemDto(
                Id: match.Item.Id,
                Name: match.Item.Name,
                Store: price.Store!.Name,
                Cost: (double)price.Cost,
                RetailCost: price.RetailCost,
                SimilarityScore: Math.Round(match.Score, 2)
            );
        }
    }
}

using backend.DTOs;

namespace backend.Services.Interfaces;

public interface IItemSimilarityService
{
    Task<SimilarItemsResponseDto> GetSimilarItemsAsync(
        string itemName, double threshold = ItemSimilarityService.DefaultThreshold, CancellationToken cancellationToken = default);
    double CalculateSimilarity(string firstName, string secondName);
}

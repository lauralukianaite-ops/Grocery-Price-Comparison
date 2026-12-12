namespace backend.DTOs;

public sealed record SimilarityIndexStatusDto(bool IsReady, string? Phase = null, int? EstimatedSecondsRemaining = null)
{
    internal const string UnavailableProblemType = "urn:pricebasket:basket-catalog-unavailable";
    internal const string UnavailableMessage = "Basket calculation is temporarily unavailable. Please try again.";
}

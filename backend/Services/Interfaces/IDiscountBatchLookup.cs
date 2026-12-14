using backend.DTOs;

namespace backend.Services.Interfaces;

public interface IDiscountBatchLookup
{
    Task<IReadOnlyDictionary<int, List<DiscountFlagResponseDto>>> GetDiscountFlagsAsync(
        IReadOnlyCollection<int> itemIds, CancellationToken cancellationToken);
}

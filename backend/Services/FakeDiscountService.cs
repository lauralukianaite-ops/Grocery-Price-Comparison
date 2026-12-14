using backend.DTOs;
using backend.Entities;
using backend.Enums;
using backend.Repositories;
using backend.Services.Interfaces;

namespace backend.Services;

public class FakeDiscountService : IFakeDiscountService, IDiscountBatchLookup
{
    private readonly IItemsRepository _itemsRepository;

    public FakeDiscountService(IItemsRepository itemsRepository)
    {
        _itemsRepository = itemsRepository;
    }

    public async Task<IReadOnlyDictionary<int, List<DiscountFlagResponseDto>>> GetDiscountFlagsAsync(
        IReadOnlyCollection<int> itemIds, CancellationToken cancellationToken)
    {
        var today = DateTime.UtcNow.Date;
        var since = today.AddDays(-DiscountHistoryPolicy.LookbackDays);
        var items = await _itemsRepository.GetItemsWithRecentPricesAsync(itemIds, since, cancellationToken);
        return items.ToDictionary(item => item.Id, item => FindDiscountFlags(item.Prices, today));
    }

    public async Task<List<DiscountFlagResponseDto>?> GetDiscountFlag(int itemId)
    {
        var itemExists = await _itemsRepository.ExistsAsync(itemId);
        if (!itemExists) return null;

        var prices = await _itemsRepository.GetPriceWithStoreByItemIdAsync(itemId);

        return FindDiscountFlags(prices, DateTime.UtcNow.Date);
    }

    public List<DiscountFlagResponseDto> FindDiscountFlags(List<Price> prices, DateTime today)
    {
        return prices
            .GroupBy(p => p.StoreId)
            .Select(g => EvaluateStore(ToDaily(g), today))
            .Where(flag => flag is not null)
            .ToList()!;
    }

    // takes a single store's records and gives one price per day, newest day first
    private List<Price> ToDaily(IEnumerable<Price> storePrices)
    {
        return storePrices
            .GroupBy(p => p.RecordedAt.Date)
            .Select(g => g.OrderByDescending(p => p.RecordedAt).ThenByDescending(p => p.Id).First())
            .OrderByDescending(p => p.RecordedAt.Date)
            .ToList();
    }

    private DiscountFlagResponseDto? EvaluateStore(List<Price> daily, DateTime today)
    {
        if (daily.Count == 0) return null; // daily is the full item cost history per store, including gaps

        var current = daily[0]; // last recorded price
        if ((today - current.RecordedAt.Date).TotalDays > DiscountHistoryPolicy.LatestPriceMaxAgeDays) return null;
        if (current.RetailCost is null || current.RetailCost <= current.Cost) return null; // discount not advertised

        // unbroken run of days ending today; a gap in the data ends the history we can use
        var history = daily
            .TakeWhile((p, i) => p.RecordedAt.Date == current.RecordedAt.Date.AddDays(-i))
            .ToList();

        // days the current discount has been running. deepening discounts are ok
        var retail = current.RetailCost.Value;
        var discountDays = history
            .TakeWhile(p => p.RetailCost == retail && p.Cost >= current.Cost)
            .Take(DiscountHistoryPolicy.LongRunningDiscountDays)
            .Count();

        // Prices before the current discount started.
        var baseline = history.Skip(discountDays).Take(DiscountHistoryPolicy.BaselineDays).ToList();

        DiscountVerdict verdict;
        decimal? typicalCost = null;

        if (discountDays >= DiscountHistoryPolicy.LongRunningDiscountDays) verdict = DiscountVerdict.False; // running this long, it's just the price
        else if (baseline.Any(p => p.Cost <= current.Cost)) verdict = DiscountVerdict.False; // was already this cheap before the discount
        else if (baseline.Count < DiscountHistoryPolicy.BaselineDays) return null; // not enough history to judge
        else
        {
            typicalCost = baseline.Min(p => p.Cost);
            verdict = typicalCost >= retail ? DiscountVerdict.Real : DiscountVerdict.Exaggerated;
        }

        return new DiscountFlagResponseDto(
            current.StoreId,
            current.Store!.Name,
            current.Cost,
            retail,
            typicalCost,
            verdict);
    }
}

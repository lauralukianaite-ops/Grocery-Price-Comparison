using backend.Repositories;
using backend.Services;
using backend.Authorization;
using backend.Services.Interfaces;
using backend.ValueObjects;
using backend.DTOs;
using backend.Enums;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace backend.Controllers;

[ApiController]
[Route("api/[controller]")]
public class ItemsController : ControllerBase
{
    private readonly IItemPriceHistoryService _itemPriceHistoryService;
    private readonly IItemSimilarityService _similarityService;
    private readonly IFakeDiscountService _fakeDiscountService;
    private readonly ICatalogService _catalogService;
    private readonly IPriceReportService _priceReportService;

    public ItemsController(
        IItemPriceHistoryService service,
        IItemSimilarityService similarityService,
        IFakeDiscountService fakeDiscountService,
        ICatalogService catalogService,
        IPriceReportService priceReportService)
    {
        _itemPriceHistoryService = service;
        _similarityService = similarityService;
        _fakeDiscountService = fakeDiscountService;
        _catalogService = catalogService;
        _priceReportService = priceReportService;
    }

    [HttpGet]
    public async Task<IActionResult> GetItems(
        [FromQuery] int page = 1,
        [FromQuery] int pageSize = 12,
        [FromQuery] string? query = null,
        [FromQuery] string? store = null,
        [FromQuery] string? sort = null,
        [FromQuery] string? ids = null,
        [FromQuery] string? storeIds = null,
        [FromQuery] decimal? minPrice = null,
        [FromQuery] decimal? maxPrice = null,
        [FromQuery] bool discountedOnly = false,
        CancellationToken cancellationToken = default)
    {
        if (!CatalogRequestParser.TryParseStoreIds(storeIds, out var selectedStoreIds))
        {
            return BadRequest("Store IDs must be positive integers.");
        }

        if (minPrice < 0 || maxPrice < 0 || minPrice > maxPrice)
        {
            return BadRequest("Use a non-negative price range with the minimum no greater than the maximum.");
        }

        var catalogQuery = new CatalogQuery(
            page,
            pageSize,
            query,
            store,
            CatalogRequestParser.ParseSort(sort, hasSearch: !string.IsNullOrWhiteSpace(query)),
            CatalogRequestParser.ParseItemIds(ids),
            StoreIds: selectedStoreIds,
            MinPrice: minPrice,
            MaxPrice: maxPrice,
            DiscountedOnly: discountedOnly);

        return Ok(await _catalogService.GetCatalogAsync(catalogQuery, cancellationToken));
    }

    [HttpGet("{itemId:int}/price-history")]
    public async Task<IActionResult> GetPriceHistory(int itemId)
    {
        var history = await _itemPriceHistoryService.GetPriceHistoryAsync(itemId);
        if (history is null) return NotFound();
        return Ok(history);
    }

    [HttpGet("search/{itemName}")]
    public async Task<IActionResult> GetSimilarItems(
        string itemName,
        [FromQuery] double threshold = ItemSimilarityService.DefaultThreshold,
        CancellationToken cancellationToken = default)
    {
        if (!double.IsFinite(threshold) || threshold is < 0 or > 1)
        {
            ModelState.AddModelError(nameof(threshold), "Threshold must be a finite number between 0 and 1.");
            return ValidationProblem(ModelState);
        }

        var similarItems = await _similarityService.GetSimilarItemsAsync(itemName, threshold, cancellationToken);
        return Ok(similarItems);
    }

    [HttpGet("{itemId:int}/discount-check")]
    public async Task<IActionResult> GetDiscountCheck(int itemId)
    {
        var check = await _fakeDiscountService.GetDiscountFlag(itemId);
        if (check is null) return NotFound();
        return Ok(check);
    }

    [HttpGet("discount-check")]
    public async Task<IActionResult> GetDiscountChecks(
        [FromQuery] int[] ids, [FromServices] IDiscountBatchLookup discountLookup, CancellationToken cancellationToken)
    {
        if (ids.Length is 0 or > CatalogService.MaximumPageSize || ids.Any(id => id <= 0))
            return BadRequest($"Provide between 1 and {CatalogService.MaximumPageSize} positive item IDs.");

        return Ok(await discountLookup.GetDiscountFlagsAsync(ids.Distinct().ToArray(), cancellationToken));
    }

    [HttpGet("stores")]
    public async Task<IActionResult> GetStores() =>
        Ok(await _catalogService.GetStoresAsync());

    [Authorize]
    [HttpPost("{itemId:int}/price-reports")]
    public async Task<IActionResult> ReportPrice(
        int itemId,
        [FromBody] CreatePriceReportDto dto,
        CancellationToken cancellationToken)
    {
        var result = await _priceReportService!.ReportAsync(
            User,
            itemId,
            dto,
            cancellationToken);

        return result.Outcome switch
        {
            PriceReportOutcome.Created =>
                StatusCode(201, new { result.ReportId }),

            PriceReportOutcome.InvalidPrice =>
                BadRequest($"Reported price must be greater than zero and no more than {PriceReportService.MaxReportedPrice:0.##} EUR."),

            PriceReportOutcome.ItemNotFound =>
                NotFound("Product not found."),

            PriceReportOutcome.AlreadyReported =>
                Conflict("You have already reported this product today."),

            _ => throw new InvalidOperationException(
                $"Unexpected price report outcome: {result.Outcome}.")
        };
    }

    [HttpPost("refresh-index")]
    [Authorize(Policy = SimilarityIndexAuthorization.Policy)]
    public async Task<IActionResult> RefreshIndex(
        [FromServices] IItemSimilarityIndexRefresher refresher, CancellationToken cancellationToken)
    {
        await refresher.RebuildIndexAsync(cancellationToken);
        return NoContent();
    }

    [HttpGet("{itemId:int}/stores/{storeId:int}/price-reports")]
    public async Task<IActionResult> GetPriceReports(
        int itemId,
        int storeId,
        CancellationToken cancellationToken)
    {
        var reports = await _priceReportService!.GetRecentAsync(
            itemId,
            storeId,
            cancellationToken);

        return Ok(reports);
    }
}

using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using backend.DTOs;
using backend.Entities;
using backend.Repositories;
using backend.Services;
using Moq;
using Xunit;

namespace backend.Tests;

public class ItemPriceHistoryServiceTests
{
    private readonly Mock<IItemsRepository> _items = new();

    [Fact]
    public async Task GetPriceHistoryAsync_TiedTimestamps_PreservesPricePairsInTimeThenIdOrder()
    {
        var store = new Store { Id = 2, Name = "Rimi" };
        var at = new DateTime(2026, 10, 2, 12, 0, 0, DateTimeKind.Utc);
        var earlier = at.AddDays(-1);
        _items.Setup(r => r.ExistsAsync(7)).ReturnsAsync(true);
        _items.Setup(r => r.GetPriceWithStoreByItemIdAsync(7)).ReturnsAsync(new List<Price>
        {
            new() { Id = 12, ItemId = 7, StoreId = 2, Store = store, RecordedAt = at, Cost = 1.49m },
            new() { Id = 13, ItemId = 7, StoreId = 2, Store = store, RecordedAt = earlier, Cost = 1.39m, RetailCost = 1.59m },
            new() { Id = 11, ItemId = 7, StoreId = 2, Store = store, RecordedAt = at, Cost = 1.29m, RetailCost = 1.49m }
        });

        var history = await new ItemPriceHistoryService(_items.Object).GetPriceHistoryAsync(7);

        Assert.Equal(new[]
        {
            new PricePointDto(2, "Rimi", 1.39m, 1.59m, earlier),
            new PricePointDto(2, "Rimi", 1.29m, 1.49m, at),
            new PricePointDto(2, "Rimi", 1.49m, null, at)
        }, history);
    }

    [Fact]
    public async Task GetPriceHistoryAsync_UnknownItem_ReturnsNullWithoutLoadingPrices()
    {
        _items.Setup(r => r.ExistsAsync(7)).ReturnsAsync(false);

        var history = await new ItemPriceHistoryService(_items.Object).GetPriceHistoryAsync(7);

        Assert.Null(history);
        _items.Verify(r => r.GetPriceWithStoreByItemIdAsync(It.IsAny<int>()), Times.Never);
    }
}

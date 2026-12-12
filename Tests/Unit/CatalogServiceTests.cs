using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using backend.Entities;
using backend.Enums;
using backend.Repositories;
using backend.Services;
using backend.ValueObjects;
using Moq;
using Xunit;

namespace backend.Tests;

public class CatalogServiceTests
{
    private readonly Mock<ICatalogRepository> _catalog = new();
    private readonly Mock<IStoresRepository> _stores = new();
    private readonly Mock<IPriceReportsRepository> _priceReports = new();
    private readonly CatalogService _service;

    public CatalogServiceTests()
    {
        _priceReports
            .Setup(repository => repository.CountRecentAsync(
                It.IsAny<IReadOnlyCollection<Item>>(),
                It.IsAny<CancellationToken>()))
            .ReturnsAsync(new Dictionary<(int ItemId, int StoreId), int>());

        _service = new CatalogService(
            _catalog.Object,
            _stores.Object,
            _priceReports.Object);
    }

    [Fact]
    public async Task GetCatalogAsync_OutOfRangePageAndPageSize_ClampsValuesBeforeCallingRepository()
    {
        using var request = new CancellationTokenSource();
        _catalog.Setup(r => r.GetCatalogPageAsync(It.IsAny<CatalogQuery>(), request.Token))
              .ReturnsAsync(new PageResult<Item>(new List<Item>(),0));

        var response = await _service.GetCatalogAsync(
            new CatalogQuery(0, 1000, null, null, CatalogSort.Name, null), request.Token);

        Assert.Equal(1, response.Page);
        Assert.Equal(100, response.PageSize);
        _catalog.Verify(r => r.GetCatalogPageAsync(
            It.Is<CatalogQuery>(q => q.Page == 1 && q.PageSize == 100), request.Token), Times.Once);
    }

    [Fact]
    public async Task GetCatalogAsync_MultipleStoresForSingleItem_MapsOffersOrderedByStoreName()
    {
        var iki = new Store { Id = 1, Name = "Iki" };
        var rimi = new Store { Id = 2, Name = "Rimi" };
        var item = new Item { Id = 1, Name = "Milk" };
        var prices = new List<Price>
        {
            new() { ItemId = 1, Item = item, StoreId = 2, Store = rimi, Cost = 2m, RecordedAt = DateTime.UtcNow },
            new() { ItemId = 1, Item = item, StoreId = 1, Store = iki, Cost = 1m, RecordedAt = DateTime.UtcNow }
        };

        item.Prices = prices;

        _catalog.Setup(r => r.GetCatalogPageAsync(It.IsAny<CatalogQuery>(), It.IsAny<CancellationToken>()))
              .ReturnsAsync(new PageResult<Item>([item], 1));

        var response = await _service.GetCatalogAsync(
            new CatalogQuery(1, 12, null, null, CatalogSort.Name, null));

        var dto = Assert.Single(response.Items);
        Assert.Equal(["Iki", "Rimi"], dto.Offers.Select(o => o.StoreName));
        Assert.Equal(1, response.TotalCount);
    }

    [Fact]
    public async Task GetCatalogAsync_AddsRecentPriceReportCount()
    {
        var iki = new Store { Id = 1, Name = "Iki" };
        var rimi = new Store { Id = 2, Name = "Rimi" };
        var item = new Item
        {
            Id = 7,
            Name = "Milk",
            Prices =
            [
                new Price
                {
                    ItemId = 7,
                    StoreId = iki.Id,
                    Store = iki,
                    Cost = 1m,
                    RecordedAt = DateTime.UtcNow
                },
                new Price
                {
                    ItemId = 7,
                    StoreId = rimi.Id,
                    Store = rimi,
                    Cost = 2m,
                    RecordedAt = DateTime.UtcNow
                }
            ]
        };

        _catalog.Setup(repository => repository.GetCatalogPageAsync(
                It.IsAny<CatalogQuery>(),
                It.IsAny<CancellationToken>()))
            .ReturnsAsync(new PageResult<Item>([item], 1));

        _priceReports.Setup(repository => repository.CountRecentAsync(
                It.Is<IReadOnlyCollection<Item>>(items =>
                    items.Any(catalogItem => catalogItem.Id == item.Id)),
                It.IsAny<CancellationToken>()))
            .ReturnsAsync(new Dictionary<(int ItemId, int StoreId), int>
            {
                [(item.Id, 1)] = 3,
                [(item.Id, 2)] = 5
            });

        var response = await _service.GetCatalogAsync(
            new CatalogQuery(1, 12, null, null, CatalogSort.Name, null));

        var dto = Assert.Single(response.Items);
        Assert.Equal(3, dto.PriceReportCount);
        Assert.Equal(3, dto.Offers.Single(offer => offer.StoreId == iki.Id).PriceReportCount);
        Assert.Equal(5, dto.Offers.Single(offer => offer.StoreId == rimi.Id).PriceReportCount);
    }

    [Fact]
    public async Task GetStoresAsync_ExistingStores_MapsEntitiesToDtos()
    {
        _stores.Setup(r => r.GetAllAsync())
               .ReturnsAsync([new Store { Id = 1, Name = "Iki" }]);

        var stores = await _service.GetStoresAsync();

        var dto = Assert.Single(stores);
        Assert.Equal(1, dto.Id);
        Assert.Equal("Iki", dto.Name);
    }
}

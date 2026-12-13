using System;
using System.Threading.Tasks;
using backend.Controllers;
using backend.Data;
using backend.DTOs;
using backend.Entities;
using backend.Repositories;
using backend.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace backend.Tests;

public class ItemsControllerTests
{
    private static readonly DateTime Today = DateTime.UtcNow.Date;

    [Theory]
    [InlineData(-1, 5)]
    [InlineData(0, -1)]
    [InlineData(10, 1)]
    public async Task GetItems_RejectsInvalidPriceRanges(int minPrice, int maxPrice)
    {
        var controller = new ItemsController(null!, null!, null!, null!, null!);

        var result = await controller.GetItems(minPrice: minPrice, maxPrice: maxPrice);

        Assert.IsType<BadRequestObjectResult>(result);
    }

    [Fact]
    public async Task GetItems_RejectsInvalidStoreIds()
    {
        var controller = new ItemsController(null!, null!, null!, null!, null!);

        var result = await controller.GetItems(storeIds: "invalid");

        Assert.IsType<BadRequestObjectResult>(result);
    }

    [Fact]
    public async Task GetItems_ReturnsRequestedPageWithLatestStoreOffer()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;

        await using var context = new AppDbContext(options);
        var store = new Store { Id = 1, Name = "Test store" };
        context.Items.AddRange(
            new Item { Id = 1, Name = "Apple" },
            new Item
            {
                Id = 2,
                Name = "Banana",
                Prices =
                [
                    new Price
                    {
                        Id = 1,
                        StoreId = store.Id,
                        Store = store,
                        Cost = 10.00m,
                        RecordedAt = Today.AddDays(-2)
                    },
                    new Price
                    {
                        Id = 2,
                        StoreId = store.Id,
                        Store = store,
                        Cost = 1.50m,
                        RecordedAt = Today.AddDays(-1)
                    }
                ]
            },
            new Item
            {
                Id = 3,
                Name = "Cherry",
                Prices =
                [
                    new Price
                    {
                        Id = 3,
                        StoreId = store.Id,
                        Store = store,
                        Cost = 2.00m,
                        RecordedAt = Today.AddDays(-1)
                    }
                ]
            });
        context.CatalogCurrentPrices.AddRange(
            new CatalogCurrentPrice
            {
                ItemId = 2,
                StoreId = store.Id,
                PriceId = 2,
                Cost = 1.50m,
                RecordedAt = Today.AddDays(-1)
            },
            new CatalogCurrentPrice
            {
                ItemId = 3,
                StoreId = store.Id,
                PriceId = 3,
                Cost = 2.00m,
                RecordedAt = Today.AddDays(-1)
            });
        await context.SaveChangesAsync();

        var catalogService = new CatalogService(
            new CatalogRepository(context),
            new StoresRepository(context),
            new PriceReportsRepository(context));

        var controller = new ItemsController(null!, null!, null!, catalogService, null!);

        var actionResult = await controller.GetItems(page: 2, pageSize: 1, sort: "price-high");

        var okResult = Assert.IsType<OkObjectResult>(actionResult);
        var response = Assert.IsType<PagedResponse<CatalogItemDto>>(okResult.Value);
        var item = Assert.Single(response.Items);
        var offer = Assert.Single(item.Offers);

        Assert.Equal(2, response.TotalCount);
        Assert.Equal(2, response.Page);
        Assert.Equal("Banana", item.Name);
        Assert.Equal(1.50m, offer.Cost);
    }
}


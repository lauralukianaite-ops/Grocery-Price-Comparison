using System;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Json;
using System.Text.Json;
using System.Threading.Tasks;
using backend.Controllers;
using backend.Data;
using backend.Entities;
using backend.Repositories;
using backend.Services;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Moq;
using Xunit;

namespace backend.Tests.Integration;

public class DiscountChecksEndpointTests
{
    [Fact]
    public async Task BatchChecksMatchSingleChecksAndDistinguishUnknownProducts()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Services.AddControllers().AddApplicationPart(typeof(ItemsController).Assembly);
        var databaseName = Guid.NewGuid().ToString();
        builder.Services.AddDbContext<AppDbContext>(options => options.UseInMemoryDatabase(databaseName));
        builder.Services.AddScoped<IItemsRepository, ItemsRepository>();
        builder.Services.AddScoped<IFakeDiscountService, FakeDiscountService>();
        builder.Services.AddScoped<IDiscountBatchLookup, FakeDiscountService>();
        builder.Services.AddSingleton(Mock.Of<IItemSimilarityService>());
        builder.Services.AddSingleton(Mock.Of<IItemPriceHistoryService>());
        builder.Services.AddSingleton(Mock.Of<ICatalogService>());
        builder.Services.AddSingleton(Mock.Of<IPriceReportService>());

        await using var app = builder.Build();
        app.MapControllers();
        await using (var scope = app.Services.CreateAsyncScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var today = DateTime.UtcNow.Date;
            db.Items.AddRange(new Item { Id = 1, Name = "Milk" }, new Item { Id = 2, Name = "Bread" });
            db.Stores.Add(new Store { Id = 1, Name = "Store" });
            db.Prices.AddRange(Enumerable.Range(0, 30).Select(day => new Price
            {
                ItemId = 1, StoreId = 1, Cost = 1, RetailCost = 2, RecordedAt = today.AddDays(-day),
            }));
            await db.SaveChangesAsync();
            db.Prices.Add(new Price { ItemId = 1, StoreId = 1, Cost = 0.75m, RetailCost = 2, RecordedAt = today });
            await db.SaveChangesAsync();
        }
        await app.StartAsync();

        using var client = new HttpClient(new HttpClientHandler { UseProxy = false }) { BaseAddress = new Uri(app.Urls.Single()) };
        var result = await client.GetFromJsonAsync<JsonElement>("/api/items/discount-check?ids=1&ids=2&ids=1&ids=99");
        var single = await client.GetFromJsonAsync<JsonElement>("/api/items/1/discount-check");
        using var invalid = await client.GetAsync("/api/items/discount-check?ids=0");

        var flag = Assert.Single(result.GetProperty("1").EnumerateArray());
        Assert.Equal(0.75m, flag.GetProperty("cost").GetDecimal());
        Assert.True(JsonElement.DeepEquals(single, result.GetProperty("1")));
        Assert.Empty(result.GetProperty("2").EnumerateArray());
        Assert.False(result.TryGetProperty("99", out _));
        Assert.Equal(HttpStatusCode.BadRequest, invalid.StatusCode);
    }
}

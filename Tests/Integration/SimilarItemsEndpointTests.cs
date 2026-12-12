using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Json;
using System.Threading.Tasks;
using backend.Controllers;
using backend.Services.Interfaces;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.DependencyInjection;
using Moq;
using Xunit;

namespace backend.Tests.Integration;

public class SimilarItemsEndpointTests
{
    [Theory]
    [InlineData("-0.1")]
    [InlineData("1.1")]
    [InlineData("NaN")]
    [InlineData("Infinity")]
    public async Task GetSimilarItems_InvalidThreshold_ReturnsValidationProblem(string threshold)
    {
        var similarityService = new Mock<IItemSimilarityService>(MockBehavior.Strict);
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Services.AddControllers().AddApplicationPart(typeof(ItemsController).Assembly);
        builder.Services.AddSingleton(similarityService.Object);
        builder.Services.AddSingleton(Mock.Of<IItemPriceHistoryService>());
        builder.Services.AddSingleton(Mock.Of<IFakeDiscountService>());
        builder.Services.AddSingleton(Mock.Of<ICatalogService>());
        builder.Services.AddSingleton(Mock.Of<IPriceReportService>());

        await using var app = builder.Build();
        app.MapControllers();
        await app.StartAsync();

        using var client = new HttpClient(new HttpClientHandler { UseProxy = false });
        using var response = await client.GetAsync($"{app.Urls.Single()}/api/items/search/pienas?threshold={threshold}");

        Assert.Equal(HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("application/problem+json", response.Content.Headers.ContentType?.MediaType);
        var problem = await response.Content.ReadFromJsonAsync<ValidationProblemDetails>();
        Assert.NotNull(problem);
        Assert.Equal(400, problem.Status);
        Assert.Equal("Threshold must be a finite number between 0 and 1.", Assert.Single(problem.Errors["threshold"]));
        similarityService.VerifyNoOtherCalls();
    }
}

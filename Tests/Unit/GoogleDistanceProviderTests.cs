using System;
using System.Net;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;
using backend.Exceptions;
using backend.Services;
using backend.Services.Interfaces;
using backend.ValueObjects;
using Microsoft.Extensions.Configuration;
using Xunit;

namespace backend.Tests;

public class GoogleDistanceProviderTests
{
    [Fact]
    public async Task MapsOutOfOrderElementsAndPreservesMissingRoads()
    {
        using var http = new HttpClient(new Handler((_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent("""
                [
                    {"originIndex":1,"destinationIndex":1,"condition":"ROUTE_EXISTS","distanceMeters":4200},
                    {"condition":"ROUTE_EXISTS","distanceMeters":2000},
                    {"destinationIndex":1,"condition":"ROUTE_NOT_FOUND"},
                    {"originIndex":1,"condition":"ROUTE_EXISTS","status":{}}
                ]
                """),
        })));
        var provider = new GoogleDistanceProvider(http, new ConfigurationBuilder().Build());
        var matrix = await provider.RoadDistancesKmAsync(
            [new(54.7, 25.3), new(54.8, 25.4)], [new(54.6, 25.2), new(54.9, 25.5)], CancellationToken.None);

        Assert.Equal(2, matrix[0, 0]);
        Assert.Null(matrix[0, 1]);
        Assert.Equal(0, matrix[1, 0]);
        Assert.Equal(4.2, matrix[1, 1]);
    }

    [Fact]
    public async Task RejectsAnOversizedMatrixBeforeCallingGoogle()
    {
        using var http = new HttpClient(new Handler((_, _) => throw new InvalidOperationException("Unexpected HTTP call")));
        var provider = new GoogleDistanceProvider(http, new ConfigurationBuilder().Build());
        await Assert.ThrowsAsync<DistanceUnavailableException>(() => provider.RoadDistancesKmAsync(
            [new(54.7, 25.3)], new RoadPoint[provider.MaximumElementsPerRequest + 1], CancellationToken.None));
    }

    [Theory]
    [InlineData("""[{"status":{"code":14},"condition":"ROUTE_MATRIX_ELEMENT_CONDITION_UNSPECIFIED"}]""")]
    [InlineData("[]")]
    public async Task RejectsAnUpstreamErrorOrIncompleteMatrix(string body)
    {
        using var http = new HttpClient(new Handler((_, _) => Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
        {
            Content = new StringContent(body)
        })));
        var provider = new GoogleDistanceProvider(http, new ConfigurationBuilder().Build());

        await Assert.ThrowsAsync<DistanceUnavailableException>(() => provider.RoadDistancesKmAsync(
            [new(54.7, 25.3)], [new(54.8, 25.4)], CancellationToken.None));
    }

    [Fact]
    public async Task CancelsTheUpstreamRequestWhenTheCallerDisconnects()
    {
        var started = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        using var http = new HttpClient(new Handler(async (_, token) =>
        {
            started.SetResult();
            await Task.Delay(Timeout.Infinite, token);
            throw new InvalidOperationException("Expected cancellation");
        }));
        using var caller = new CancellationTokenSource();
        var provider = new GoogleDistanceProvider(http, new ConfigurationBuilder().Build());
        var pending = provider.RoadDistancesKmAsync([new(54.7, 25.3)], [new(54.8, 25.4)], caller.Token);
        await started.Task.WaitAsync(TimeSpan.FromSeconds(5));

        caller.Cancel();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => pending);
    }

    private sealed class Handler(Func<HttpRequestMessage, CancellationToken, Task<HttpResponseMessage>> send) : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken) =>
            send(request, cancellationToken);
    }
}

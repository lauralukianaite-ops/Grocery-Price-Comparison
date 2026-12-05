using System;
using System.Threading;
using System.Threading.Tasks;
using backend.Services;
using backend.Services.Interfaces;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using Xunit;

namespace backend.Tests;

public class ItemSimilarityIndexWorkerTests
{
    [Fact]
    public async Task Startup_WaitsForListenerAndRetriesTransientFailure()
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(15));
        using var applicationStarted = new CancellationTokenSource();
        var lifetime = new Mock<IHostApplicationLifetime>();
        lifetime.SetupGet(host => host.ApplicationStarted).Returns(applicationStarted.Token);
        var refresher = new Mock<IItemSimilarityIndexRefresher>(MockBehavior.Strict);
        refresher.SetupSequence(service => service.EnsureIndexReadyAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException("Provider wrapped the timeout.", new TimeoutException()))
            .Returns(Task.CompletedTask);
        using var worker = new ItemSimilarityIndexWorker(
            lifetime.Object, refresher.Object, NullLogger<ItemSimilarityIndexWorker>.Instance);

        await worker.StartAsync(timeout.Token);
        refresher.Verify(service => service.EnsureIndexReadyAsync(It.IsAny<CancellationToken>()), Times.Never);
        applicationStarted.Cancel();
        await worker.ExecuteTask!.WaitAsync(timeout.Token);

        refresher.Verify(service => service.EnsureIndexReadyAsync(It.IsAny<CancellationToken>()), Times.Exactly(2));
    }
}

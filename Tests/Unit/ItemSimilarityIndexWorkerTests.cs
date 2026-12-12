using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using backend.Enums;
using backend.Services;
using backend.Services.Interfaces;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using Xunit;

namespace backend.Tests;

public class ItemSimilarityIndexWorkerTests
{
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task Startup_WaitsForListenerAndOnlyRetriesTransientFailure(bool transient)
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(15));
        using var applicationStarted = new CancellationTokenSource();
        var lifetime = new Mock<IHostApplicationLifetime>();
        lifetime.SetupGet(host => host.ApplicationStarted).Returns(applicationStarted.Token);
        var refresher = new Mock<IItemSimilarityIndexRefresher>(MockBehavior.Strict);
        var phases = new List<SimilarityIndexStartupPhase>();
        refresher.Setup(service => service.SetStartupPhase(It.IsAny<SimilarityIndexStartupPhase>()))
            .Callback<SimilarityIndexStartupPhase>(phases.Add);
        var failure = transient
            ? new InvalidOperationException("Provider wrapped the timeout.", new TimeoutException())
            : new InvalidOperationException("Could not load the catalog.");
        refresher.SetupSequence(service => service.EnsureIndexReadyAsync(It.IsAny<CancellationToken>()))
            .ThrowsAsync(failure)
            .Returns(Task.CompletedTask);
        using var worker = new ItemSimilarityIndexWorker(
            lifetime.Object, refresher.Object, NullLogger<ItemSimilarityIndexWorker>.Instance);

        await worker.StartAsync(timeout.Token);
        refresher.Verify(service => service.EnsureIndexReadyAsync(It.IsAny<CancellationToken>()), Times.Never);
        Assert.Equal(SimilarityIndexStartupPhase.Starting, Assert.Single(phases));
        applicationStarted.Cancel();
        await worker.ExecuteTask!.WaitAsync(timeout.Token);

        SimilarityIndexStartupPhase[] expectedPhases = transient
            ? [SimilarityIndexStartupPhase.Starting, SimilarityIndexStartupPhase.Retrying,
                SimilarityIndexStartupPhase.Starting, SimilarityIndexStartupPhase.Idle]
            : [SimilarityIndexStartupPhase.Starting, SimilarityIndexStartupPhase.Idle];
        Assert.Equal(expectedPhases, phases);
        refresher.Verify(service => service.EnsureIndexReadyAsync(It.IsAny<CancellationToken>()), Times.Exactly(transient ? 2 : 1));
    }
}

using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using backend.Entities;
using backend.Repositories;
using backend.Services;
using backend.Services.Interfaces;
using Microsoft.Extensions.DependencyInjection;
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
        refresher.SetupSequence(service => service.RefreshAsync(It.IsAny<CancellationToken>(), true))
            .ThrowsAsync(new InvalidOperationException("Provider wrapped the timeout.", new TimeoutException()))
            .Returns(Task.CompletedTask);
        using var worker = new ItemSimilarityIndexWorker(
            lifetime.Object, refresher.Object, NullLogger<ItemSimilarityIndexWorker>.Instance);

        await worker.StartAsync(timeout.Token);
        refresher.Verify(service => service.RefreshAsync(It.IsAny<CancellationToken>(), true), Times.Never);
        applicationStarted.Cancel();
        await worker.ExecuteTask!.WaitAsync(timeout.Token);

        refresher.Verify(service => service.RefreshAsync(It.IsAny<CancellationToken>(), true), Times.Exactly(2));
    }

    [Fact]
    public async Task ConcurrentRefreshes_ShareBuildAndKeepPreviousIndexUntilReady()
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        using var firstCaller = CancellationTokenSource.CreateLinkedTokenSource(timeout.Token);
        var lifetime = new Mock<IHostApplicationLifetime>();
        var loaded = new TaskCompletionSource<List<Item>>(TaskCreationOptions.RunContinuationsAsynchronously);
        var repository = new Mock<ISimilarityIndexRepository>(MockBehavior.Strict);
        repository.Setup(repo => repo.LoadSnapshotAsync(It.IsAny<Action<int, int>>(), It.IsAny<CancellationToken>()))
            .Returns((Action<int, int> _, CancellationToken token) => loaded.Task.WaitAsync(token));

        await using var services = new ServiceCollection().AddScoped(_ => repository.Object).BuildServiceProvider();
        var index = new ItemSimilarityIndex();
        index.BuildOrUpdateIndex([new Item { Id = 1, Name = "Pienas" }]);
        await using var refresher = new ItemSimilarityIndexRefresher(
            services.GetRequiredService<IServiceScopeFactory>(), lifetime.Object,
            index, NullLogger<ItemSimilarityIndexRefresher>.Instance);

        var first = refresher.RefreshAsync(firstCaller.Token);
        var second = refresher.RefreshAsync(timeout.Token);
        Assert.Equal(1, Assert.Single(index.Find("Pienas", 0.3)).Item.Id);

        firstCaller.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => first);
        Assert.False(second.IsCompleted);
        loaded.SetResult([new Item { Id = 2, Name = "Duona" }]);
        await second;

        Assert.Empty(index.Find("Pienas", 0.3));
        Assert.Equal(2, Assert.Single(index.Find("Duona", 0.3)).Item.Id);
        await refresher.RefreshAsync(timeout.Token, onlyIfMissing: true);
        repository.Verify(repo => repo.LoadSnapshotAsync(It.IsAny<Action<int, int>>(), It.IsAny<CancellationToken>()), Times.Once);

        repository.Setup(repo => repo.LoadSnapshotAsync(It.IsAny<Action<int, int>>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException());
        await Assert.ThrowsAsync<InvalidOperationException>(() => refresher.RefreshAsync(timeout.Token));
        Assert.Equal(2, Assert.Single(index.Find("Duona", 0.3)).Item.Id);
    }

    [Fact]
    public async Task ApplicationStopping_CancelsSharedBuildWithoutPublishingPartialIndex()
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        using var applicationStopping = new CancellationTokenSource();
        var lifetime = new Mock<IHostApplicationLifetime>();
        lifetime.SetupGet(host => host.ApplicationStopping).Returns(applicationStopping.Token);
        var entered = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var loaded = new TaskCompletionSource<List<Item>>(TaskCreationOptions.RunContinuationsAsynchronously);
        var repository = new Mock<ISimilarityIndexRepository>(MockBehavior.Strict);
        repository.Setup(repo => repo.LoadSnapshotAsync(It.IsAny<Action<int, int>>(), It.IsAny<CancellationToken>()))
            .Callback(() => entered.TrySetResult())
            .Returns((Action<int, int> _, CancellationToken token) => loaded.Task.WaitAsync(token));

        await using var services = new ServiceCollection().AddScoped(_ => repository.Object).BuildServiceProvider();
        var index = new ItemSimilarityIndex();
        await using var refresher = new ItemSimilarityIndexRefresher(
            services.GetRequiredService<IServiceScopeFactory>(), lifetime.Object,
            index, NullLogger<ItemSimilarityIndexRefresher>.Instance);

        var refresh = refresher.RefreshAsync(timeout.Token);
        await entered.Task.WaitAsync(timeout.Token);
        applicationStopping.Cancel();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => refresh);
        Assert.False(index.IsReady);
    }
}

using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using backend.Entities;
using backend.Enums;
using backend.Repositories;
using backend.Services;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;
using Moq;
using Xunit;

namespace backend.Tests;

public class ItemSimilarityIndexRefresherTests
{
    [Fact]
    public async Task ConcurrentRefreshes_ShareBuildAndKeepPreviousIndexUntilReady()
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        using var firstCaller = CancellationTokenSource.CreateLinkedTokenSource(timeout.Token);
        var lifetime = new Mock<IHostApplicationLifetime>();
        var loaded = new TaskCompletionSource<List<Item>>(TaskCreationOptions.RunContinuationsAsynchronously);
        var repository = new Mock<ISimilarityIndexRepository>(MockBehavior.Strict);
        repository.Setup(repo => repo.LoadSnapshotAsync(
                It.IsAny<Action<SimilarityIndexLoadProgress>>(), It.IsAny<CancellationToken>()))
            .Returns((Action<SimilarityIndexLoadProgress> _, CancellationToken token) => loaded.Task.WaitAsync(token));

        await using var services = new ServiceCollection().AddScoped(_ => repository.Object).BuildServiceProvider();
        var index = new ItemSimilarityIndex();
        index.BuildOrUpdateIndex([new Item { Id = 1, Name = "Pienas" }]);
        await using var refresher = new ItemSimilarityIndexRefresher(
            services.GetRequiredService<IServiceScopeFactory>(), lifetime.Object,
            index, NullLogger<ItemSimilarityIndexRefresher>.Instance);
        refresher.SetStartupPhase(SimilarityIndexStartupPhase.Retrying);

        var first = refresher.RebuildIndexAsync(firstCaller.Token);
        var second = refresher.RebuildIndexAsync(timeout.Token);
        Assert.True(refresher.GetStatus().IsReady);
        Assert.Null(refresher.GetStatus().Phase);
        Assert.Equal(1, Assert.Single(index.Find("Pienas", 0.3)).Item.Id);

        firstCaller.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => first);
        Assert.False(second.IsCompleted);
        loaded.SetResult([new Item { Id = 2, Name = "Duona" }]);
        await second;

        Assert.Empty(index.Find("Pienas", 0.3));
        Assert.Equal(2, Assert.Single(index.Find("Duona", 0.3)).Item.Id);
        await refresher.EnsureIndexReadyAsync(timeout.Token);
        repository.Verify(repo => repo.LoadSnapshotAsync(
            It.IsAny<Action<SimilarityIndexLoadProgress>>(), It.IsAny<CancellationToken>()), Times.Once);

        repository.Setup(repo => repo.LoadSnapshotAsync(
                It.IsAny<Action<SimilarityIndexLoadProgress>>(), It.IsAny<CancellationToken>()))
            .ThrowsAsync(new InvalidOperationException());
        await Assert.ThrowsAsync<InvalidOperationException>(() => refresher.RebuildIndexAsync(timeout.Token));
        Assert.Equal(2, Assert.Single(index.Find("Duona", 0.3)).Item.Id);
    }

    [Fact]
    public async Task FirstBuildReportsMeasuredProgressAndClearsItOnFailure()
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        var lifetime = new Mock<IHostApplicationLifetime>();
        var entered = new TaskCompletionSource<Action<SimilarityIndexLoadProgress>>(TaskCreationOptions.RunContinuationsAsynchronously);
        var loaded = new TaskCompletionSource<List<Item>>(TaskCreationOptions.RunContinuationsAsynchronously);
        var repository = new Mock<ISimilarityIndexRepository>(MockBehavior.Strict);
        repository.Setup(repo => repo.LoadSnapshotAsync(
                It.IsAny<Action<SimilarityIndexLoadProgress>>(), It.IsAny<CancellationToken>()))
            .Returns((Action<SimilarityIndexLoadProgress> report, CancellationToken token) =>
            {
                entered.SetResult(report);
                return loaded.Task.WaitAsync(token);
            });

        await using var services = new ServiceCollection().AddScoped(_ => repository.Object).BuildServiceProvider();
        await using var refresher = new ItemSimilarityIndexRefresher(
            services.GetRequiredService<IServiceScopeFactory>(), lifetime.Object,
            new ItemSimilarityIndex(), NullLogger<ItemSimilarityIndexRefresher>.Instance);

        refresher.SetStartupPhase(SimilarityIndexStartupPhase.Starting);
        Assert.Equal("starting", refresher.GetStatus().Phase);
        refresher.SetStartupPhase(SimilarityIndexStartupPhase.Retrying);
        var retrying = refresher.GetStatus();
        Assert.False(retrying.IsReady);
        Assert.Equal("retrying", retrying.Phase);
        Assert.Null(retrying.EstimatedSecondsRemaining);

        var refresh = refresher.EnsureIndexReadyAsync(timeout.Token);
        var reportProgress = await entered.Task.WaitAsync(timeout.Token);
        Assert.Equal("loading", refresher.GetStatus().Phase);
        Assert.Null(refresher.GetStatus().EstimatedSecondsRemaining);

        reportProgress(new SimilarityIndexLoadProgress(1000, 2000));
        var progress = refresher.GetStatus();
        Assert.False(progress.IsReady);
        Assert.True(progress.EstimatedSecondsRemaining > 0);

        loaded.SetException(new InvalidOperationException());
        await Assert.ThrowsAsync<InvalidOperationException>(() => refresh);
        Assert.Equal("retrying", refresher.GetStatus().Phase);
        refresher.SetStartupPhase(SimilarityIndexStartupPhase.Idle);
        Assert.False(refresher.GetStatus().IsReady);
        Assert.Null(refresher.GetStatus().Phase);
        Assert.Null(refresher.GetStatus().EstimatedSecondsRemaining);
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
        repository.Setup(repo => repo.LoadSnapshotAsync(
                It.IsAny<Action<SimilarityIndexLoadProgress>>(), It.IsAny<CancellationToken>()))
            .Callback(() => entered.TrySetResult())
            .Returns((Action<SimilarityIndexLoadProgress> _, CancellationToken token) => loaded.Task.WaitAsync(token));

        await using var services = new ServiceCollection().AddScoped(_ => repository.Object).BuildServiceProvider();
        var index = new ItemSimilarityIndex();
        await using var refresher = new ItemSimilarityIndexRefresher(
            services.GetRequiredService<IServiceScopeFactory>(), lifetime.Object,
            index, NullLogger<ItemSimilarityIndexRefresher>.Instance);

        var refresh = refresher.RebuildIndexAsync(timeout.Token);
        await entered.Task.WaitAsync(timeout.Token);
        applicationStopping.Cancel();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => refresh);
        Assert.False(index.IsReady);
    }
}

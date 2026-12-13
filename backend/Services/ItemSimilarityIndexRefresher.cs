using System.Diagnostics;
using backend.DTOs;
using backend.Entities;
using backend.Enums;
using backend.Repositories;
using backend.Services.Interfaces;

namespace backend.Services;

public sealed class ItemSimilarityIndexRefresher(
    IServiceScopeFactory scopeFactory,
    IHostApplicationLifetime applicationLifetime,
    IItemSimilarityIndex index,
    ILogger<ItemSimilarityIndexRefresher> logger) : IItemSimilarityIndexRefresher, IAsyncDisposable
{
    private readonly CancellationTokenSource _buildLifetime =
        CancellationTokenSource.CreateLinkedTokenSource(applicationLifetime.ApplicationStopping);
    private readonly object _buildLock = new();
    private Task? _activeBuild;
    private bool _disposed;
    private volatile BuildProgress? _progress;
    private volatile SimilarityIndexStartupPhase _startupPhase;

    private sealed record BuildProgress(string Phase, long StartedAt, int Processed = 0, int Total = 0);

    public SimilarityIndexStatusDto GetStatus()
    {
        var progress = _progress;
        if (index.IsReady) return new(true);
        if (progress is null)
        {
            var phase = _startupPhase switch
            {
                SimilarityIndexStartupPhase.Starting => "starting",
                SimilarityIndexStartupPhase.Retrying => "retrying",
                _ => null
            };
            return new(false, phase);
        }

        var elapsedSeconds = Stopwatch.GetElapsedTime(progress.StartedAt).TotalSeconds;
        return new(false, progress.Phase, EstimateRemainingSeconds(progress, elapsedSeconds));
    }

    public void SetStartupPhase(SimilarityIndexStartupPhase phase) => _startupPhase = phase;

    public Task EnsureIndexReadyAsync(CancellationToken cancellationToken) =>
        WaitForBuildAsync(skipIfReady: true, cancellationToken);

    public Task RebuildIndexAsync(CancellationToken cancellationToken) =>
        WaitForBuildAsync(skipIfReady: false, cancellationToken);

    private Task WaitForBuildAsync(bool skipIfReady, CancellationToken callerCancellationToken)
    {
        callerCancellationToken.ThrowIfCancellationRequested();
        lock (_buildLock)
        {
            ObjectDisposedException.ThrowIf(_disposed, this);
            var buildCancellationToken = _buildLifetime.Token;
            buildCancellationToken.ThrowIfCancellationRequested();
            if (skipIfReady && index.IsReady)
                return Task.CompletedTask;

            // The application owns the build, and each caller can cancel its own wait.
            if (_activeBuild is null || _activeBuild.IsCompleted)
                _activeBuild = Task.Run(() => BuildAndPublishAsync(buildCancellationToken), buildCancellationToken);

            return _activeBuild.WaitAsync(callerCancellationToken);
        }
    }

    public async ValueTask DisposeAsync()
    {
        Task? build;
        lock (_buildLock)
        {
            if (_disposed)
                return;

            _disposed = true;
            build = _activeBuild;
        }

        try
        {
            await _buildLifetime.CancelAsync();
            if (build is not null)
                await build.ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
        }
        finally
        {
            _buildLifetime.Dispose();
        }
    }

    private async Task BuildAndPublishAsync(CancellationToken cancellationToken)
    {
        var elapsed = Stopwatch.StartNew();
        try
        {
            var loading = new BuildProgress("loading", Stopwatch.GetTimestamp());
            _progress = loading;
            logger.LogInformation("Loading catalog for the similarity index.");
            var items = await LoadCatalogWithProgressAsync(loading, elapsed, cancellationToken);

            logger.LogInformation("Building similarity index for {ItemCount} items. Elapsed {ElapsedSeconds:F1} seconds.",
                items.Count, elapsed.Elapsed.TotalSeconds);
            var indexing = new BuildProgress("indexing", Stopwatch.GetTimestamp(), Total: items.Count);
            _progress = indexing;
            index.BuildOrUpdateIndex(items, cancellationToken, processed =>
                _progress = indexing with { Processed = processed });
            logger.LogInformation("Similarity index ready with {ItemCount} items after {ElapsedSeconds:F1} seconds.",
                items.Count, elapsed.Elapsed.TotalSeconds);
        }
        catch (Exception exception) when (!cancellationToken.IsCancellationRequested)
        {
            logger.LogError(exception, "Similarity index build failed after {ElapsedSeconds:F1} seconds.", elapsed.Elapsed.TotalSeconds);
            throw;
        }
        finally
        {
            _progress = null;
        }
    }

    private async Task<List<Item>> LoadCatalogWithProgressAsync(
        BuildProgress loading, Stopwatch elapsed, CancellationToken cancellationToken)
    {
        await using var scope = scopeFactory.CreateAsyncScope();
        var repository = scope.ServiceProvider.GetRequiredService<ISimilarityIndexRepository>();
        var load = repository.LoadSnapshotAsync(
            update => _progress = loading with { Processed = update.Loaded, Total = update.Total }, cancellationToken);

        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(5));
        while (!load.IsCompleted)
        {
            var tick = timer.WaitForNextTickAsync().AsTask();
            if (await Task.WhenAny(load, tick) == load)
                break;

            LogLoadProgress(_progress ?? loading, elapsed.Elapsed.TotalSeconds);
        }

        return await load;
    }

    private static int? EstimateRemainingSeconds(BuildProgress progress, double elapsedSeconds)
    {
        if (progress.Processed <= 0 || progress.Processed >= progress.Total) return null;

        var remaining = elapsedSeconds * (progress.Total - progress.Processed) / progress.Processed;
        return (int)Math.Clamp(Math.Ceiling(remaining), 1, int.MaxValue);
    }

    private void LogLoadProgress(BuildProgress progress, double elapsedSeconds)
    {
        if (EstimateRemainingSeconds(progress, elapsedSeconds) is int remainingSeconds)
        {
            logger.LogInformation("Loading similarity index catalog. {Loaded} / {Total} items, {ElapsedSeconds:F1} seconds elapsed, about {RemainingSeconds} seconds remaining.",
                progress.Processed, progress.Total, elapsedSeconds, remainingSeconds);
        }
        else
        {
            logger.LogInformation("Loading similarity index catalog. {Loaded} items loaded, {ElapsedSeconds:F1} seconds elapsed.",
                progress.Processed, elapsedSeconds);
        }
    }
}

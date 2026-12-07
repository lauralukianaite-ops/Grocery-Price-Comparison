using System.Diagnostics;
using backend.Entities;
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
            logger.LogInformation("Loading catalog for the similarity index.");
            var items = await LoadCatalogWithProgressAsync(elapsed, cancellationToken);

            logger.LogInformation("Building similarity index for {ItemCount} items. Elapsed {ElapsedSeconds:F1} seconds.",
                items.Count, elapsed.Elapsed.TotalSeconds);
            index.BuildOrUpdateIndex(items, cancellationToken);
            logger.LogInformation("Similarity index ready with {ItemCount} items after {ElapsedSeconds:F1} seconds.",
                items.Count, elapsed.Elapsed.TotalSeconds);
        }
        catch (Exception exception) when (!cancellationToken.IsCancellationRequested)
        {
            logger.LogError(exception, "Similarity index build failed after {ElapsedSeconds:F1} seconds.", elapsed.Elapsed.TotalSeconds);
            throw;
        }
    }

    private async Task<List<Item>> LoadCatalogWithProgressAsync(Stopwatch elapsed, CancellationToken cancellationToken)
    {
        await using var scope = scopeFactory.CreateAsyncScope();
        var repository = scope.ServiceProvider.GetRequiredService<ISimilarityIndexRepository>();
        SimilarityIndexLoadProgress? progress = null;
        var load = repository.LoadSnapshotAsync(
            update => Volatile.Write(ref progress, update), cancellationToken);

        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(5));
        while (!load.IsCompleted)
        {
            var tick = timer.WaitForNextTickAsync().AsTask();
            if (await Task.WhenAny(load, tick) == load)
                break;

            LogLoadProgress(Volatile.Read(ref progress), elapsed.Elapsed.TotalSeconds);
        }

        return await load;
    }

    private void LogLoadProgress(SimilarityIndexLoadProgress? progress, double elapsedSeconds)
    {
        if (progress is { Loaded: > 0 } && progress.Loaded < progress.Total)
        {
            var remainingSeconds = elapsedSeconds * (progress.Total - progress.Loaded) / progress.Loaded;
            logger.LogInformation("Loading similarity index catalog. {Loaded} / {Total} items, {ElapsedSeconds:F1} seconds elapsed, about {RemainingSeconds:F0} seconds remaining.",
                progress.Loaded, progress.Total, elapsedSeconds, remainingSeconds);
        }
        else
        {
            logger.LogInformation("Loading similarity index catalog. {Loaded} items loaded, {ElapsedSeconds:F1} seconds elapsed.",
                progress?.Loaded ?? 0, elapsedSeconds);
        }
    }
}

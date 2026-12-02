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
    private readonly CancellationTokenSource _shutdown =
        CancellationTokenSource.CreateLinkedTokenSource(applicationLifetime.ApplicationStopping);
    private readonly object _gate = new();
    private Task? _currentBuild;
    private bool _disposed;

    public Task RefreshAsync(CancellationToken cancellationToken, bool onlyIfMissing = false)
    {
        cancellationToken.ThrowIfCancellationRequested();
        lock (_gate)
        {
            ObjectDisposedException.ThrowIf(_disposed, this);
            _shutdown.Token.ThrowIfCancellationRequested();
            if (onlyIfMissing && index.IsReady)
                return Task.CompletedTask;

            // A request owns its wait. The shared build is owned by the application.
            if (_currentBuild is not { IsCompleted: false })
            {
                var buildToken = _shutdown.Token;
                _currentBuild = Task.Run(() => RebuildAsync(buildToken), buildToken);
            }

            return _currentBuild.WaitAsync(cancellationToken);
        }
    }

    public async ValueTask DisposeAsync()
    {
        Task? build;
        lock (_gate)
        {
            if (_disposed)
                return;

            _disposed = true;
            build = _currentBuild;
        }

        try
        {
            await _shutdown.CancelAsync();
            if (build is not null)
                await build.ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
        }
        finally
        {
            _shutdown.Dispose();
        }
    }

    private async Task RebuildAsync(CancellationToken cancellationToken)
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
        LoadProgress? progress = null;
        var load = repository.LoadSnapshotAsync(
            (loaded, total) => Volatile.Write(ref progress, new LoadProgress(loaded, total)), cancellationToken);

        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(5));
        while (!load.IsCompleted)
        {
            var tick = timer.WaitForNextTickAsync().AsTask();
            if (await Task.WhenAny(load, tick) == load)
                break;

            var current = Volatile.Read(ref progress);
            var elapsedSeconds = elapsed.Elapsed.TotalSeconds;
            if (current is { Loaded: > 0 } && current.Loaded < current.Total)
            {
                var remainingSeconds = elapsedSeconds * (current.Total - current.Loaded) / current.Loaded;
                logger.LogInformation("Loading similarity index catalog. {Loaded} / {Total} items, {ElapsedSeconds:F1} seconds elapsed, about {RemainingSeconds:F0} seconds remaining.",
                    current.Loaded, current.Total, elapsedSeconds, remainingSeconds);
            }
            else
            {
                logger.LogInformation("Loading similarity index catalog. {Loaded} items loaded, {ElapsedSeconds:F1} seconds elapsed.",
                    current?.Loaded ?? 0, elapsedSeconds);
            }
        }

        return await load;
    }

    private sealed record LoadProgress(int Loaded, int Total);
}

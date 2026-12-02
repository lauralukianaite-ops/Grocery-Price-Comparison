using System.Data.Common;
using backend.Services.Interfaces;

namespace backend.Services;

public sealed class ItemSimilarityIndexWorker(
    IHostApplicationLifetime applicationLifetime,
    IItemSimilarityIndexRefresher refresher,
    ILogger<ItemSimilarityIndexWorker> logger) : BackgroundService
{
    private const int InitialRetryDelaySeconds = 5;
    private const int MaximumRetryDelaySeconds = 60;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var started = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        using var registration = applicationLifetime.ApplicationStarted.Register(() => started.TrySetResult());

        try
        {
            await started.Task.WaitAsync(stoppingToken);
            var retryDelaySeconds = InitialRetryDelaySeconds;
            while (true)
            {
                try
                {
                    await refresher.RefreshAsync(stoppingToken, onlyIfMissing: true);
                    return;
                }
                catch (Exception exception) when (IsTransient(exception) && !stoppingToken.IsCancellationRequested)
                {
                    logger.LogWarning("Similarity index startup will retry in {RetryDelaySeconds} seconds.", retryDelaySeconds);
                    await Task.Delay(TimeSpan.FromSeconds(retryDelaySeconds), stoppingToken);
                    retryDelaySeconds = Math.Min(retryDelaySeconds * 2, MaximumRetryDelaySeconds);
                }
            }
        }
        catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested || applicationLifetime.ApplicationStopping.IsCancellationRequested)
        {
            // The host is shutting down.
        }
        catch (Exception)
        {
            logger.LogWarning("Similarity index startup stopped after a permanent failure. Search will use the database fallback until a successful refresh.");
        }
    }

    private static bool IsTransient(Exception exception)
    {
        for (Exception? cause = exception; cause is not null; cause = cause.InnerException)
        {
            if (cause is TimeoutException or DbException { IsTransient: true })
                return true;
        }

        return false;
    }
}

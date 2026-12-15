using backend.Data;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace scraper;

public class DatabaseRetryService(
    ILogger<DatabaseRetryService> logger) : IDatabaseRetryService
{
    private static readonly TimeSpan[] RetryDelays =
    [
        TimeSpan.FromSeconds(5),
        TimeSpan.FromSeconds(15),
        TimeSpan.FromSeconds(30)
    ];

    public async Task<(bool Success, T? Value)> ExecuteAsync<T>(
        Func<Task<T>> operation,
        string operationName,
        CancellationToken cancellationToken)
    {
        for (var attempt = 0; attempt <= RetryDelays.Length; attempt++)
        {
            try
            {
                return (true, await operation());
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch (Exception ex) when (IsTransientDatabaseException(ex))
            {
                if (attempt == RetryDelays.Length)
                {
                    logger.LogError(
                        ex,
                        "{OperationName} failed after 4 attempts; skipping this operation.",
                        operationName);
                    return (false, default);
                }

                var delay = RetryDelays[attempt];
                logger.LogWarning(
                    ex,
                    "{OperationName} attempt {Attempt} failed. Retrying in {DelaySeconds} seconds.",
                    operationName,
                    attempt + 1,
                    delay.TotalSeconds);

                await Task.Delay(delay, cancellationToken);
            }
        }

        return (false, default);
    }

    public async Task<bool> SaveChangesAsync(
        AppDbContext dbContext,
        CancellationToken cancellationToken)
    {
        for (var attempt = 0; attempt <= RetryDelays.Length; attempt++)
        {
            try
            {
                await dbContext.SaveChangesAsync(cancellationToken);
                return true;
            }
            catch (OperationCanceledException)
            {
                throw;
            }
            catch (Exception ex) when (IsTransientDatabaseException(ex))
            {
                if (attempt == RetryDelays.Length)
                {
                    logger.LogError(
                        ex,
                        "Database save failed after 4 attempts; skipping this batch.");
                    return false;
                }

                var delay = RetryDelays[attempt];
                logger.LogWarning(
                    ex,
                    "Database save attempt {Attempt} failed. Retrying in {DelaySeconds} seconds.",
                    attempt + 1,
                    delay.TotalSeconds);

                await Task.Delay(delay, cancellationToken);
            }
        }

        return false;
    }

    private static bool IsTransientDatabaseException(Exception exception)
    {
        for (var current = exception; current is not null; current = current.InnerException)
        {
            if (current is TimeoutException
                or NpgsqlException
                or DbUpdateException)
            {
                return true;
            }
        }

        return false;
    }
}

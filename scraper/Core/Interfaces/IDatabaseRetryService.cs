using backend.Data;

namespace scraper;

public interface IDatabaseRetryService
{
    Task<(bool Success, T? Value)> ExecuteAsync<T>(
        Func<Task<T>> operation,
        string operationName,
        CancellationToken cancellationToken);

    Task<bool> SaveChangesAsync(
        AppDbContext dbContext,
        CancellationToken cancellationToken);
}

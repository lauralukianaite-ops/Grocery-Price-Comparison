using System.Data;
using backend.Data;
using backend.Entities;
using Microsoft.EntityFrameworkCore;

namespace backend.Repositories;

public sealed class SimilarityIndexRepository(AppDbContext context) : ISimilarityIndexRepository
{
    private const int BatchSize = 1000;

    public async Task<List<Item>> LoadSnapshotAsync(
        Action<SimilarityIndexLoadProgress> reportProgress, CancellationToken cancellationToken)
    {
        // The scraper can commit between batches. Keep the count, items, and offers on one snapshot.
        await using var transaction = await context.Database.BeginTransactionAsync(IsolationLevel.RepeatableRead, cancellationToken);
        await context.Database.ExecuteSqlRawAsync("SET TRANSACTION READ ONLY", cancellationToken);
        var catalog = context.Items.AsNoTracking();
        var latestOffers = CatalogOffers.QueryLatestPerItemAndStore(context);
        var total = await catalog.CountAsync(cancellationToken);
        var items = new List<Item>(total);
        reportProgress(new SimilarityIndexLoadProgress(0, total));
        int? lastId = null;

        while (items.Count < total)
        {
            var next = lastId is int afterId ? catalog.Where(item => item.Id > afterId) : catalog;
            var batch = await next.OrderBy(item => item.Id).Take(BatchSize).ToListAsync(cancellationToken);
            if (batch.Count == 0)
                throw new InvalidOperationException("The similarity index catalog ended before the snapshot count was reached.");

            await CatalogOffers.PopulateLatestOffersAsync(batch, latestOffers, cancellationToken);
            items.AddRange(batch);
            lastId = batch[^1].Id;
            reportProgress(new SimilarityIndexLoadProgress(items.Count, total));
        }

        await transaction.CommitAsync(cancellationToken);
        return items;
    }
}

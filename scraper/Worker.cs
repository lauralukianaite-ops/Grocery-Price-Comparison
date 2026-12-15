using backend.Data;
using backend.Entities;
using Microsoft.EntityFrameworkCore;

namespace scraper;


public class Worker(ILogger<Worker> logger, 
    IEnumerable<IScraper> scrapers,
    IServiceScopeFactory scopeFactory,
    IHostApplicationLifetime hostApplicationLifetime,
    IDatabaseRetryService databaseRetry) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var startedAt = DateTime.UtcNow;
        var scrapeFailed = false;
        var failedSaves = 0;
        var count = 0;
        string? errorMessage = null;
        string? storeName = null;
        var storeStartedAt = startedAt;
        var countAtStoreStart = 0;
        var failedSavesAtStoreStart = 0;

        stoppingToken.ThrowIfCancellationRequested();

        var scraper = scrapers.FirstOrDefault();
        if (scraper == null)
        {
            Environment.ExitCode = 1;
            logger.LogError("No scraper is configured.");
            hostApplicationLifetime.StopApplication();
            return;
        }

        try
        {
            await scraper.InitializeAsync();

            // 1. creates scope for DB operations
            using var scope = scopeFactory.CreateScope();
            var dbContext = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            Store? store = null;

            await foreach (var scrapedItem in scraper.ScrapeProductsAsync(stoppingToken))
            {
                // 2. takes the store only when scraper.StoreName changes
                if (storeName != scraper.StoreName)
                {
                    // LastMile goes through several chains, so each chain gets its own run row.
                    if (storeName is not null)
                    {
                        await RecordRunAsync(BuildRun(storeName, storeStartedAt,
                            count - countAtStoreStart, failedSaves - failedSavesAtStoreStart, null));
                        storeStartedAt = DateTime.UtcNow;
                        countAtStoreStart = count;
                        failedSavesAtStoreStart = failedSaves;
                    }

                    storeName = scraper.StoreName;

                    var storeResult = await databaseRetry.ExecuteAsync(
                        () => dbContext.Stores.FirstOrDefaultAsync(
                            s => s.Name == scraper.StoreName,
                            stoppingToken),
                        "Store lookup",
                        stoppingToken);

                    if (!storeResult.Success)
                    {
                        failedSaves++;
                        Environment.ExitCode = 1;
                        errorMessage = "Store lookup failed";
                        hostApplicationLifetime.StopApplication();
                        return;
                    }

                    store = storeResult.Value;
                    if (store == null)
                    {
                        store = new Store { Name = scraper.StoreName };
                        dbContext.Stores.Add(store);

                        if (!await databaseRetry.SaveChangesAsync(dbContext, stoppingToken))
                        {
                            failedSaves++;
                            dbContext.ChangeTracker.Clear();
                            Environment.ExitCode = 1;
                            errorMessage = "Store could not be saved";
                            hostApplicationLifetime.StopApplication();
                            return;
                        }

                        dbContext.ChangeTracker.Clear();
                    }
                }

                count++;

                // 3. checks if the item exists in DB
                var itemResult = await databaseRetry.ExecuteAsync(
                    () => dbContext.Items.FirstOrDefaultAsync(
                        i => i.Name == scrapedItem.Name,
                        stoppingToken),
                    "Item lookup",
                    stoppingToken);

                if (!itemResult.Success)
                {
                    failedSaves++;
                    continue;
                }

                var existingItem = itemResult.Value;

                var scrapedPrice = scrapedItem.Prices.First();
                scrapedPrice.StoreId = store.Id;

                if (existingItem != null)
                {
                    scrapedPrice.ItemId = existingItem.Id;
                    dbContext.Prices.Add(scrapedPrice);
                }
                else
                {
                    dbContext.Items.Add(scrapedItem);
                }

                // saves after every 20 items
                if (count % 20 == 0)
                {
                    if (!await databaseRetry.SaveChangesAsync(dbContext, stoppingToken))
                    {
                        failedSaves++;
                        dbContext.ChangeTracker.Clear();
                    }
                    else
                    {
                        dbContext.ChangeTracker.Clear();
                    }
                }

                logger.LogInformation("[{Store}] {Title} | {Price} € (Retail: {RetailPrice} €)",
                    scraper.StoreName,
                    scrapedItem.Name,
                    scrapedPrice.Cost,
                    scrapedPrice.RetailCost ?? 0);
            }

            // saves any remaining items
            if (dbContext.ChangeTracker.Entries().Any())
            {
                if (!await databaseRetry.SaveChangesAsync(dbContext, stoppingToken))
                {
                    failedSaves++;
                    dbContext.ChangeTracker.Clear();
                }
                else
                {
                    dbContext.ChangeTracker.Clear();
                }
            }

            logger.LogInformation("{Store} found: {count}", scraper.StoreName, count);

            if (count == 0)
                errorMessage = "No items found";
        }
        catch (OperationCanceledException)
        {
            errorMessage = "Cancelled";
            logger.LogInformation("Scraping cancelled.");
        }
        catch (UnauthorizedAccessException ex)
        {
            scrapeFailed = true;
            errorMessage = $"Could not read scraper urls: {ex.Message}";
            logger.LogError(ex, "Scraper's urls could not be read, {Store}", scraper.StoreName);
        }
        catch (Exception ex)
        {
            scrapeFailed = true;
            errorMessage = ex.Message;
            logger.LogError(ex, "Error collecting data from, {Store}", scraper.StoreName);
        }
        finally
        {
            await RecordRunAsync(BuildRun(storeName ?? scraper.StoreName, storeStartedAt,
                count - countAtStoreStart, failedSaves - failedSavesAtStoreStart,
                errorMessage, scrapeFailed));
        }

        if (failedSaves > 0)
        {
            Environment.ExitCode = 1;
            logger.LogError("Database operations failed; scraper is exiting with code 1.");
        }

        if (scrapeFailed)
        {
            Environment.ExitCode = 1;
            logger.LogError("Scraping failed; scraper is exiting with code 1.");
        }

        hostApplicationLifetime.StopApplication();
    }

    private static ScrapeRun BuildRun(string store, DateTime startedAt, int items,
        int failedSaves, string? errorMessage, bool scrapeFailed = false) => new()
    {
        StoreName = store,
        StartedAt = startedAt,
        FinishedAt = DateTime.UtcNow,
        ItemsScraped = items,
        FailedSaves = failedSaves,
        Succeeded = !scrapeFailed && failedSaves == 0 && errorMessage is null,
        ErrorMessage = errorMessage is { Length: > 2000 } ? errorMessage[..2000] : errorMessage
    };

    // Saves one row per store and run so Grafana can show failed runs and items per store.
    private async Task RecordRunAsync(ScrapeRun run)
    {
        try
        {
            using var scope = scopeFactory.CreateScope();
            var dbContext = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            dbContext.ScrapeRuns.Add(run);

            if (!await databaseRetry.SaveChangesAsync(dbContext, CancellationToken.None))
                logger.LogError("Could not save the scrape run for {Store}.", run.StoreName);
        }
        catch (Exception ex)
        {
            logger.LogError(ex, "Could not save the scrape run for {Store}.", run.StoreName);
        }
    }
}

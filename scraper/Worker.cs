using backend.Data;
using backend.Entities;
using Microsoft.EntityFrameworkCore;

namespace scraper;


public class Worker(ILogger<Worker> logger, 
    IEnumerable<IScraper> scrapers,
    IServiceScopeFactory scopeFactory,
    IHostApplicationLifetime hostApplicationLifetime) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var scrapeFailed = false;

        // goes through all scrapers
        foreach (var scraper in scrapers)
        {
            stoppingToken.ThrowIfCancellationRequested();

            try
            {
                await scraper.InitializeAsync();

                // 1. creates scope for DB operations
                using var scope = scopeFactory.CreateScope();
                var dbContext = scope.ServiceProvider.GetRequiredService<AppDbContext>();

                int count = 0;
                await foreach (var scrapedItem in scraper.ScrapeProductsAsync(stoppingToken))
                {
                    count++;

                    // 2. takes active store from scraper
                    var store = await dbContext.Stores.FirstOrDefaultAsync(s => s.Name == scraper.StoreName, stoppingToken);
                    if (store == null)
                    {
                        store = new Store { Name = scraper.StoreName };
                        dbContext.Stores.Add(store);
                        if (!await SaveChangesWithRetryAsync(dbContext, stoppingToken))
                        {
                            scrapeFailed = true;
                            dbContext.ChangeTracker.Clear();
                            continue;
                        }
                    }

                    // 3. checks if the item exists in DB
                    var existingItem = await dbContext.Items
                        .FirstOrDefaultAsync(i => i.Name == scrapedItem.Name, stoppingToken);

                    var scrapedPrice = scrapedItem.Prices.First();
                    scrapedPrice.StoreId = store.Id;

                    if (existingItem != null)
                    {
                        // new price record added
                        scrapedPrice.ItemId = existingItem.Id;
                        dbContext.Prices.Add(scrapedPrice);
                    }
                    else
                    {
                        // if there is no such item, whole item gets added to DB
                        dbContext.Items.Add(scrapedItem);
                    }

                    // saves after every 20 items
                    if (count % 20 == 0)
                    {
                        if (await SaveChangesWithRetryAsync(dbContext, stoppingToken))
                        {
                            dbContext.ChangeTracker.Clear();
                        }
                        else
                        {
                            scrapeFailed = true;
                            dbContext.ChangeTracker.Clear();
                        }
                    }

                    logger.LogInformation("[{Store}] {Title} | {Price} € (Retail: {RetailPrice} €)",
                        scraper.StoreName,
                        scrapedItem.Name,
                        scrapedPrice.Cost,
                        scrapedPrice.RetailCost ?? 0);
                }

                // saves any remaining items (ex. scraper finds 21 items so 1 remains unsaved)
                if (!await SaveChangesWithRetryAsync(dbContext, stoppingToken))
                {
                    scrapeFailed = true;
                    dbContext.ChangeTracker.Clear();
                }

                logger.LogInformation("{Store} found: {count}", scraper.StoreName, count);
            }
            catch (OperationCanceledException)
            {
                scrapeFailed = true;
                logger.LogInformation("Scraping cancelled!.");
                break;
            }
            catch (UnauthorizedAccessException ex)
            {
                scrapeFailed = true;
                logger.LogError(ex, "Scraper's urls could not be read, {Store}", scraper.StoreName);
            }
            catch (Exception ex)
            {
                scrapeFailed = true;
                logger.LogError(ex, "Error collecting data from, {Store}", scraper.StoreName);
            }
        }

        if (scrapeFailed)
        {
            Environment.ExitCode = 1;
            logger.LogError("One or more stores failed; scraper is exiting with code 1.");
        }

        hostApplicationLifetime.StopApplication();
    }

    private async Task<bool> SaveChangesWithRetryAsync(
        AppDbContext dbContext,
        CancellationToken cancellationToken)
    {
        var retryDelaysInSeconds = new[] { 5, 15, 30 };
        var maxAttempts = retryDelaysInSeconds.Length + 1;

        for (var attempt = 1; attempt <= maxAttempts; attempt++)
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
            catch (Exception ex)
            {
                if (attempt == maxAttempts)
                {
                    logger.LogError(
                        ex,
                        "Database save failed after {AttemptCount} attempts; skipping this batch.",
                        maxAttempts);
                    return false;
                }

                var delayInSeconds = retryDelaysInSeconds[attempt - 1];
                logger.LogWarning(
                    ex,
                    "Database save attempt {Attempt} failed. Retrying in {DelaySeconds} seconds.",
                    attempt,
                    delayInSeconds);

                await Task.Delay(TimeSpan.FromSeconds(delayInSeconds), cancellationToken);
            }
        }

        return false;
    }
}

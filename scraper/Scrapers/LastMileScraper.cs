using System.Runtime.CompilerServices;
using System.Text.Json;
using backend.Entities;
using Microsoft.Playwright;

namespace scraper;

public class LastMileScraper : IScraper
{
    private readonly IStoreConfigLoader _configLoader;
    private readonly ILogger<LastMileScraper> _logger;
    private readonly string _configFilePath;

    public string StoreName { get; private set;} = string.Empty;
    private Dictionary<string, List<string>> AllStores = new();

    // constructor opens and reads all of the "LastMileStores.json" provided store information
    public LastMileScraper(IStoreConfigLoader configLoader,
                            ILogger<LastMileScraper> logger,
                            string configFilePath = "Data/LastMileStores.json")
    {
        _configLoader = configLoader;
        _logger = logger;
        _configFilePath = configFilePath;
    }

    public async IAsyncEnumerable<Item> ScrapeProductsAsync(
        [EnumeratorCancellation] CancellationToken cancellationToken = default)
    {
        // 1. runs Playwright with anti-detection arguments
        using var playwright = await Playwright.CreateAsync();
        await using var browser = await playwright.Chromium.LaunchAsync(new() 
        { 
            Headless = false,
            Args = new[] 
            { 
                "--disable-blink-features=AutomationControlled",
                "--start-maximized" 
            }
        });
        var page = await browser.NewPageAsync();
        await page.AddInitScriptAsync("Object.defineProperty(navigator, 'webdriver', {get: () => undefined})");

        Random rand = new Random();
        foreach(var storeEntry in AllStores)
        {
            StoreName = storeEntry.Key;
            var urls = storeEntry.Value;

            foreach(string url in urls)
            {
                await Task.Delay(rand.Next(1000, 2500), cancellationToken);

                // 2. before opening the url, wait for the products response
                var responseTask = page.WaitForResponseAsync(r => r.Url.Contains("frontend-products"));
                try
                {
                    await page.GotoAsync(url, new() { WaitUntil = WaitUntilState.DOMContentLoaded });
                }
                catch (OperationCanceledException)
                {
                    throw;
                }
                catch (Exception ex) when (ex is TimeoutException or PlaywrightException)
                {
                    _logger.LogWarning(ex, "Browser request failed for {Url}; moving to the next category", url);
                    continue;
                }
                
                // 3. scrapes starting page items
                IResponse response;
                try
                {
                    response = await responseTask;
                }
                catch (OperationCanceledException)
                {
                    throw;
                }
                catch (Exception ex) when (ex is TimeoutException or PlaywrightException)
                {
                    _logger.LogWarning(ex, "Browser request failed while waiting for products from {Url}; moving to the next category", url);
                    continue;
                }

                if (response.Status != 200)
                {
                    _logger.LogWarning("Products request for {Url} returned HTTP {Status}; moving to the next category", url, response.Status);
                    continue;
                }

                foreach (var item in await ExtractItemsAsync(response))
                {
                    yield return item;
                }

                while (true)
                {
                    // accepts cookies
                    try
                    {
                        var acceptButton = page.Locator("button:has-text('Priimti visus')");
                        
                        // waits until the button is visable
                        await acceptButton.WaitForAsync(new() { State = WaitForSelectorState.Visible, Timeout = 5000 });
                        
                        // clicks it
                        await acceptButton.ClickAsync();
                    }
                    catch
                    {
                        // if there was no cookies request
                    }

                    // 4. locates the "Rodyti daugiau" button by its visible text
                    var loadMoreButton = page.Locator("button:has-text('Rodyti daugiau')");

                    // breaks if button is not visible
                    if (!await loadMoreButton.IsVisibleAsync())
                    {
                        break;
                    }

                    // 5. before pressing the button, says that "frontend-products" is expected
                    var nextResponseTask = page.WaitForResponseAsync(r => r.Url.Contains("frontend-products"));

                    // 6. presses the button
                    try
                    {
                        await loadMoreButton.ClickAsync();
                    }
                    catch (OperationCanceledException)
                    {
                        throw;
                    }
                    catch (Exception ex) when (ex is TimeoutException or PlaywrightException)
                    {
                        _logger.LogWarning(ex, "Browser request failed while clicking load more for {Url}; moving to the next category", url);
                        break;
                    }

                    // 7. waits for the response and scrapes it
                    IResponse nextResponse;
                    try
                    {
                        nextResponse = await nextResponseTask;
                    }
                    catch (OperationCanceledException)
                    {
                        throw;
                    }
                    catch (Exception ex) when (ex is TimeoutException or PlaywrightException)
                    {
                        _logger.LogWarning(ex, "Browser request failed while loading more products from {Url}; moving to the next category", url);
                        break;
                    }

                    if (nextResponse.Status != 200)
                    {
                        _logger.LogWarning("Loading more products from {Url} returned HTTP {Status}; moving to the next category", url, nextResponse.Status);
                        break;
                    }

                    var newItems = await ExtractItemsAsync(nextResponse);

                    // 8. breaks if no products were found
                    if (newItems.Count == 0)
                    {
                        break;
                    }
                    // 9. sends found products to worker
                    foreach (var item in newItems)
                    {
                        yield return item;
                    }

                    await Task.Delay(rand.Next(1000, 2500), cancellationToken);
                }
                await Task.Delay(rand.Next(1500, 3500), cancellationToken);
            }
        }
    }

    private async Task<List<Item>> ExtractItemsAsync(IResponse response)
    {
        var json = await response.JsonAsync();

        // 1. checks if json is null and does it have any products
        if (json is null 
            || !json.Value.TryGetProperty("products", out var productsProp) // takes all of the products
            || productsProp.ValueKind != JsonValueKind.Array)
        {
            return new List<Item>();
        }
            
        // 2. goes trhough the products and puts them to a list
        return productsProp.EnumerateArray().Select(p =>
        {
            var fp = p.GetProperty("frontEndProduct");
            var prc = fp.GetProperty("prc");

            // cost without discounts
            decimal regularPrice = prc.GetProperty("p").GetDecimal();
            // cost with the highest discount
            decimal? promoPrice = prc.GetNullableDecimal("l") ?? prc.GetNullableDecimal("s");

            // 3. creates the item
            return new Item
            {
                Name = fp.GetProperty("name").GetProperty("lt").GetString()!,
                Prices = new List<Price>
                {
                    new Price
                    {
                        Cost = promoPrice ?? regularPrice,
                        RetailCost = promoPrice != null ? regularPrice : null,
                        RecordedAt = DateTime.UtcNow
                    }
                }
            };
        }).ToList();
    }

    public async Task InitializeAsync()
    {
        AllStores = await _configLoader.LoadStoresAsync(_configFilePath);
        StoreName = AllStores.First().Key;
    }
}
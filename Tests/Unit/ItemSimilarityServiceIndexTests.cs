using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using backend.Data;
using backend.Entities;
using backend.Repositories;
using backend.Services;
using Microsoft.EntityFrameworkCore;
using Moq;
using Xunit;

namespace backend.Tests;

public class ItemSimilarityServiceIndexIntegrationTests
{
    private readonly Mock<ISimilarityFallbackRepository> _fallbackMock = new(MockBehavior.Strict);

    private static Item MakeItem(int id, string name, params (string store, decimal cost, int daysAgo)[] prices) =>
        new Item
        {
            Id = id,
            Name = name,
            Prices = prices.Select(p => new Price
            {
                Cost = p.cost,
                RecordedAt = DateTime.Now.AddDays(-p.daysAgo),
                Store = new Store { Name = p.store }
            }).ToList()
        };

    private ItemSimilarityService CreateLoadedService(params Item[] items)
    {
        var index = new ItemSimilarityIndex();
        index.BuildOrUpdateIndex(items);
        return new ItemSimilarityService(index, _fallbackMock.Object);
    }

    [Fact]
    public async Task GetSimilarItemsAsync_LowThresholdWithMilkQuery_ReturnsMilkVariantsAndExcludesBread()
    {
        var service = CreateLoadedService(
            MakeItem(2, "Pienas 2.5% (500ml)", ("Maxima", 1.29m, 0)),
            MakeItem(3, "Skystas Pienas 2.5% 1L", ("Iki", 1.49m, 0)),
            MakeItem(4, "Duona šviesi", ("Rimi", 1.00m, 0)),
            MakeItem(5, "Pienas 3.5% 1l", ("Barbora", 1.59m, 0)));

        var response = await service.GetSimilarItemsAsync("Pienas", 0.1);

        Assert.Contains(response.SimilarItems, r => r.Id == 2);
        Assert.Contains(response.SimilarItems, r => r.Id == 3);
        Assert.Contains(response.SimilarItems, r => r.Id == 5);
        Assert.DoesNotContain(response.SimilarItems, r => r.Id == 4);
    }

    [Fact]
    public async Task GetSimilarItemsAsync_HighThresholdWithTransposedWords_ReturnsNearDuplicatesAndExcludesUnrelated()
    {
        var service = CreateLoadedService(
            MakeItem(1, "Prancūziškas česnakinis batonas", ("Maxima", 2.00m, 0)),
            MakeItem(2, "Batonas prancūziškas česnakinis", ("Iki", 2.10m, 0)),
            MakeItem(3, "Samsung ultra hd max pro phone", ("Lidl", 999.00m, 0)));

        var response = await service.GetSimilarItemsAsync("Prancuziskas cesnakinis batonas", 0.8);

        Assert.Contains(response.SimilarItems, r => r.Id == 1);
        Assert.Contains(response.SimilarItems, r => r.Id == 2);
        Assert.DoesNotContain(response.SimilarItems, r => r.Id == 3);
    }

    [Fact]
    public async Task GetSimilarItemsAsync_MultipleHistoricalPricesPerStore_ReturnsLatestPricePerStore()
    {
        var service = CreateLoadedService(
            MakeItem(1, "Apelsinų sultys 100%",
                ("Barbora", 0.99m, 10), ("Barbora", 2.49m, 0),
                ("Iki", 2.99m, 5), ("Iki", 2.59m, 10)));

        var response = await service.GetSimilarItemsAsync("Apelsinų sultys", 0.1);
        var results = response.SimilarItems;

        Assert.Equal(2, results.Count);
        Assert.Equal(2.49, results.First(r => r.Store == "Barbora").Cost);
        Assert.Equal(2.99, results.First(r => r.Store == "Iki").Cost);
    }

    [Fact]
    public async Task GetSimilarItemsAsync_ExactAndPartialMatches_ReturnsBestMatchFirstWithScoreOfOne()
    {
        var service = CreateLoadedService(
            MakeItem(1, "Pienas 2.5% 1l dvaro", ("Maxima", 1.0m, 0)),
            MakeItem(2, "Pienas", ("Iki", 1.0m, 0)));

        var response = await service.GetSimilarItemsAsync("Pienas", 0.1);

        Assert.Equal(2, response.SimilarItems.First().Id);
        Assert.Equal(1.0, response.SimilarItems.First().SimilarityScore);
    }

    [Fact]
    public async Task GetSimilarItemsAsync_QueryWithoutDiacritics_MatchesLithuanianCharacters()
    {
        var service = CreateLoadedService(
            MakeItem(1, "Šviežia varškė 9%", ("Maxima", 1.5m, 0)));

        var response = await service.GetSimilarItemsAsync("sviezia varske", 0.3);

        Assert.Single(response.SimilarItems);
    }

    [Fact]
    public async Task GetSimilarItemsAsync_IndexStillLoading_ReturnsCatalogMatchesWithLatestOffers()
    {
        await using var context = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString()).Options);
        var store = new Store { Id = 1, Name = "Iki" };
        var today = new DateTime(2026, 12, 1, 0, 0, 0, DateTimeKind.Utc);
        context.Items.AddRange(
            new Item
            {
                Id = 1, Name = "Šviežia varškė",
                Prices =
                [
                    new Price { Store = store, Cost = 1.1m, RecordedAt = today.AddDays(-1) },
                    new Price { Store = store, Cost = 2m, RecordedAt = today }
                ]
            },
            new Item { Id = 2, Name = "Šviežia varškė be kainos" },
            new Item { Id = 3, Name = "Duona", Prices = [new Price { Store = store, Cost = 3m }] },
            new Item { Id = 4, Name = "A Šviežia varškė iš ūkio", Prices = [new Price { Store = store, Cost = 4m }] });
        await context.SaveChangesAsync();

        var repository = new CatalogRepository(context);
        var service = new ItemSimilarityService(new ItemSimilarityIndex(), repository);
        var response = await service.GetSimilarItemsAsync("SVIEZIA varske", 0.3);

        Assert.Equal([1, 4], response.SimilarItems.Select(item => item.Id));
        var match = response.SimilarItems[0];
        Assert.Equal(1, match.Id);
        Assert.Equal("Iki", match.Store);
        Assert.Equal(2, match.Cost);

        var exactOnly = await service.GetSimilarItemsAsync("SVIEZIA varske", threshold: 1.0);
        Assert.Equal(1, Assert.Single(exactOnly.SimilarItems).Id);

        var firstCandidate = await repository.FindSimilarityFallbackItemsAsync("sviezia varske", 1, CancellationToken.None);
        Assert.Equal(1, Assert.Single(firstCandidate).Id);
    }

    [Fact]
    public async Task GetSimilarItemsAsync_ReadyEmptyIndex_DoesNotUseFallback()
    {
        var service = CreateLoadedService();
        var response = await service.GetSimilarItemsAsync("Pienas", 0.1);
        Assert.Empty(response.SimilarItems);
    }

    [Fact]
    public async Task GetSimilarItemsAsync_EmptyQueryName_ThrowsArgumentException()
    {
        var service = CreateLoadedService(
            MakeItem(1, "Ananasas", ("Maxima", 1.0m, 0)));

        await Assert.ThrowsAsync<ArgumentException>(() => service.GetSimilarItemsAsync("", 0.4));
    }
}

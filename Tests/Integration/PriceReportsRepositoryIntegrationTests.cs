using System;
using System.Threading;
using System.Threading.Tasks;
using backend.Data;
using backend.Entities;
using backend.Repositories;
using Microsoft.EntityFrameworkCore;
using Xunit;

namespace backend.Tests.Integration;

public class PriceReportsRepositoryIntegrationTests
{
    [Fact]
    public async Task CountRecentAsync_OnlyIncludesLastSevenDays()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        await using var context = new AppDbContext(options);

        context.Items.Add(new Item { Id = 1, Name = "Milk" });
        context.Stores.Add(new Store { Id = 2, Name = "Test store" });
        context.AppUsers.Add(new AppUser
        {
            Id = 1,
            Auth0Id = "test|1",
            Email = "test@example.com"
        });

        context.PriceReports.AddRange(
            new PriceReport
            {
                ItemId = 1,
                StoreId = 2,
                AppUserId = 1,
                ReportedPrice = 1m,
                ReportedAtUtc = DateTime.UtcNow.AddDays(-6),
                ReportDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(-6))
            },
            new PriceReport
            {
                ItemId = 1,
                StoreId = 2,
                AppUserId = 1,
                ReportedPrice = 2m,
                ReportedAtUtc = DateTime.UtcNow.AddDays(-8),
                ReportDate = DateOnly.FromDateTime(DateTime.UtcNow.AddDays(-8))
            });
        await context.SaveChangesAsync();

        var repository = new PriceReportsRepository(context);
        var counts = await repository.CountRecentAsync(
            [(1, 2)],
            CancellationToken.None);

        Assert.Equal(1, counts[(1, 2)]);
    }

    [Fact]
    public async Task CountRecentForBasketAsync_IncludesMainAndAlternativeStoreItems()
    {
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        await using var context = new AppDbContext(options);

        context.Items.AddRange(
            new Item { Id = 1, Name = "Milk" },
            new Item { Id = 2, Name = "Bread" });
        context.Stores.AddRange(
            new Store { Id = 10, Name = "Main" },
            new Store { Id = 20, Name = "Alternative" });
        context.AppUsers.Add(new AppUser
        {
            Id = 1,
            Auth0Id = "test|basket",
            Email = "basket@example.com"
        });

        var now = DateTime.UtcNow;
        context.PriceReports.AddRange(
            new PriceReport
            {
                ItemId = 1,
                StoreId = 10,
                AppUserId = 1,
                ReportedPrice = 1m,
                ReportedAtUtc = now,
                ReportDate = DateOnly.FromDateTime(now)
            },
            new PriceReport
            {
                ItemId = 1,
                StoreId = 20,
                AppUserId = 1,
                ReportedPrice = 2m,
                ReportedAtUtc = now,
                ReportDate = DateOnly.FromDateTime(now)
            },
            new PriceReport
            {
                ItemId = 2,
                StoreId = 20,
                AppUserId = 1,
                ReportedPrice = 3m,
                ReportedAtUtc = now,
                ReportDate = DateOnly.FromDateTime(now)
            });
        await context.SaveChangesAsync();

        var basket = new Basket
        {
            StoreId = 10,
            Items =
            [
                new BasketItem { ItemId = 1 },
                new BasketItem { ItemId = 2 }
            ],
            Alternatives =
            [
                new AlternativeBasket
                {
                    StoreId = 20,
                    Items =
                    [
                        new AlternativeBasketItem { ItemId = 1 },
                        new AlternativeBasketItem { ItemId = 2 }
                    ]
                }
            ]
        };

        var repository = new PriceReportsRepository(context);
        var counts = await repository.CountRecentForBasketAsync(
            basket,
            CancellationToken.None);

        Assert.Equal(1, counts[(1, 10)]);
        Assert.Equal(1, counts[(1, 20)]);
        Assert.Equal(1, counts[(2, 20)]);
        Assert.False(counts.ContainsKey((2, 10)));
    }
}

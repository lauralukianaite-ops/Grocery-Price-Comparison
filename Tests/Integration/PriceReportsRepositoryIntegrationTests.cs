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
}

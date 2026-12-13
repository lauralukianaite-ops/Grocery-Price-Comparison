using System;
using System.Threading;
using System.Threading.Tasks;
using backend.Data;
using backend.Entities;
using backend.Enums;
using backend.Repositories;
using backend.Services;
using backend.ValueObjects;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Npgsql;
using Xunit;

namespace backend.Tests.Integration;

public sealed class CatalogCurrentPricesTests
{
    private const string ConnectionStringVariable = "GROCERY_TEST_POSTGRES";

    [PostgresFact]
    public async Task CatalogBackfillsCurrentPricesAndFollowsHistoryChanges()
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(60));
        var token = timeout.Token;
        var connectionString = new NpgsqlConnectionStringBuilder(
            Environment.GetEnvironmentVariable(ConnectionStringVariable));
        var schema = $"catalog_current_prices_{Guid.NewGuid():N}";
        await using var admin = new NpgsqlConnection(connectionString.ConnectionString);
        await admin.OpenAsync(token);
        await using var createSchema = new NpgsqlCommand($"CREATE SCHEMA {schema}", admin);
        await createSchema.ExecuteNonQueryAsync(token);

        try
        {
            connectionString.SearchPath = schema;
            var options = new DbContextOptionsBuilder<AppDbContext>()
                .UseNpgsql(connectionString.ConnectionString, postgres =>
                    postgres.MigrationsHistoryTable("__EFMigrationsHistory", schema))
                .Options;
            await using var context = new AppDbContext(options);
            await context.GetService<IMigrator>().MigrateAsync("20261206180727_AddSavedBaskets", token);

            var store = new Store { Name = "Market A" };
            var otherStore = new Store { Name = "Market B" };
            var item = new Item { Name = "Milk" };
            var recordedAt = new DateTime(2026, 12, 1, 0, 0, 0, DateTimeKind.Utc);
            var previous = new Price { Item = item, Store = store, Cost = 2m, RecordedAt = recordedAt };
            var current = new Price { Item = item, Store = store, Cost = 1.5m, RetailCost = 2m, RecordedAt = recordedAt };
            context.AddRange(otherStore, previous);
            await context.SaveChangesAsync(token);
            context.Prices.Add(current);
            await context.SaveChangesAsync(token);
            await context.Database.MigrateAsync(token);

            var catalog = new CatalogService(
                new CatalogRepository(context),
                new StoresRepository(context),
                new PriceReportsRepository(context));
            var query = new CatalogQuery(1, 12, null, null, CatalogSort.DiscountHigh, null);
            var offer = Assert.Single(Assert.Single((await catalog.GetCatalogAsync(query)).Items).Offers);
            Assert.Equal(1.5m, offer.Cost);
            Assert.Equal("Market A", offer.StoreName);

            var newest = new Price
            {
                Item = item, Store = store, Cost = 1.25m, RecordedAt = recordedAt.AddDays(1)
            };
            context.Prices.Add(newest);
            await context.SaveChangesAsync(token);
            var page = await catalog.GetCatalogAsync(query with { MaxPrice = 1.25m });
            Assert.Equal(1, page.TotalCount);
            Assert.Equal(1.25m, Assert.Single(Assert.Single(page.Items).Offers).Cost);

            newest.Store = otherStore;
            await context.SaveChangesAsync(token);
            var offers = Assert.Single((await catalog.GetCatalogAsync(query)).Items).Offers;
            Assert.Equal(2, offers.Count);
            Assert.Equal(1.5m, offers[0].Cost);
            Assert.Equal(1.25m, offers[1].Cost);

            context.Prices.RemoveRange(current, newest);
            await context.SaveChangesAsync(token);
            var remaining = Assert.Single(Assert.Single((await catalog.GetCatalogAsync(query)).Items).Offers);
            Assert.Equal(2m, remaining.Cost);
            Assert.Equal("Market A", remaining.StoreName);

            await using var otherWriter = new AppDbContext(options);
            await otherWriter.Database.OpenConnectionAsync(token);
            await using (var transaction = await context.Database.BeginTransactionAsync(token))
            {
                context.Prices.Add(new Price
                {
                    ItemId = item.Id, StoreId = store.Id, Cost = 1m, RecordedAt = recordedAt.AddDays(3)
                });
                await context.SaveChangesAsync(token);
                otherWriter.Prices.Add(new Price
                {
                    ItemId = item.Id, StoreId = store.Id, Cost = 1.75m, RecordedAt = recordedAt.AddDays(2)
                });

                var concurrentWrite = otherWriter.SaveChangesAsync(token);
                await transaction.CommitAsync(token);
                await concurrentWrite;
            }

            var latest = Assert.Single(Assert.Single((await catalog.GetCatalogAsync(query)).Items).Offers);
            Assert.Equal(1m, latest.Cost);

            await context.Database.ExecuteSqlRawAsync("""TRUNCATE "Prices";""", token);
            var empty = await catalog.GetCatalogAsync(query, token);
            Assert.Empty(empty.Items);
            Assert.Equal(0, empty.TotalCount);

            await context.GetService<IMigrator>().MigrateAsync("20261206180727_AddSavedBaskets", token);
            Assert.DoesNotContain("20261207192841_AddCatalogCurrentPrices",
                await context.Database.GetAppliedMigrationsAsync(token));
        }
        finally
        {
            await using var dropSchema = new NpgsqlCommand($"DROP SCHEMA {schema} CASCADE", admin);
            await dropSchema.ExecuteNonQueryAsync();
        }
    }

    private sealed class PostgresFactAttribute : FactAttribute
    {
        public PostgresFactAttribute()
        {
            if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable(ConnectionStringVariable)))
                Skip = $"Set {ConnectionStringVariable} to a disposable PostgreSQL database to run this test.";
        }
    }
}

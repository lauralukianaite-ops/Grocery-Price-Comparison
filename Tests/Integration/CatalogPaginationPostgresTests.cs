using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using backend.Data;
using backend.Enums;
using backend.Repositories;
using backend.ValueObjects;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using Xunit;

namespace backend.Tests.Integration;

public sealed class CatalogPaginationPostgresTests
{
    private const string ConnectionStringVariable = "GROCERY_TEST_POSTGRES";

    [PostgresFact]
    public async Task CatalogPage_SortsAndFiltersUsingLatestOffersBeforePagination()
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(30));
        var cancellationToken = timeout.Token;
        var connectionString = new NpgsqlConnectionStringBuilder(
            Environment.GetEnvironmentVariable(ConnectionStringVariable));
        var schema = $"grocery_catalog_test_{Guid.NewGuid():N}";
        await using var admin = new NpgsqlConnection(connectionString.ConnectionString);
        await admin.OpenAsync(cancellationToken);
        await using var createSchema = new NpgsqlCommand($"CREATE SCHEMA {schema}", admin);
        await createSchema.ExecuteNonQueryAsync(cancellationToken);

        try
        {
            connectionString.SearchPath = schema;
            await using var context = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>()
                .UseNpgsql(connectionString.ConnectionString).Options);
            await context.Database.MigrateAsync(cancellationToken);
            await context.Database.ExecuteSqlRawAsync("""
                INSERT INTO "Stores" ("Id", "Name") VALUES (1, 'Iki'), (2, 'Rimi');
                INSERT INTO "Items" ("Id", "Name") VALUES (1, 'Bananas'), (2, 'Citrina'), (3, 'Duona'), (4, 'Ananasas');
                INSERT INTO "Prices" ("Id", "ItemId", "StoreId", "Cost", "RetailCost", "RecordedAt") VALUES
                    (1, 1, 1, 0.90, 8.00, '2026-01-01T00:00:00Z'),
                    (2, 1, 1, 2.00, 4.00, '2026-01-02T00:00:00Z'),
                    (3, 1, 1, 3.00, 4.00, '2026-01-02T00:00:00Z'),
                    (4, 1, 2, 1.00, NULL, '2026-01-02T00:00:00Z'),
                    (5, 2, 1, 3.50, 7.00, '2026-01-02T00:00:00Z'),
                    (6, 3, 2, 1.00, NULL, '2026-01-02T00:00:00Z');
                """, cancellationToken);

            var repository = new CatalogRepository(context);
            var query = new CatalogQuery(2, 1, null, " iKi ", CatalogSort.DiscountHigh, null,
                StoreIds: [1, 2], MinPrice: 3m, MaxPrice: 4m, DiscountedOnly: true);
            var result = await repository.GetCatalogPageAsync(query, cancellationToken);
            Assert.Equal(2, result.TotalCount);
            var banana = Assert.Single(result.Items);
            Assert.Equal(1, banana.Id);
            Assert.Equal(3, Assert.Single(banana.Prices).Id);

            var alphabetical = await repository.GetCatalogPageAsync(query with
            {
                Page = 1,
                PageSize = 10,
                Sort = CatalogSort.Name,
                MinPrice = null,
                MaxPrice = null,
                DiscountedOnly = false
            }, cancellationToken);
            Assert.Equal(2, alphabetical.TotalCount);
            Assert.Equal([1, 2], alphabetical.Items.Select(item => item.Id));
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

using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using backend.Data;
using backend.Repositories;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Storage;
using Npgsql;
using Xunit;

namespace backend.Tests.Integration;

public sealed class SimilarityIndexSnapshotTests
{
    private const string ConnectionStringVariable = "GROCERY_TEST_POSTGRES";

    [PostgresFact]
    public async Task LoadSnapshotAsync_ConcurrentScraperCommitIsVisibleOnlyInTheNextBuild()
    {
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(30));
        var token = timeout.Token;
        var connectionString = new NpgsqlConnectionStringBuilder(Environment.GetEnvironmentVariable(ConnectionStringVariable));
        var schema = $"grocery_index_test_{Guid.NewGuid():N}";
        await using var admin = new NpgsqlConnection(connectionString.ConnectionString);
        await admin.OpenAsync(token);
        await using var createSchema = new NpgsqlCommand($"CREATE SCHEMA {schema}", admin);
        await createSchema.ExecuteNonQueryAsync(token);

        try
        {
            connectionString.SearchPath = schema;
            await using var writer = new NpgsqlConnection(connectionString.ConnectionString);
            await writer.OpenAsync(token);
            await using var seed = new NpgsqlCommand("""
                CREATE TABLE "Items" ("Id" integer PRIMARY KEY, "Name" text NOT NULL);
                CREATE TABLE "Stores" ("Id" integer PRIMARY KEY, "Name" text NOT NULL);
                CREATE TABLE "Prices" (
                    "Id" integer PRIMARY KEY, "StoreId" integer NOT NULL, "ItemId" integer NOT NULL,
                    "Cost" numeric NOT NULL, "RetailCost" numeric, "RecordedAt" timestamptz NOT NULL);
                INSERT INTO "Items" SELECT id, 'Item ' || id FROM generate_series(1, 1001) AS id;
                INSERT INTO "Stores" VALUES (1, 'Test Store');
                INSERT INTO "Prices" VALUES (1, 1, 1001, 2.00, null, '2026-01-01T00:00:00Z');
                """, writer);
            await seed.ExecuteNonQueryAsync(token);

            await using var context = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>()
                .UseNpgsql(connectionString.ConnectionString).Options);
            var repository = new SimilarityIndexRepository(context);
            var progress = new List<(int Loaded, int Total)>();
            var firstSnapshot = await repository.LoadSnapshotAsync((loaded, total) =>
            {
                progress.Add((loaded, total));
                if (loaded != 1000)
                    return;

                using var readOnly = context.Database.GetDbConnection().CreateCommand();
                readOnly.Transaction = context.Database.CurrentTransaction!.GetDbTransaction();
                readOnly.CommandText = "SHOW transaction_read_only";
                Assert.Equal("on", readOnly.ExecuteScalar());

                using var scraperCommit = new NpgsqlCommand("""
                    INSERT INTO "Items" VALUES (1002, 'New product');
                    INSERT INTO "Prices" VALUES (2, 1, 1001, 3.00, null, '2026-01-02T00:00:00Z');
                    """, writer);
                scraperCommit.ExecuteNonQuery();
            }, token);

            Assert.Equal([(0, 1001), (1000, 1001), (1001, 1001)], progress);
            Assert.Equal(1001, firstSnapshot.Count);
            Assert.Equal(2m, Assert.Single(firstSnapshot.Single(item => item.Id == 1001).Prices).Cost);

            var nextSnapshot = await repository.LoadSnapshotAsync((_, _) => { }, token);
            Assert.Equal(1002, nextSnapshot.Count);
            Assert.Equal(3m, Assert.Single(nextSnapshot.Single(item => item.Id == 1001).Prices).Cost);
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

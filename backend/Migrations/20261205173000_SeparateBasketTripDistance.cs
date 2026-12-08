using Microsoft.EntityFrameworkCore.Migrations;

namespace backend.Migrations;

public partial class SeparateBasketTripDistance : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<double>(
            name: "RoundTripKm", table: "Baskets", type: "double precision", nullable: true);

        // Earlier split results stored either the round trip or half of it.
        // Their outbound leg cannot be reconstructed from the saved result.
        migrationBuilder.Sql("""
            UPDATE "Baskets"
            SET "RoundTripKm" = CASE
                    WHEN jsonb_array_length("RouteStopsJson"::jsonb) = 1 THEN "DistanceKm" * 2
                    ELSE "DistanceKm"
                END,
                "DistanceKm" = NULL
            WHERE "RouteStopsJson" IS NOT NULL AND "DistanceKm" IS NOT NULL;
            """);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.Sql("""
            UPDATE "Baskets"
            SET "DistanceKm" = CASE
                    WHEN jsonb_array_length("RouteStopsJson"::jsonb) = 1 THEN "RoundTripKm" / 2
                    ELSE "RoundTripKm"
                END
            WHERE "RouteStopsJson" IS NOT NULL AND "RoundTripKm" IS NOT NULL;
            """);
        migrationBuilder.DropColumn(name: "RoundTripKm", table: "Baskets");
    }
}

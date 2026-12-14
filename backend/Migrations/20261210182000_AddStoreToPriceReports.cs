using backend.Data;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace backend.Migrations
{
    [DbContext(typeof(AppDbContext))]
    [Migration("20261210182000_AddStoreToPriceReports")]
    public partial class AddStoreToPriceReports : Migration
    {
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "StoreId",
                table: "PriceReports",
                type: "integer",
                nullable: true);

            migrationBuilder.Sql("""
                UPDATE "PriceReports" AS report
                SET "StoreId" = (
                    SELECT price."StoreId"
                    FROM "Prices" AS price
                    WHERE price."ItemId" = report."ItemId"
                    ORDER BY price."RecordedAt" DESC
                    LIMIT 1
                )
                """);

            migrationBuilder.Sql("""
                DELETE FROM "PriceReports"
                WHERE "StoreId" IS NULL
                """);

            migrationBuilder.AlterColumn<int>(
                name: "StoreId",
                table: "PriceReports",
                type: "integer",
                nullable: false,
                oldClrType: typeof(int),
                oldType: "integer",
                oldNullable: true);

            migrationBuilder.DropIndex(
                name: "IX_PriceReports_AppUserId_ItemId_ReportDate",
                table: "PriceReports");

            migrationBuilder.CreateIndex(
                name: "IX_PriceReports_AppUserId_ItemId_StoreId_ReportDate",
                table: "PriceReports",
                columns: new[] { "AppUserId", "ItemId", "StoreId", "ReportDate" },
                unique: true);

            migrationBuilder.AddForeignKey(
                name: "FK_PriceReports_Stores_StoreId",
                table: "PriceReports",
                column: "StoreId",
                principalTable: "Stores",
                principalColumn: "Id",
                onDelete: ReferentialAction.Cascade);
        }

        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_PriceReports_Stores_StoreId",
                table: "PriceReports");

            migrationBuilder.DropIndex(
                name: "IX_PriceReports_AppUserId_ItemId_StoreId_ReportDate",
                table: "PriceReports");

            migrationBuilder.DropColumn(
                name: "StoreId",
                table: "PriceReports");

            migrationBuilder.CreateIndex(
                name: "IX_PriceReports_AppUserId_ItemId_ReportDate",
                table: "PriceReports",
                columns: new[] { "AppUserId", "ItemId", "ReportDate" },
                unique: true);
        }
    }
}

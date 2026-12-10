using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace backend.Migrations
{
    /// <inheritdoc />
    public partial class SyncPriceReportsModel : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_PriceReport_AppUsers_AppUserId",
                table: "PriceReport");

            migrationBuilder.DropForeignKey(
                name: "FK_PriceReport_Items_ItemId",
                table: "PriceReport");

            migrationBuilder.DropPrimaryKey(
                name: "PK_PriceReport",
                table: "PriceReport");

            migrationBuilder.RenameTable(
                name: "PriceReport",
                newName: "PriceReports");

            migrationBuilder.RenameIndex(
                name: "IX_PriceReport_ItemId",
                table: "PriceReports",
                newName: "IX_PriceReports_ItemId");

            migrationBuilder.RenameIndex(
                name: "IX_PriceReport_AppUserId_ItemId_ReportDate",
                table: "PriceReports",
                newName: "IX_PriceReports_AppUserId_ItemId_ReportDate");

            migrationBuilder.AddPrimaryKey(
                name: "PK_PriceReports",
                table: "PriceReports",
                column: "Id");

            migrationBuilder.AddForeignKey(
                name: "FK_PriceReports_AppUsers_AppUserId",
                table: "PriceReports",
                column: "AppUserId",
                principalTable: "AppUsers",
                principalColumn: "Id",
                onDelete: ReferentialAction.Cascade);

            migrationBuilder.AddForeignKey(
                name: "FK_PriceReports_Items_ItemId",
                table: "PriceReports",
                column: "ItemId",
                principalTable: "Items",
                principalColumn: "Id",
                onDelete: ReferentialAction.Cascade);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_PriceReports_AppUsers_AppUserId",
                table: "PriceReports");

            migrationBuilder.DropForeignKey(
                name: "FK_PriceReports_Items_ItemId",
                table: "PriceReports");

            migrationBuilder.DropPrimaryKey(
                name: "PK_PriceReports",
                table: "PriceReports");

            migrationBuilder.RenameTable(
                name: "PriceReports",
                newName: "PriceReport");

            migrationBuilder.RenameIndex(
                name: "IX_PriceReports_ItemId",
                table: "PriceReport",
                newName: "IX_PriceReport_ItemId");

            migrationBuilder.RenameIndex(
                name: "IX_PriceReports_AppUserId_ItemId_ReportDate",
                table: "PriceReport",
                newName: "IX_PriceReport_AppUserId_ItemId_ReportDate");

            migrationBuilder.AddPrimaryKey(
                name: "PK_PriceReport",
                table: "PriceReport",
                column: "Id");

            migrationBuilder.AddForeignKey(
                name: "FK_PriceReport_AppUsers_AppUserId",
                table: "PriceReport",
                column: "AppUserId",
                principalTable: "AppUsers",
                principalColumn: "Id",
                onDelete: ReferentialAction.Cascade);

            migrationBuilder.AddForeignKey(
                name: "FK_PriceReport_Items_ItemId",
                table: "PriceReport",
                column: "ItemId",
                principalTable: "Items",
                principalColumn: "Id",
                onDelete: ReferentialAction.Cascade);
        }
    }
}

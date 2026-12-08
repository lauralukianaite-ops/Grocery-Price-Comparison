using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace backend.Migrations
{
    /// <inheritdoc />
    public partial class AddBasketSearchMetadata : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "MaximumStores",
                table: "Baskets",
                type: "integer",
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "RouteSearchLimited",
                table: "Baskets",
                type: "boolean",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "MaximumStores",
                table: "Baskets");

            migrationBuilder.DropColumn(
                name: "RouteSearchLimited",
                table: "Baskets");
        }
    }
}

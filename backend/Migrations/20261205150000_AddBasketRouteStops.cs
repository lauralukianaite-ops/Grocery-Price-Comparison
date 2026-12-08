using Microsoft.EntityFrameworkCore.Migrations;

namespace backend.Migrations;

public partial class AddBasketRouteStops : Migration
{
    protected override void Up(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.AddColumn<string>(
            name: "RouteStopsJson", table: "Baskets", type: "text", nullable: true);
        migrationBuilder.AddColumn<int>(
            name: "StoreId", table: "BasketItems", type: "integer", nullable: true);
    }

    protected override void Down(MigrationBuilder migrationBuilder)
    {
        migrationBuilder.DropColumn(name: "StoreId", table: "BasketItems");
        migrationBuilder.DropColumn(name: "RouteStopsJson", table: "Baskets");
    }
}

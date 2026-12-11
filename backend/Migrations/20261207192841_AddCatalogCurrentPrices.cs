using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace backend.Migrations
{
    /// <inheritdoc />
    public partial class AddCatalogCurrentPrices : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                CREATE TABLE "CatalogCurrentPrices" (
                    "ItemId" integer NOT NULL,
                    "StoreId" integer NOT NULL,
                    "PriceId" integer NOT NULL,
                    "Cost" numeric(10,2) NOT NULL,
                    "RetailCost" numeric(10,2),
                    "RecordedAt" timestamp with time zone NOT NULL,
                    PRIMARY KEY ("ItemId", "StoreId")
                );

                CREATE INDEX "IX_CatalogCurrentPrices_StoreId" ON "CatalogCurrentPrices" ("StoreId");

                CREATE FUNCTION refresh_catalog_current_price(item_id integer, store_id integer)
                RETURNS void LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
                BEGIN
                    -- Serialize recomputations for this offer, including removal of its last price.
                    PERFORM pg_advisory_xact_lock(item_id, store_id);

                    INSERT INTO "CatalogCurrentPrices" ("ItemId", "StoreId", "PriceId", "Cost", "RetailCost", "RecordedAt")
                    SELECT p."ItemId", p."StoreId", p."Id", p."Cost", p."RetailCost", p."RecordedAt"
                    FROM "Prices" p
                    WHERE p."ItemId" = item_id AND p."StoreId" = store_id
                    ORDER BY p."RecordedAt" DESC, p."Id" DESC
                    LIMIT 1
                    ON CONFLICT ("ItemId", "StoreId") DO UPDATE
                    SET "PriceId" = EXCLUDED."PriceId",
                        "Cost" = EXCLUDED."Cost",
                        "RetailCost" = EXCLUDED."RetailCost",
                        "RecordedAt" = EXCLUDED."RecordedAt";

                    IF NOT FOUND THEN
                        DELETE FROM "CatalogCurrentPrices"
                        WHERE "ItemId" = item_id AND "StoreId" = store_id;
                    END IF;
                END;
                $$;

                CREATE FUNCTION sync_catalog_current_prices()
                RETURNS trigger LANGUAGE plpgsql SET search_path FROM CURRENT AS $$
                BEGIN
                    IF TG_OP = 'TRUNCATE' THEN
                        TRUNCATE "CatalogCurrentPrices";
                    ELSIF TG_OP = 'DELETE' THEN
                        PERFORM refresh_catalog_current_price(OLD."ItemId", OLD."StoreId");
                    ELSIF TG_OP = 'UPDATE' AND
                        (OLD."ItemId", OLD."StoreId") <> (NEW."ItemId", NEW."StoreId") THEN
                        -- Lock both offers in key order when a price moves to a different offer.
                        IF (OLD."ItemId", OLD."StoreId") < (NEW."ItemId", NEW."StoreId") THEN
                            PERFORM refresh_catalog_current_price(OLD."ItemId", OLD."StoreId");
                            PERFORM refresh_catalog_current_price(NEW."ItemId", NEW."StoreId");
                        ELSE
                            PERFORM refresh_catalog_current_price(NEW."ItemId", NEW."StoreId");
                            PERFORM refresh_catalog_current_price(OLD."ItemId", OLD."StoreId");
                        END IF;
                    ELSE
                        PERFORM refresh_catalog_current_price(NEW."ItemId", NEW."StoreId");
                    END IF;
                    RETURN NULL;
                END;
                $$;

                CREATE TRIGGER catalog_current_prices_changes
                AFTER INSERT OR UPDATE OR DELETE ON "Prices"
                FOR EACH ROW EXECUTE FUNCTION sync_catalog_current_prices();

                CREATE TRIGGER catalog_current_prices_truncate
                AFTER TRUNCATE ON "Prices"
                FOR EACH STATEMENT EXECUTE FUNCTION sync_catalog_current_prices();

                -- Creating the triggers locks out concurrent writes until the backfill commits.
                INSERT INTO "CatalogCurrentPrices" ("ItemId", "StoreId", "PriceId", "Cost", "RetailCost", "RecordedAt")
                SELECT DISTINCT ON (p."ItemId", p."StoreId")
                    p."ItemId", p."StoreId", p."Id", p."Cost", p."RetailCost", p."RecordedAt"
                FROM "Prices" p
                ORDER BY p."ItemId", p."StoreId", p."RecordedAt" DESC, p."Id" DESC;

                ANALYZE "CatalogCurrentPrices";
                """);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql("""
                DROP TRIGGER catalog_current_prices_changes ON "Prices";
                DROP TRIGGER catalog_current_prices_truncate ON "Prices";
                DROP FUNCTION sync_catalog_current_prices();
                DROP FUNCTION refresh_catalog_current_price(integer, integer);
                DROP TABLE "CatalogCurrentPrices";
                """);
        }
    }
}

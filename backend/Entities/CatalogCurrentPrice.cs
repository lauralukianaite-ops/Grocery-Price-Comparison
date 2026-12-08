namespace backend.Entities;

public sealed class CatalogCurrentPrice
{
    public int ItemId { get; set; }
    public int StoreId { get; set; }
    public int PriceId { get; set; }
    public decimal Cost { get; set; }
    public decimal? RetailCost { get; set; }
    public DateTime RecordedAt { get; set; }
    public Store? Store { get; set; }
}

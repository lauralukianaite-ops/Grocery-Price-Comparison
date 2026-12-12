namespace backend.Entities;

public class PriceReport
{
    public int Id { get; set; }
    public int ItemId { get; set; }
    public int StoreId { get; set; }
    public int AppUserId { get; set; }
    public decimal ReportedPrice { get; set; }
    public DateTime ReportedAtUtc { get; set; }
    public DateOnly ReportDate { get; set; }
    public Item Item { get; set; } = null!;
    public Store Store { get; set; } = null!;
    public AppUser AppUser { get; set; } = null!;
}
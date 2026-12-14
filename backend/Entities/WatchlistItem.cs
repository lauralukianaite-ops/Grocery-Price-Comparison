namespace backend.Entities;

public class WatchlistItem
{
    public int Id { get; set; }
    public int AppUserId { get; set; }
    public int ItemId { get; set; }
    public int StoreId { get; set; }
    public decimal? TargetPrice { get; set; }
    public decimal? LastAlertedPrice { get; set; }
    public AppUser? AppUser { get; set; }
    public Item? Item { get; set; }
    public Store? Store { get; set; }
}
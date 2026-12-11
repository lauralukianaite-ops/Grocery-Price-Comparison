namespace backend.Entities;

public class Alert
{
    public int Id { get; set; }
    public int WatchlistItemId { get; set; }
    public decimal Price { get; set; }
    // The target when the alert went out; the watch's target can be changed later.
    public decimal? TargetPrice { get; set; }
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public bool IsRead { get; set; }
    public WatchlistItem? WatchlistItem { get; set; }
}
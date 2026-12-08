namespace backend.Entities;

public class SavedBasket
{
    public int Id { get; set; }
    public int AppUserId { get; set; }
    public Guid BasketId { get; set; }
    public string Name { get; set; } = string.Empty;
    public DateTime SavedAt { get; set; }
    public AppUser? AppUser { get; set; }
    public Basket? Basket { get; set; }
}
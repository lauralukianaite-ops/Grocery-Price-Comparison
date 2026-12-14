namespace backend.Entities;

public class AlternativeBasket
{
    public int Id { get; set; }
    public Guid BasketId { get; set; }
    public int StoreId { get; set; }
    public string StoreName { get; set; } = string.Empty;
    public decimal GroceriesTotal { get; set; }
    public decimal TravelCost { get; set; }
    public double? DistanceKm { get; set; }
    public string? LocationAddress { get; set; }
    public List<AlternativeBasketItem> Items { get; set; } = new();
    public Basket? Basket { get; set; }
}

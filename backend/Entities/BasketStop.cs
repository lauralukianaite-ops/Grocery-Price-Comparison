namespace backend.Entities;

public class BasketStop
{
    public int Id { get; set; }
    public Guid BasketId { get; set; }
    public int Position { get; set; }
    public int StoreId { get; set; }
    public string StoreName { get; set; } = string.Empty;
    public string? LocationAddress { get; set; }
    public Basket? Basket { get; set; }
}

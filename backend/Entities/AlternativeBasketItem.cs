using backend.Enums;

namespace backend.Entities;

public class AlternativeBasketItem
{
    public int Id { get; set; }
    public int AlternativeBasketId { get; set; }
    public int Position { get; set; }
    public int ItemId { get; set; }
    public string ItemName { get; set; } = string.Empty;
    public int Quantity { get; set; }
    public decimal UnitCost { get; set; }
    public decimal RowTotal { get; set; }
    public DiscountVerdict Verdict { get; set; }
    public AlternativeBasket? AlternativeBasket { get; set; }
}

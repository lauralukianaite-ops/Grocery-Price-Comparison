using backend.Enums;

namespace backend.DTOs;

public record BasketRowDto(
    int Position,
    int ItemId,
    int StoreId,
    string ItemName,
    int Quantity,
    decimal UnitCost,
    decimal RowTotal,
    DiscountVerdict Verdict,
    int PriceReportCount
);

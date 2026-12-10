namespace backend.DTOs;

public record CreatePriceReportDto(
    decimal ReportedPrice,
    int StoreId);
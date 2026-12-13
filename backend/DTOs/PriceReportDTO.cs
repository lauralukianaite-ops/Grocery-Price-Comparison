namespace backend.DTOs;

public record PriceReportDto(
    DateTime ReportedAtUtc,
    decimal ReportedPrice,
    int StoreId);
    
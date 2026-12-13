using backend.Enums;

public record PriceReportResult(
    PriceReportOutcome Outcome,
    int? ReportId = null);
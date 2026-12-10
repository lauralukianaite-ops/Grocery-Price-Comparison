using backend.Enums;

namespace backend.DTOs;

public record PriceReportResult(
    PriceReportOutcome Outcome,
    int? ReportId = null);
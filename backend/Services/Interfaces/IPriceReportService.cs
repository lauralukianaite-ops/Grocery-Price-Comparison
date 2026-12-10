using System.Security.Claims;
using backend.DTOs;

namespace backend.Services.Interfaces;

public interface IPriceReportService
{
    Task<PriceReportResult> ReportAsync(
        ClaimsPrincipal principal,
        int itemId,
        CreatePriceReportDto dto,
        CancellationToken cancellationToken = default);

    Task<List<PriceReportDto>> GetRecentAsync(
        int itemId,
        CancellationToken cancellationToken);
}
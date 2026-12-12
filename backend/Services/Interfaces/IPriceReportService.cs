using System.Security.Claims;
using backend.DTOs;

namespace backend.Services.Interfaces;

public interface IPriceReportService
{
    Task<List<PriceReportDto>> GetRecentAsync(
        int itemId,
        int storeId,
        CancellationToken cancellationToken = default);

    Task<PriceReportResult> ReportAsync(
        ClaimsPrincipal principal,
        int itemId,
        CreatePriceReportDto dto,
        CancellationToken cancellationToken = default);
}
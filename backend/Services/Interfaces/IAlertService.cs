using backend.DTOs;

namespace backend.Services.Interfaces;

public interface IAlertService
{
    Task CheckAlertsAsync();
    Task<List<AlertDto>> GetAlertsAsync(int appUserId);
}

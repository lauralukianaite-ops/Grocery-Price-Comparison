using backend.DTOs;

namespace backend.Services.Interfaces;

public interface IAlertService
{
    Task CheckAlertsAsync();
    Task<List<AlertDto>> GetAlertsAsync(int appUserId);
    Task<bool> MarkAlertReadAsync(int appUserId, int alertId);
    Task MarkAllAlertsReadAsync(int appUserId);
    Task SaveAlertSettingsAsync(int appUserId, AlertSettingsDto settings);
}

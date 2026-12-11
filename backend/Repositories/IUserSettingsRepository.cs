using backend.Entities;

namespace backend.Repositories;

public interface IUserSettingsRepository
{
    Task<UserSettings?> GetByUserIdAsync(int appUserId);
    Task AddOrUpdateUserSettingsAsync(UserSettings userSettings);
}
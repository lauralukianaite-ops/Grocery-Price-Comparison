using backend.Data;
using backend.Entities;
using Microsoft.EntityFrameworkCore;

namespace backend.Repositories;

public class UserSettingsRepository : IUserSettingsRepository
{
    private readonly AppDbContext _context;

    public UserSettingsRepository(AppDbContext context)
    {
        _context = context;
    }

    public async Task<UserSettings?> GetByUserIdAsync(int appUserId)
    {
        return await _context.UserSettings.FirstOrDefaultAsync(s => s.AppUserId == appUserId);
    }

    public async Task AddOrUpdateUserSettingsAsync(UserSettings userSettings)
    {
        if (userSettings.Id == 0)
        {
            _context.UserSettings.Add(userSettings);
        }
        await _context.SaveChangesAsync();
    }

}
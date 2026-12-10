using backend.DTOs;

namespace backend.Services.Interfaces;

public interface IWatchlistService
{
    Task<List<string>> FindProblemsAsync(int appUserId, AddWatchlistItemDto request);
    Task<WatchlistItemDto> AddAsync(int appUserId, AddWatchlistItemDto request);
    Task<List<WatchlistItemDto>> GetByUserAsync(int appUserId);
    Task<bool> DeleteAsync(int appUserId, int watchlistItemId);
}

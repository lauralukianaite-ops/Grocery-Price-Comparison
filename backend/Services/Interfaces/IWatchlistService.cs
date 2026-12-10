using backend.DTOs;

namespace backend.Services.Interfaces;

public interface IWatchlistService
{
    Task<List<string>> FindProblemsAsync(int appUserId, AddWatchlistItemDto request);
    Task<WatchlistItemDto> AddWatchlistItemAsync(int appUserId, AddWatchlistItemDto request);
    Task<List<WatchlistItemDto>> GetWatchlistAsync(int appUserId);
    Task<bool> DeleteWatchlistItemAsync(int appUserId, int watchlistItemId);
}

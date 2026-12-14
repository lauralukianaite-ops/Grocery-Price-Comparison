using backend.DTOs;

namespace backend.Services.Interfaces;

public interface IWatchlistService
{
    Task<List<string>> FindProblemsAsync(int appUserId, AddWatchlistItemDto request);
    List<string> FindTargetPriceProblems(decimal? targetPrice);
    Task<WatchlistItemDto> AddWatchlistItemAsync(int appUserId, AddWatchlistItemDto request);
    Task<List<WatchlistItemDto>> GetWatchlistAsync(int appUserId);
    Task<WatchlistItemDto?> UpdateWatchlistItemAsync(int appUserId, int watchlistItemId, UpdateWatchlistItemDto request);
    Task<bool> DeleteWatchlistItemAsync(int appUserId, int watchlistItemId);
}

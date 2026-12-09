using backend.Entities;

namespace backend.Repositories;

public interface ISavedBasketsRepository
{
    Task AddAsync(SavedBasket savedBasket);
    Task<List<SavedBasket>> GetByUserIdAsync(int appUserId);
    Task<SavedBasket?> GetByIdAndUserIdAsync(int id, int appUserId);
    Task<bool> UpdateBasketAsync(int id, int appUserId, Guid basketId);
    Task<bool> DeleteAsync(int id, int appUserId);
}

using backend.Data;
using backend.Entities;
using Microsoft.EntityFrameworkCore;

namespace backend.Repositories;

public class SavedBasketsRepository : ISavedBasketsRepository
{
    private readonly AppDbContext _context;

    public SavedBasketsRepository(AppDbContext context)
    {
        _context = context;
    }

    public async Task AddAsync(SavedBasket savedBasket)
    {
        _context.SavedBaskets.Add(savedBasket);
        await _context.SaveChangesAsync();
    }

    public async Task<List<SavedBasket>> GetByUserIdAsync(int appUserId)
    {
        return await _context.SavedBaskets
            .Where(s => s.AppUserId == appUserId)
            .Include(s => s.Basket)
            .OrderByDescending(s => s.Basket!.CreatedAt)
            .ToListAsync();
    }

    public async Task<SavedBasket?> GetByIdAndUserIdAsync(int id, int appUserId)
    {
        return await _context.SavedBaskets
            .Where(s => s.Id == id && s.AppUserId == appUserId)
            .Include(s => s.Basket)
                .ThenInclude(b => b!.Items.OrderBy(i => i.Position))
            .Include(s => s.Basket)
                .ThenInclude(b => b!.RequestItems.OrderBy(i => i.Position))
            .Include(s => s.Basket)
                .ThenInclude(b => b!.BannedItems)
            .FirstOrDefaultAsync();
    }

    public async Task<bool> UpdateBasketAsync(int id, int appUserId, Guid basketId)
    {
        var savedBasket = await _context.SavedBaskets
            .FirstOrDefaultAsync(s => s.Id == id && s.AppUserId == appUserId);
        if (savedBasket is null) return false;

        savedBasket.BasketId = basketId;
        await _context.SaveChangesAsync();
        return true;
    }

    public async Task<bool> DeleteAsync(int id, int appUserId)
    {
        var savedBasket = await _context.SavedBaskets
            .FirstOrDefaultAsync(s => s.Id == id && s.AppUserId == appUserId);
        if (savedBasket is null) return false;

        _context.SavedBaskets.Remove(savedBasket);
        await _context.SaveChangesAsync();
        return true;
    }
}

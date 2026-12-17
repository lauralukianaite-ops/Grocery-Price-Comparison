using backend.Data;
using backend.Entities;
using Microsoft.EntityFrameworkCore;

namespace backend.Repositories;

public class BasketsRepository : IBasketsRepository
{
    private readonly AppDbContext _context;

    public BasketsRepository(AppDbContext context)
    {
        _context = context;
    }

    public async Task SaveAsync(Basket basket)
    {
        basket.Id = Guid.NewGuid();
        _context.Baskets.Add(basket);
        await _context.SaveChangesAsync();
    }

    // Rows and stops by their stored position and alternatives by the ranking rule, so a link always shows them in the order they were generated.
    public async Task<Basket?> GetByIdAsync(Guid id)
    {
        return await _context.Baskets
            .Include(b => b.Items.OrderBy(i => i.Position))
            .Include(b => b.RequestItems.OrderBy(i => i.Position))
            .Include(b => b.BannedItems)
            .Include(b => b.Stops.OrderBy(s => s.Position))
            .Include(b => b.Alternatives.OrderBy(a => a.TravelCost + a.GroceriesTotal).ThenBy(a => a.StoreName))
                .ThenInclude(a => a.Items.OrderBy(i => i.Position))
            // One query per list, so the lists don't multiply each other's rows.
            .AsSplitQuery()
            .FirstOrDefaultAsync(b => b.Id == id);
    }

    public async Task<List<StoreLocation>> GetAllLocationsAsync()
    {
        return await _context.StoreLocations.ToListAsync();
    }
}

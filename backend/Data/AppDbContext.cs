using backend.Entities;
using Microsoft.EntityFrameworkCore;

namespace backend.Data;

public class AppDbContext : DbContext
{
    public AppDbContext(DbContextOptions<AppDbContext> options) : base(options)
    {
    }

    public DbSet<Item> Items { get; set; }
    public DbSet<Price> Prices { get; set; }
    public DbSet<Store> Stores { get; set; }
    public DbSet<StoreLocation> StoreLocations { get; set; }
    public DbSet<Basket> Baskets { get; set; }
    public DbSet<BasketItem> BasketItems { get; set; }
    public DbSet<BasketRequestItem> BasketRequestItems { get; set; }
    public DbSet<BannedItem> BannedItems { get; set; }
    public DbSet<AppUser> AppUsers { get; set; }
    public DbSet<SavedBasket> SavedBaskets { get; set; }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<Store>(e =>
        {
            e.HasIndex(s => s.Name).IsUnique();
            e.Property(s => s.Name).HasMaxLength(100);
        });

        modelBuilder.Entity<Price>(e =>
        {
            e.Property(p => p.Cost).HasPrecision(10, 2);
            e.Property(p => p.RetailCost).HasPrecision(10, 2);
            e.HasIndex(p => new { p.ItemId, p.StoreId, p.RecordedAt });
            e.HasOne(p => p.Store)
                .WithMany(s => s.Prices)
                .HasForeignKey(p => p.StoreId)
                .OnDelete(DeleteBehavior.Cascade);
            e.HasOne(p => p.Item)
                .WithMany(i => i.Prices)
                .HasForeignKey(p => p.ItemId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<StoreLocation>(e =>
        {
            e.Property(l => l.Address).HasMaxLength(300);
            e.HasOne(l => l.Store)
                .WithMany(s => s.Locations)
                .HasForeignKey(l => l.StoreId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<Basket>(e =>
        {
            e.Property(b => b.StoreName).HasMaxLength(100);
            e.Property(b => b.LocationAddress).HasMaxLength(300);
            e.Property(b => b.GroceriesTotal).HasPrecision(10, 2);
            e.Property(b => b.TravelCost).HasPrecision(10, 2);
        });

        modelBuilder.Entity<BasketItem>(e =>
        {
            e.Property(i => i.UnitCost).HasPrecision(10, 2);
            e.Property(i => i.RowTotal).HasPrecision(10, 2);
            e.HasOne(i => i.Basket)
                .WithMany(b => b.Items)
                .HasForeignKey(i => i.BasketId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<BasketRequestItem>(e =>
        {
            e.HasOne(i => i.Basket)
                .WithMany(b => b.RequestItems)
                .HasForeignKey(i => i.BasketId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<BannedItem>(e =>
        {
            e.HasOne(i => i.Basket)
                .WithMany(b => b.BannedItems)
                .HasForeignKey(i => i.BasketId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<AppUser>(e =>
        {
            e.HasIndex(u => u.Auth0Id).IsUnique();
        });

        modelBuilder.Entity<SavedBasket>(e =>
        {
            e.Property(s => s.Name)
                .HasMaxLength(100)
                .IsRequired();
            e.HasOne(s => s.AppUser)
                .WithMany(u => u.SavedBaskets)
                .HasForeignKey(s => s.AppUserId)
                .OnDelete(DeleteBehavior.Cascade);
            e.HasOne(s => s.Basket)
                .WithMany(b => b.SavedEntries)
                .HasForeignKey(s => s.BasketId)
                .OnDelete(DeleteBehavior.Restrict);
            e.HasIndex(s => new { s.AppUserId, s.SavedAt });
        });
    }
}

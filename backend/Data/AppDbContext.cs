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
    public DbSet<CatalogCurrentPrice> CatalogCurrentPrices { get; set; }
    public DbSet<Store> Stores { get; set; }
    public DbSet<StoreLocation> StoreLocations { get; set; }
    public DbSet<Basket> Baskets { get; set; }
    public DbSet<BasketItem> BasketItems { get; set; }
    public DbSet<BasketRequestItem> BasketRequestItems { get; set; }
    public DbSet<BannedItem> BannedItems { get; set; }
    public DbSet<AlternativeBasket> AlternativeBaskets { get; set; }
    public DbSet<AlternativeBasketItem> AlternativeBasketItems { get; set; }
    public DbSet<BasketStop> BasketStops { get; set; }
    public DbSet<AppUser> AppUsers { get; set; }
    public DbSet<WatchlistItem> WatchlistItems { get; set; }
    public DbSet<Alert> Alerts { get; set; }
    public DbSet<SavedBasket> SavedBaskets { get; set; }
    public DbSet<UserSettings> UserSettings { get; set; }
    public DbSet<PriceReport> PriceReports { get; set; }
    public DbSet<ScrapeRun> ScrapeRuns { get; set; }

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        base.OnModelCreating(modelBuilder);

        modelBuilder.Entity<Store>(entity =>
        {
            entity.HasIndex(s => s.Name).IsUnique();
            entity.Property(s => s.Name).HasMaxLength(100);
        });

        modelBuilder.Entity<Price>(entity =>
        {
            entity.Property(p => p.Cost).HasPrecision(10, 2);
            entity.Property(p => p.RetailCost).HasPrecision(10, 2);
            entity.HasIndex(p => new { p.ItemId, p.StoreId, p.RecordedAt });
            entity.HasOne(p => p.Store)
                .WithMany(s => s.Prices)
                .HasForeignKey(p => p.StoreId)
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(p => p.Item)
                .WithMany(i => i.Prices)
                .HasForeignKey(p => p.ItemId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<CatalogCurrentPrice>(entity =>
        {
            // The database maintains this projection as price history changes.
            entity.ToView("CatalogCurrentPrices");
            entity.HasKey(price => new { price.ItemId, price.StoreId });
            entity.HasOne(price => price.Store).WithMany().HasForeignKey(price => price.StoreId);
        });

        modelBuilder.Entity<StoreLocation>(entity =>
        {
            entity.Property(l => l.Address).HasMaxLength(300);
            entity.HasOne(l => l.Store)
                .WithMany(s => s.Locations)
                .HasForeignKey(l => l.StoreId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<Basket>(entity =>
        {
            entity.Property(b => b.StoreName).HasMaxLength(100);
            entity.Property(b => b.LocationAddress).HasMaxLength(300);
            entity.Property(b => b.GroceriesTotal).HasPrecision(10, 2);
            entity.Property(b => b.TravelCost).HasPrecision(10, 2);
        });

        modelBuilder.Entity<BasketItem>(entity =>
        {
            entity.Property(i => i.UnitCost).HasPrecision(10, 2);
            entity.Property(i => i.RowTotal).HasPrecision(10, 2);
            entity.Property(i => i.StoreName).HasMaxLength(100);
            entity.HasOne(i => i.Basket)
                .WithMany(b => b.Items)
                .HasForeignKey(i => i.BasketId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<BasketRequestItem>(entity =>
        {
            entity.HasOne(i => i.Basket)
                .WithMany(b => b.RequestItems)
                .HasForeignKey(i => i.BasketId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<BannedItem>(entity =>
        {
            entity.HasOne(i => i.Basket)
                .WithMany(b => b.BannedItems)
                .HasForeignKey(i => i.BasketId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<BasketStop>(entity =>
        {
            entity.Property(s => s.StoreName).HasMaxLength(100);
            entity.Property(s => s.LocationAddress).HasMaxLength(300);
            entity.HasOne(s => s.Basket)
                .WithMany(b => b.Stops)
                .HasForeignKey(s => s.BasketId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<AlternativeBasket>(entity =>
        {
            entity.Property(a => a.StoreName).HasMaxLength(100);
            entity.Property(a => a.LocationAddress).HasMaxLength(300);
            entity.Property(a => a.GroceriesTotal).HasPrecision(10, 2);
            entity.Property(a => a.TravelCost).HasPrecision(10, 2);
            entity.HasOne(a => a.Basket)
                .WithMany(b => b.Alternatives)
                .HasForeignKey(a => a.BasketId)
                .OnDelete(DeleteBehavior.Cascade);
        });

        modelBuilder.Entity<AlternativeBasketItem>(entity =>
        {
            entity.Property(i => i.UnitCost).HasPrecision(10, 2);
            entity.Property(i => i.RowTotal).HasPrecision(10, 2);
            entity.HasOne(i => i.AlternativeBasket)
                .WithMany(a => a.Items)
                .HasForeignKey(i => i.AlternativeBasketId)
                .OnDelete(DeleteBehavior.Cascade);
        });
        
        modelBuilder.Entity<AppUser>(entity =>
        {
            entity.HasIndex(u => u.Auth0Id).IsUnique();
        });

        modelBuilder.Entity<WatchlistItem>(entity =>
        {
            entity.HasIndex(w => new { w.AppUserId, w.ItemId, w.StoreId }).IsUnique();
            entity.HasOne(w => w.Item)
                .WithMany()
                .HasForeignKey(w => w.ItemId);
            entity.HasOne(w => w.Store)
                .WithMany()
                .HasForeignKey(w => w.StoreId);
            entity.HasOne(w => w.AppUser)
                .WithMany()
                .HasForeignKey(w => w.AppUserId)
                .OnDelete(DeleteBehavior.Cascade);
            entity.Property(w => w.TargetPrice).HasPrecision(10, 2);
            entity.Property(w => w.LastAlertedPrice).HasPrecision(10, 2);
        });

        modelBuilder.Entity<Alert>(entity =>
        {
            entity.HasOne(a => a.WatchlistItem)
                .WithMany()
                .HasForeignKey(a => a.WatchlistItemId)
                .OnDelete(DeleteBehavior.Cascade);
            entity.Property(a => a.Price).HasPrecision(10, 2);
            entity.Property(a => a.TargetPrice).HasPrecision(10, 2);
        });

        modelBuilder.Entity<SavedBasket>(entity =>
        {
            entity.Property(s => s.Name)
                .HasMaxLength(100)
                .IsRequired();
            entity.HasOne(s => s.AppUser)
                .WithMany(u => u.SavedBaskets)
                .HasForeignKey(s => s.AppUserId)
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasOne(s => s.Basket)
                .WithMany(b => b.SavedEntries)
                .HasForeignKey(s => s.BasketId)
                .OnDelete(DeleteBehavior.Restrict);
            entity.HasIndex(s => new { s.AppUserId, s.SavedAt });
        });

        modelBuilder.Entity<UserSettings>(entity =>
        {
            entity.HasOne(s => s.AppUser)
                .WithOne()
                .HasForeignKey<UserSettings>(s => s.AppUserId)
                .OnDelete(DeleteBehavior.Cascade);
            entity.HasIndex(s => s.AppUserId).IsUnique();
            entity.Property(s => s.StartAddress).HasMaxLength(300);
            entity.Property(s => s.CostPerKm).HasPrecision(10, 3);
            entity.Property(s => s.FuelPricePerLitre).HasPrecision(10, 3);
        });

        modelBuilder.Entity<PriceReport>(entity =>
        {
            entity.Property(report => report.ReportedPrice)
                .HasPrecision(10, 2);

            entity.HasOne(report => report.Item)
                .WithMany()
                .HasForeignKey(report => report.ItemId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(report => report.AppUser)
                .WithMany()
                .HasForeignKey(report => report.AppUserId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasOne(report => report.Store)
                .WithMany()
                .HasForeignKey(report => report.StoreId)
                .OnDelete(DeleteBehavior.Cascade);

            entity.HasIndex(report => new
            {
                report.AppUserId,
                report.ItemId,
                report.StoreId,
                report.ReportDate
            }).IsUnique();
        });

        modelBuilder.Entity<ScrapeRun>(entity =>
        {
            entity.Property(run => run.StoreName).HasMaxLength(100);
            entity.Property(run => run.ErrorMessage).HasMaxLength(2000);
            entity.HasIndex(run => new { run.StoreName, run.StartedAt });
        });
    }
}

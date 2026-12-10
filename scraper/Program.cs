using scraper;
using backend.Data;
using Microsoft.EntityFrameworkCore;

DotNetEnv.Env.Load();

var builder = Host.CreateApplicationBuilder(args);

var host = builder.Configuration["GlobalSettings__DatabaseHost"] ?? Environment.GetEnvironmentVariable("GlobalSettings__DatabaseHost");
var port = builder.Configuration["GlobalSettings__DatabasePort"] ?? Environment.GetEnvironmentVariable("GlobalSettings__DatabasePort");
var db = builder.Configuration["GlobalSettings__DatabaseName"] ?? Environment.GetEnvironmentVariable("GlobalSettings__DatabaseName");
var user = builder.Configuration["GlobalSettings__DatabaseUser"] ?? Environment.GetEnvironmentVariable("GlobalSettings__DatabaseUser");
var pass = builder.Configuration["GlobalSettings__DatabasePassword"] ?? Environment.GetEnvironmentVariable("GlobalSettings__DatabasePassword");

string connectionString;

if (!string.IsNullOrEmpty(host))
{
    connectionString = $"Host={host};Port={port};Database={db};Username={user};Password={pass};SslMode=Require;";
}
else
{
    connectionString = builder.Configuration.GetConnectionString("DefaultConnection")
        ?? builder.Configuration["DATABASE_URL"]
        ?? throw new InvalidOperationException("Database connection details not found in .env file!");
}

builder.Services.AddDbContext<AppDbContext>(options =>
    options.UseNpgsql(connectionString));

var scraper = Environment.GetEnvironmentVariable("SCRAPER")?.Trim();

switch (scraper?.ToLowerInvariant())
{
    case "barbora":
        builder.Services.AddTransient<IScraper, BarboraScraper>();
        break;
    case "lastmile":
        builder.Services.AddTransient<IScraper, LastMileScraper>();
        break;
    case "rimi":
        builder.Services.AddTransient<IScraper, RimiScraper>();
        break;
    case null:
    case "":
    case "all":
        builder.Services.AddTransient<IScraper, BarboraScraper>();
        builder.Services.AddTransient<IScraper, LastMileScraper>();
        builder.Services.AddTransient<IScraper, RimiScraper>();
        break;
    default:
        throw new InvalidOperationException(
            $"Unknown SCRAPER value '{scraper}'. Use barbora, lastmile, rimi or all.");
}
builder.Services.AddTransient<IFileReader, DiskFileReader>();
builder.Services.AddTransient<IStoreConfigLoader, StoreConfigLoader>();
builder.Services.AddHostedService<Worker>();

var app = builder.Build();

await app.RunAsync();
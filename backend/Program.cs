using backend.Authorization;
using backend.Data;
using backend.Services;
using Microsoft.EntityFrameworkCore;
using backend.Repositories;
using backend.Services.Interfaces;
using System.Text.Json.Serialization;
using System.Diagnostics;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using OpenTelemetry.Resources;
using OpenTelemetry.Metrics;

var startup = Stopwatch.StartNew();
DotNetEnv.Env.Load();

var builder = WebApplication.CreateBuilder(args);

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
builder.Services.AddSingleton<IItemSimilarityIndex, ItemSimilarityIndex>();
builder.Services.AddSingleton<IItemSimilarityIndexRefresher, ItemSimilarityIndexRefresher>();
builder.Services.AddHostedService<ItemSimilarityIndexWorker>();
builder.Services.AddScoped<IItemsRepository, ItemsRepository>();
builder.Services.AddScoped<CatalogRepository>();
builder.Services.AddScoped<ICatalogRepository>(services => services.GetRequiredService<CatalogRepository>());
builder.Services.AddScoped<ISimilarityFallbackRepository>(services => services.GetRequiredService<CatalogRepository>());
builder.Services.AddScoped<ISimilarityIndexRepository, SimilarityIndexRepository>();
builder.Services.AddScoped<IBasketsRepository, BasketsRepository>();
builder.Services.AddScoped<ISavedBasketsRepository, SavedBasketsRepository>();
builder.Services.AddScoped<IStoresRepository, StoresRepository>();
builder.Services.AddScoped<IDiscountBatchLookup, FakeDiscountService>();
builder.Services.AddScoped<IUsersRepository, UsersRepository>();
builder.Services.AddScoped<IPriceReportsRepository, PriceReportsRepository>();
builder.Services.AddScoped<IUserSettingsRepository, UserSettingsRepository>();
builder.Services.AddScoped<IWatchlistRepository, WatchlistRepository>();
builder.Services.AddScoped<IItemPriceHistoryService, ItemPriceHistoryService>();
builder.Services.AddScoped<IItemSimilarityService, ItemSimilarityService>();
builder.Services.AddScoped<ICatalogService, CatalogService>();
builder.Services.AddScoped<IFakeDiscountService, FakeDiscountService>();
builder.Services.AddScoped<IBasketService, BasketService>();
builder.Services.AddScoped<IUserService, UserService>();
builder.Services.AddScoped<IPriceReportService, PriceReportService>();
builder.Services.AddScoped<ISavedBasketsService, SavedBasketsService>();
builder.Services.AddScoped<IUserSettingsService, UserSettingsService>();
builder.Services.AddScoped<IWatchlistService, WatchlistService>();
builder.Services.AddScoped<IAlertService, AlertService>();
builder.Services.AddHttpClient<IEmailSender, GmailEmailSender>();
// Local backends use the live database too, so only the deployed one runs the alert check and emails users.
if (!builder.Environment.IsDevelopment())
    builder.Services.AddHostedService<AlertCheckWorker>();

const string FrontendCors = "Frontend";
var configuredFrontendOrigins = builder.Configuration.GetSection("Frontend:AllowedOrigins").Get<string[]>() ?? [];
var frontendOrigins = new HashSet<string>(StringComparer.OrdinalIgnoreCase) { "http://localhost:5173" };
foreach (var value in configuredFrontendOrigins)
{
    if (!Uri.TryCreate(value?.Trim(), UriKind.Absolute, out var origin) ||
        origin.Scheme != Uri.UriSchemeHttps || origin.AbsolutePath != "/" ||
        origin.Query.Length != 0 || origin.Fragment.Length != 0 || origin.UserInfo.Length != 0 ||
        origin.HostNameType == UriHostNameType.Unknown || origin.Host.Contains('*'))
        continue;

    frontendOrigins.Add(origin.GetLeftPart(UriPartial.Authority));
}
builder.Services.AddCors(options =>
{
    options.AddPolicy(FrontendCors, policy =>
        policy.WithOrigins(frontendOrigins.ToArray())
            .AllowAnyHeader()
            .AllowAnyMethod());
});

builder.Services.AddOpenApi();
builder.Services.AddProblemDetails();
builder.Services.AddControllers()
    .AddJsonOptions(options => options.JsonSerializerOptions.Converters.Add(new JsonStringEnumConverter()));
builder.Services.AddHttpClient<IDistanceProvider, GoogleDistanceProvider>();
var auth0Domain = builder.Configuration["Auth0:Domain"] ?? throw new InvalidOperationException("Auth0 Domain is missing.");
var auth0Audience = builder.Configuration["Auth0:Audience"] ?? throw new InvalidOperationException("Auth0 Audience is missing.");
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.Authority = $"https://{auth0Domain}/";
        options.Audience = auth0Audience;
        options.MapInboundClaims = false;
        options.Events = new JwtBearerEvents
        {
            OnTokenValidated = AccessTokenEvents.RejectTokenWithoutUserClaims
        };
    });
builder.Services.AddAuthorization(SimilarityIndexAuthorization.Configure);

builder.Services.AddOpenTelemetry()
    .ConfigureResource(resource => resource.AddService("grocery-backend"))
    .WithMetrics(metrics =>
    {
        metrics
            .AddAspNetCoreInstrumentation()
            .AddHttpClientInstrumentation()
            .AddRuntimeInstrumentation()
            .AddPrometheusExporter();

        // On Render there is no Prometheus to scrape /metrics, so push to Grafana Cloud instead.
        if (!string.IsNullOrWhiteSpace(builder.Configuration["OTEL_EXPORTER_OTLP_ENDPOINT"]))
            metrics.AddOtlpExporter();
    });

builder.Services.AddHealthChecks()
    .AddDbContextCheck<AppDbContext>();

var app = builder.Build();
app.Lifetime.ApplicationStarted.Register(() =>
    app.Logger.LogInformation("API is listening. Startup took {ElapsedSeconds:F1} seconds.", startup.Elapsed.TotalSeconds));

await using (var scope = app.Services.CreateAsyncScope())
{
    var context = scope.ServiceProvider.GetRequiredService<AppDbContext>();
    app.Logger.LogInformation("Applying database migrations.");
    await context.Database.MigrateAsync();
    app.Logger.LogInformation("Checking store locations.");
    await StoreLocationSeeder.SeedAsync(context);
    app.Logger.LogInformation("Store location check finished after {ElapsedSeconds:F1} seconds.", startup.Elapsed.TotalSeconds);
}

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
}

// A crash answers a JSON 500 without the stack trace; in development the answer keeps the stack trace.
if (!app.Environment.IsDevelopment())
    app.UseExceptionHandler();
// Error answers without a body (401, 403, unknown route) get the same JSON shape.
app.UseStatusCodePages();

app.UseHttpsRedirection();
app.UseCors(FrontendCors);

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();
app.MapPrometheusScrapingEndpoint();
app.MapHealthChecks("/health");
app.Run();

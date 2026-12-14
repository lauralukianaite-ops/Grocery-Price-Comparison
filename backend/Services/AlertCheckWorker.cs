using backend.Services.Interfaces;

namespace backend.Services;

public class AlertCheckWorker : BackgroundService
{
    private static readonly TimeSpan CheckInterval = TimeSpan.FromHours(6);

    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<AlertCheckWorker> _logger;

    public AlertCheckWorker(IServiceScopeFactory scopeFactory, ILogger<AlertCheckWorker> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    // Runs the check once right after startup, then every 6 hours.
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(CheckInterval);
        do
        {
            await RunCheckAsync();
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    private async Task RunCheckAsync()
    {
        try
        {
            // AlertService and the database context are scoped, so each run gets its own.
            using var scope = _scopeFactory.CreateScope();
            var alertService = scope.ServiceProvider.GetRequiredService<IAlertService>();
            await alertService.CheckAlertsAsync();
        }
        catch (Exception exception)
        {
            _logger.LogWarning(exception, "The alert check failed; it runs again in 6 hours.");
        }
    }
}

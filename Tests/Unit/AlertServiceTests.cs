using backend.Entities;
using backend.Enums;
using backend.Services;
using Xunit;

namespace backend.Tests;

public class AlertServiceTests
{
    private static readonly AlertService Service = new AlertService(null, null, null);

    private static WatchlistItem Watch(decimal? targetPrice, decimal? lastAlertedPrice)
    {
        return new WatchlistItem { TargetPrice = targetPrice, LastAlertedPrice = lastAlertedPrice };
    }

    // Target 2.00, nothing sent yet, price 2.00: at the target counts, so it alerts.
    [Fact]
    public void DecideAlert_AtTargetNothingAlertedYet_SendsAlert()
    {
        var decision = Service.DecideAlert(Watch(2.00m, null), 2.00m);

        Assert.Equal(AlertDecision.SendAlert, decision);
    }

    // Alerted at 1.80, now 1.50: a better deal, so it alerts again.
    [Fact]
    public void DecideAlert_LowerThanLastAlerted_SendsAlert()
    {
        var decision = Service.DecideAlert(Watch(2.00m, 1.80m), 1.50m);

        Assert.Equal(AlertDecision.SendAlert, decision);
    }

    // Alerted at 1.80, still 1.80: nothing new to tell.
    [Fact]
    public void DecideAlert_SameAsLastAlerted_NoChange()
    {
        var decision = Service.DecideAlert(Watch(2.00m, 1.80m), 1.80m);

        Assert.Equal(AlertDecision.NoChange, decision);
    }

    // Alerted at 1.50, now 1.80 but still under 2.00: not better than what was sent, so it stays quiet.
    [Fact]
    public void DecideAlert_HigherThanLastAlertedButUnderTarget_NoChange()
    {
        var decision = Service.DecideAlert(Watch(2.00m, 1.50m), 1.80m);

        Assert.Equal(AlertDecision.NoChange, decision);
    }

    // Alerted at 1.80, now 2.20 above the target: the last alert is reset, so the next drop alerts.
    [Fact]
    public void DecideAlert_AboveTarget_ResetsLastAlert()
    {
        var decision = Service.DecideAlert(Watch(2.00m, 1.80m), 2.20m);

        Assert.Equal(AlertDecision.ResetLastAlert, decision);
    }

    // No target means just watching, so even a low price never alerts.
    [Fact]
    public void DecideAlert_NoTarget_NoChange()
    {
        var decision = Service.DecideAlert(Watch(null, null), 0.50m);

        Assert.Equal(AlertDecision.NoChange, decision);
    }
}

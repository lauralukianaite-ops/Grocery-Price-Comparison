using System;
using System.Security.Claims;
using System.Threading;
using System.Threading.Tasks;
using backend.DTOs;
using backend.Entities;
using backend.Enums;
using backend.Repositories;
using backend.Services;
using backend.Services.Interfaces;
using Moq;
using Xunit;

namespace backend.Tests;

public class PriceReportServiceTests
{
    [Fact]
    public async Task ReportAsync_AlreadyReportedToday_ReturnsAlreadyReported()
    {
        var items = new Mock<IItemsRepository>();
        items.Setup(repository => repository.ExistsAsync(5, 2)).ReturnsAsync(true);

        var reports = new Mock<IPriceReportsRepository>();
        reports.Setup(repository => repository.HasReportAsync(
                12,
                5,
                2,
                It.IsAny<DateOnly>(),
                It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);

        var users = new Mock<IUserService>();
        users.Setup(service => service.GetOrCreateCurrentUserAsync(It.IsAny<ClaimsPrincipal>()))
            .ReturnsAsync(new AppUser { Id = 12 });

        var service = new PriceReportService(items.Object, reports.Object, users.Object);

        var result = await service.ReportAsync(
            new ClaimsPrincipal(),
            5,
            new CreatePriceReportDto(6.50m, 2));

        Assert.Equal(PriceReportOutcome.AlreadyReported, result.Outcome);
        reports.Verify(repository => repository.TryAddAsync(
            It.IsAny<PriceReport>(),
            It.IsAny<CancellationToken>()), Times.Never);
    }

    [Fact]
    public async Task ReportAsync_ValidPrice_CreatesReport()
    {
        var items = new Mock<IItemsRepository>();
        items.Setup(repository => repository.ExistsAsync(5, 2)).ReturnsAsync(true);

        var reports = new Mock<IPriceReportsRepository>();
        reports.Setup(repository => repository.HasReportAsync(
                12,
                5,
                2,
                It.IsAny<DateOnly>(),
                It.IsAny<CancellationToken>()))
            .ReturnsAsync(false);
        reports.Setup(repository => repository.TryAddAsync(
                It.IsAny<PriceReport>(),
                It.IsAny<CancellationToken>()))
            .ReturnsAsync(true);

        var users = new Mock<IUserService>();
        users.Setup(service => service.GetOrCreateCurrentUserAsync(It.IsAny<ClaimsPrincipal>()))
            .ReturnsAsync(new AppUser { Id = 12 });

        var service = new PriceReportService(items.Object, reports.Object, users.Object);

        var result = await service.ReportAsync(
            new ClaimsPrincipal(),
            5,
            new CreatePriceReportDto(6.50m, 2));

        Assert.Equal(PriceReportOutcome.Created, result.Outcome);
        reports.Verify(repository => repository.TryAddAsync(
            It.Is<PriceReport>(report =>
                report.ItemId == 5 &&
                report.AppUserId == 12 &&
                report.ReportedPrice == 6.50m),
            It.IsAny<CancellationToken>()), Times.Once);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    [InlineData(1000.01)]
    public async Task ReportAsync_NonPositivePrice_ReturnsInvalidPrice(decimal price)
    {
        var service = new PriceReportService(
            Mock.Of<IItemsRepository>(),
            Mock.Of<IPriceReportsRepository>(),
            Mock.Of<IUserService>());

        var result = await service.ReportAsync(
            new ClaimsPrincipal(),
            5,
            new CreatePriceReportDto(price, 2));

        Assert.Equal(PriceReportOutcome.InvalidPrice, result.Outcome);
    }
}

using System.Reflection;
using System.Security.Claims;
using System.Threading.Tasks;
using backend.Authorization;
using backend.Controllers;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace backend.Tests;

public class SimilarityIndexAuthorizationTests
{
    [Theory]
    [InlineData(false, SimilarityIndexAuthorization.Permission, false)]
    [InlineData(true, "read:catalog", false)]
    [InlineData(true, SimilarityIndexAuthorization.Permission, true)]
    public async Task RefreshAction_RequiresAnAuthenticatedPrincipalWithTheRefreshPermission(
        bool authenticated, string permission, bool authorized)
    {
        var refreshAction = typeof(ItemsController).GetMethod(nameof(ItemsController.RefreshIndex))!;
        var attribute = Assert.Single(refreshAction.GetCustomAttributes<AuthorizeAttribute>());
        await using var services = new ServiceCollection()
            .AddLogging()
            .AddAuthorization(SimilarityIndexAuthorization.Configure)
            .BuildServiceProvider();
        var claims = new[] { new Claim("permissions", permission) };
        var user = new ClaimsPrincipal(new ClaimsIdentity(claims, authenticated ? "Bearer" : null));

        var result = await services.GetRequiredService<IAuthorizationService>()
            .AuthorizeAsync(user, attribute.Policy!);

        Assert.Equal(authorized, result.Succeeded);
    }
}

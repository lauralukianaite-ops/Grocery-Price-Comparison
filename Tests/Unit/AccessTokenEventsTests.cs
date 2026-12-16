using System.Collections.Generic;
using System.Security.Claims;
using System.Threading.Tasks;
using backend.Authorization;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Http;
using Xunit;

namespace backend.Tests;

public class AccessTokenEventsTests
{
    // Jonas's token with sub google-oauth2|1048 and email jonas@gmail.com passes; without the email (broken Auth0 Action) or without the sub it is rejected, and so is a blank one.
    [Theory]
    [InlineData("google-oauth2|1048", "jonas@gmail.com", false)]
    [InlineData("google-oauth2|1048", null, true)]
    [InlineData(null, "jonas@gmail.com", true)]
    [InlineData("google-oauth2|1048", "", true)]
    [InlineData("   ", "jonas@gmail.com", true)]
    public async Task RejectTokenWithoutUserClaims_RejectsTokenMissingSubOrEmail(string? sub, string? email, bool rejected)
    {
        var claims = new List<Claim>();
        if (sub != null) claims.Add(new Claim("sub", sub));
        if (email != null) claims.Add(new Claim(AccessTokenEvents.EmailClaim, email));
        var scheme = new AuthenticationScheme(JwtBearerDefaults.AuthenticationScheme, null, typeof(JwtBearerHandler));
        var context = new TokenValidatedContext(new DefaultHttpContext(), scheme, new JwtBearerOptions())
        {
            Principal = new ClaimsPrincipal(new ClaimsIdentity(claims, "Bearer"))
        };

        await AccessTokenEvents.RejectTokenWithoutUserClaims(context);

        Assert.Equal(rejected, context.Result?.Failure != null);
    }

    [Fact]
    public async Task RejectTokenWithoutUserClaims_AcceptsMachineTokenWithoutEmail()
    {
        var claims = new List<Claim>
        {
            new Claim("sub", "scraper-app@clients"),
            new Claim("gty", "client-credentials")
        };
        var scheme = new AuthenticationScheme(JwtBearerDefaults.AuthenticationScheme, null, typeof(JwtBearerHandler));
        var context = new TokenValidatedContext(new DefaultHttpContext(), scheme, new JwtBearerOptions())
        {
            Principal = new ClaimsPrincipal(new ClaimsIdentity(claims, "Bearer"))
        };

        await AccessTokenEvents.RejectTokenWithoutUserClaims(context);

        Assert.Null(context.Result?.Failure);
    }
}

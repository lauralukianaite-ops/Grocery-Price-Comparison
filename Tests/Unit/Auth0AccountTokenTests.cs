using System;
using System.Net;
using System.Net.Http;
using System.Security.Claims;
using System.Threading;
using System.Threading.Tasks;
using backend.Authorization;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.IdentityModel.JsonWebTokens;
using Moq;
using Xunit;

namespace backend.Tests;

public class Auth0AccountTokenTests
{
    [Fact]
    public async Task MissingEmailIsLoadedFromTheAuthenticatedUserProfile()
    {
        using var handler = new ProfileResponse("""{"sub":"auth0|shopper","email":"shopper@example.com"}""");
        using var services = CreateServices(handler);
        var context = CreateContext(services);

        await Auth0AccountToken.EnrichAsync(context);

        Assert.Null(context.Result);
        Assert.Equal("shopper@example.com", context.Principal.FindFirst(Auth0AccountToken.EmailClaim)?.Value);
        Assert.Equal("https://tenant.example/userinfo", handler.RequestUrl);
        Assert.Equal(Assert.IsType<JsonWebToken>(context.SecurityToken).EncodedToken, handler.BearerToken);
    }

    [Theory]
    [InlineData("""{"sub":"auth0|different-user","email":"different@example.com"}""")]
    [InlineData("""{"sub":"auth0|shopper"}""")]
    public async Task MissingOrMismatchedProfileCannotAuthorizeAccount(string profile)
    {
        using var handler = new ProfileResponse(profile);
        using var services = CreateServices(handler);
        var context = CreateContext(services);

        await Auth0AccountToken.EnrichAsync(context);

        Assert.NotNull(context.Result?.Failure);
        Assert.Null(context.Principal.FindFirst(Auth0AccountToken.EmailClaim));
    }

    [Fact]
    public async Task ExistingEmailSkipsTheExternalRequest()
    {
        using var handler = new ProfileResponse("{}");
        using var services = CreateServices(handler);
        var context = CreateContext(services);
        ((ClaimsIdentity)context.Principal.Identity).AddClaim(new Claim(Auth0AccountToken.EmailClaim, "shopper@example.com"));

        await Auth0AccountToken.EnrichAsync(context);

        Assert.Null(context.Result);
        Assert.Null(handler.RequestUrl);
    }

    private static ServiceProvider CreateServices(HttpMessageHandler handler)
    {
        var factory = new Mock<IHttpClientFactory>();
        factory.Setup(item => item.CreateClient(Auth0AccountToken.HttpClientName)).Returns(() => new HttpClient(handler, false));
        return new ServiceCollection().AddSingleton(factory.Object).BuildServiceProvider();
    }

    private static TokenValidatedContext CreateContext(IServiceProvider services)
    {
        var http = new DefaultHttpContext { RequestServices = services };
        http.SetEndpoint(new Endpoint(
            _ => Task.CompletedTask,
            new EndpointMetadataCollection(new AuthorizeAttribute(Auth0AccountToken.Policy)),
            "Account"));
        var scheme = new AuthenticationScheme(JwtBearerDefaults.AuthenticationScheme, null, typeof(JwtBearerHandler));
        var options = new JwtBearerOptions { Authority = "https://tenant.example/" };
        var principal = new ClaimsPrincipal(new ClaimsIdentity([new Claim("sub", "auth0|shopper")], "test"));
        var fakeToken = new JsonWebTokenHandler().CreateToken("""{"sub":"auth0|shopper"}""");
        return new TokenValidatedContext(http, scheme, options)
        {
            Principal = principal,
            SecurityToken = new JsonWebToken(fakeToken)
        };
    }

    private sealed class ProfileResponse(string profile) : HttpMessageHandler
    {
        public string RequestUrl { get; private set; }
        public string BearerToken { get; private set; }

        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
        {
            RequestUrl = request.RequestUri?.AbsoluteUri;
            BearerToken = request.Headers.Authorization?.Parameter;
            return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK)
            {
                Content = new StringContent(profile, System.Text.Encoding.UTF8, "application/json")
            });
        }
    }
}

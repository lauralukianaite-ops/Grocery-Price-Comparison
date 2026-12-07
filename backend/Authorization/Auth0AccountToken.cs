using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using Auth0.AuthenticationApi;
using Auth0.Core.Exceptions;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.IdentityModel.JsonWebTokens;
using Newtonsoft.Json;

namespace backend.Authorization;

internal static class Auth0AccountToken
{
    public const string Policy = "AccountUser";
    public const string EmailClaim = "https://grocery-price-comparison-api/email";
    public const string HttpClientName = "Auth0UserInfo";

    public static void Configure(AuthorizationOptions options) =>
        options.AddPolicy(Policy, policy => policy.RequireAuthenticatedUser().RequireClaim("sub").RequireClaim(EmailClaim));

    public static async Task EnrichAsync(TokenValidatedContext context)
    {
        var requiresProfile = context.HttpContext.GetEndpoint()?.Metadata.GetOrderedMetadata<IAuthorizeData>()
            .Any(metadata => metadata.Policy == Policy) == true;
        if (!requiresProfile)
            return;

        if (context.Principal?.Identity is not ClaimsIdentity identity ||
            identity.FindFirst("sub")?.Value is not { Length: > 0 } subject)
        {
            context.Fail("The account token must identify a user.");
            return;
        }

        if (ReadEmail(identity) is not null)
            return;

        var accessToken = context.SecurityToken switch
        {
            JsonWebToken token => token.EncodedToken,
            JwtSecurityToken token => token.RawData,
            _ => null
        };
        if (string.IsNullOrEmpty(accessToken))
        {
            context.Fail("The account token is unavailable.");
            return;
        }

        var requestAborted = context.HttpContext.RequestAborted;
        try
        {
            var factory = context.HttpContext.RequestServices.GetRequiredService<IHttpClientFactory>();
            using var httpClient = factory.CreateClient(HttpClientName);
            using var auth0 = new AuthenticationApiClient(
                new Uri(context.Options.Authority!), new HttpClientAuthenticationConnection(httpClient));
            var profile = await auth0.GetUserInfoAsync(accessToken, requestAborted);

            if (!string.Equals(profile.UserId, subject, StringComparison.Ordinal) || string.IsNullOrWhiteSpace(profile.Email))
            {
                context.Fail("Auth0 did not return an email for the authenticated account.");
                return;
            }

            identity.AddClaim(new Claim(EmailClaim, profile.Email));
        }
        catch (Exception exception) when (exception is ApiException or HttpRequestException or JsonException ||
            exception is OperationCanceledException && !requestAborted.IsCancellationRequested)
        {
            context.Fail("The Auth0 account profile could not be loaded.");
        }
    }

    public static string? ReadEmail(ClaimsIdentity identity) =>
        identity.FindAll(EmailClaim).Select(claim => claim.Value).FirstOrDefault(email => !string.IsNullOrWhiteSpace(email));
}

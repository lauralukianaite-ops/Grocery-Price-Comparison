using Microsoft.AspNetCore.Authentication.JwtBearer;

namespace backend.Authorization;

public static class AccessTokenEvents
{
    public const string EmailClaim = "https://grocery-price-comparison-api/email";

    // A valid token without the user's id or email (missing or blank) can't be used, so it counts as invalid (401).
    public static Task RejectTokenWithoutUserClaims(TokenValidatedContext context)
    {
        var hasSub = !string.IsNullOrWhiteSpace(context.Principal?.FindFirst("sub")?.Value);
        var hasEmail = !string.IsNullOrWhiteSpace(context.Principal?.FindFirst(EmailClaim)?.Value);
        if (!hasSub || !hasEmail)
            context.Fail("The access token has no user id or email.");

        return Task.CompletedTask;
    }
}

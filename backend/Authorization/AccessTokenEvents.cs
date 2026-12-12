using Microsoft.AspNetCore.Authentication.JwtBearer;

namespace backend.Authorization;

public static class AccessTokenEvents
{
    public const string EmailClaim = "https://grocery-price-comparison-api/email";
    private const string MissingUserClaims = "The access token has no user id or email.";

    // A valid token without the user's id or email can't be used, so it counts as invalid (401).
    public static Task RejectTokenWithoutUserClaims(TokenValidatedContext context)
    {
        var hasSub = context.Principal?.FindFirst("sub") != null;
        var hasEmail = context.Principal?.FindFirst(EmailClaim) != null;
        if (!hasSub || !hasEmail)
            context.Fail(MissingUserClaims);

        return Task.CompletedTask;
    }
}

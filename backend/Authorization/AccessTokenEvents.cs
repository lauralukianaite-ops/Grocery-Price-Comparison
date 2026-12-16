using Microsoft.AspNetCore.Authentication.JwtBearer;

namespace backend.Authorization;

public static class AccessTokenEvents
{
    public const string EmailClaim = "https://grocery-price-comparison-api/email";

    // A user's token without an id or email (missing or blank) counts as invalid (401); a machine token has no user, so it passes.
    public static Task RejectTokenWithoutUserClaims(TokenValidatedContext context)
    {
        var isMachineToken = context.Principal?.FindFirst("gty")?.Value == "client-credentials";
        if (isMachineToken)
            return Task.CompletedTask;

        var hasSub = !string.IsNullOrWhiteSpace(context.Principal?.FindFirst("sub")?.Value);
        var hasEmail = !string.IsNullOrWhiteSpace(context.Principal?.FindFirst(EmailClaim)?.Value);
        if (!hasSub || !hasEmail)
            context.Fail("The access token has no user id or email.");

        return Task.CompletedTask;
    }
}

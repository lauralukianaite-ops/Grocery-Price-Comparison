using Microsoft.AspNetCore.Authorization;

namespace backend.Authorization;

public static class SimilarityIndexAuthorization
{
    public const string Policy = "RefreshSimilarityIndex";
    public const string Permission = "refresh:similarity-index";

    public static void Configure(AuthorizationOptions options) =>
        options.AddPolicy(Policy, policy => policy.RequireAuthenticatedUser().RequireClaim("permissions", Permission));
}

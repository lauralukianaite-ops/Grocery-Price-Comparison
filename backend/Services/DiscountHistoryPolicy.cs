namespace backend.Services;

internal static class DiscountHistoryPolicy
{
    public const int LatestPriceMaxAgeDays = 2;
    public const int LongRunningDiscountDays = 30;
    public const int BaselineDays = 30;
    public const int LookbackDays = LatestPriceMaxAgeDays + LongRunningDiscountDays + BaselineDays;
}

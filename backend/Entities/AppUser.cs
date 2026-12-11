namespace backend.Entities;

public class AppUser
{
    public int Id { get; set; }
    public string Auth0Id { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public bool EmailAlertsEnabled { get; set; } = true;
    public bool InAppAlertsEnabled { get; set; } = true;
    public List<SavedBasket> SavedBaskets { get; set; } = new();
}
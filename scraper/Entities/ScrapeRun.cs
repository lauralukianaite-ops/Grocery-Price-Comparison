namespace backend.Entities;

public class ScrapeRun
{
    public int Id { get; set; }
    public string StoreName { get; set; } = string.Empty;
    public DateTime StartedAt { get; set; }
    public DateTime? FinishedAt { get; set; }
    public int ItemsScraped { get; set; }
    public int FailedSaves { get; set; }
    public bool Succeeded { get; set; }
    public string? ErrorMessage { get; set; }
}
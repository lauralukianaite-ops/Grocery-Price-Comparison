namespace backend.DTOs;
public record AlertSettingsDto(
    bool EmailAlertsEnabled,
    bool InAppAlertsEnabled
);

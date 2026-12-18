namespace backend.DTOs;

public record GoogleRouteDto(
    int DestinationIndex,
    int DistanceMeters,
    string? Condition
);

using System.Collections.Generic;
using backend.DTOs;
using backend.Enums;

namespace backend.ValueObjects;

// What CreateAsync answers: which outcome happened, and the basket when one was created.
public record BasketResult(
    BasketOutcome Outcome,
    BasketResponseDto? Basket,
    List<string>? Problems = null
);

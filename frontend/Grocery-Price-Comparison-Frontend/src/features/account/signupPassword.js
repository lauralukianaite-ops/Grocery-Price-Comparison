// Mirror the flexible password policy on the Pricebasket Auth0 database connection.
// The hosted form uses JS string length for the minimum and UTF-8 bytes for the maximum.
export const minimumCharacters = 15;
export const maximumBytes = 72;

export function checkSignupPassword(password, confirmation) {
  const characters = password.length;
  const bytes = new TextEncoder().encode(password).length;
  return {
    characters,
    bytes,
    longEnough: characters >= minimumCharacters,
    tooLarge: bytes > maximumBytes,
    matches: confirmation ? password === confirmation : null,
  };
}

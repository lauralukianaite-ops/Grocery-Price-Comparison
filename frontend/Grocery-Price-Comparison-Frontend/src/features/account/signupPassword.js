// Mirror the flexible password policy on the Pricebasket Auth0 database connection.
// The hosted form uses JS string length for the minimum and UTF-8 bytes for the maximum.
export const minimumCharacters = 15;
const maximumBytes = 72;

export function checkSignupPassword(password, confirmation) {
  const characters = password.length;
  return {
    characters,
    longEnough: characters >= minimumCharacters,
    tooLarge: new TextEncoder().encode(password).length > maximumBytes,
    hasUppercase: /\p{Lu}/u.test(password),
    hasLowercase: /\p{Ll}/u.test(password),
    hasNumber: /\p{Nd}/u.test(password),
    hasSpecial: /[\p{P}\p{S}]/u.test(password),
    matches: confirmation ? password === confirmation : null,
  };
}

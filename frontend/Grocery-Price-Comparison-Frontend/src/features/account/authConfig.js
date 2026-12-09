const env = import.meta.env ?? {};

export const authConfig = {
  domain: env.VITE_AUTH0_DOMAIN?.trim(),
  clientId: env.VITE_AUTH0_CLIENT_ID?.trim(),
  audience: env.VITE_AUTH0_AUDIENCE?.trim(),
  databaseConnection: env.VITE_AUTH0_DATABASE_CONNECTION?.trim() || "Username-Password-Authentication",
};

export const isAccountConfigured = Boolean(authConfig.domain && authConfig.clientId && authConfig.audience);

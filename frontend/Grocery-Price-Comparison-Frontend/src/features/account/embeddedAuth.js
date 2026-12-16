import { authConfig } from "./authConfig.js";

export async function createEmbeddedAuthClient() {
  const { default: auth0 } = await import("auth0-js");
  return new auth0.WebAuth({ domain: authConfig.domain, clientID: authConfig.clientId });
}

export function signUpWithPassword(client, email, password) {
  return new Promise((resolve, reject) => {
    client.signup({ connection: authConfig.databaseConnection, email, password }, (error) => {
      if (error) reject(error);
      else resolve();
    });
  });
}

export function signInWithPassword({ client, loginWithRedirect, returnTo, email, password, checkActive, beforeRedirect }) {
  return loginWithRedirect({
    appState: { returnTo },
    // The React SDK creates and redeems the PKCE transaction. Auth0.js supplies the login ticket.
    openUrl(authorizationUrl) {
      checkActive?.();
      const params = new URL(authorizationUrl).searchParams;
      const state = params.get("state");
      const nonce = params.get("nonce");
      const codeChallenge = params.get("code_challenge");
      const codeChallengeMethod = params.get("code_challenge_method");

      if (params.get("response_type") !== "code" || !state || !nonce || !codeChallenge || codeChallengeMethod !== "S256") {
        throw new Error("Auth0 did not create an authorization code transaction with PKCE.");
      }

      return new Promise((resolve, reject) => {
        client.login({
          email,
          password,
          realm: authConfig.databaseConnection,
          responseType: "code",
          redirectUri: params.get("redirect_uri"),
          scope: params.get("scope"),
          audience: params.get("audience"),
          state,
          nonce,
          codeChallenge,
          codeChallengeMethod,
          onRedirecting(continueSignIn) {
            try {
              checkActive?.();
              beforeRedirect?.(state);
              continueSignIn();
              resolve();
            } catch (error) {
              reject(error);
            }
          },
        }, reject);
      });
    },
  });
}

export function requestPasswordReset(client, email) {
  return new Promise((resolve, reject) => {
    client.changePassword({ connection: authConfig.databaseConnection, email }, (error) => {
      if (error) {
        reject(error);
      } else {
        resolve();
      }
    });
  });
}

import { useEffect, useRef, useState } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import { ArrowLeft, ArrowRight, Mail, ShoppingBasket } from "lucide-react";
import { Link, Navigate, useLocation } from "react-router-dom";
import PageLoadingFallback from "../components/layout/PageLoadingFallback";
import { Button, buttonVariants } from "../components/ui/button";
import { Card, CardContent, CardHeader } from "../components/ui/card";
import { Input } from "../components/ui/input";
import { isAccountConfigured } from "../features/account/authConfig";
import {
  createEmbeddedAuthClient,
  requestPasswordReset,
  signInWithPassword,
  signUpWithPassword,
} from "../features/account/embeddedAuth";
import { getSignInDestination } from "../features/account/signInDestination";
import { signInRecovery } from "../features/account/signInRecovery";
import { APP_ROUTES } from "../router/routes";

function passwordErrorMessage(error) {
  const code = error?.code ?? error?.error;
  if (["invalid_user_password", "wrong_email_or_password"].includes(code)) {
    return "The email or password is incorrect.";
  }
  if (code === "access_denied" || code === "invalid_grant") {
    return "Sign-in was declined. Check your email and password or continue on Auth0.";
  }
  if (code === "too_many_attempts") return "Too many sign-in attempts. Please try again later.";
  return "Could not sign in with email. Please try again or continue on Auth0.";
}

function signUpErrorMessage(error) {
  const code = error?.code ?? error?.error;
  if (["invalid_password", "password_strength_error", "password_leaked"].includes(code)) {
    return "Choose a stronger, unique password. Try a longer mix of uppercase and lowercase letters, numbers and symbols.";
  }
  if (code === "too_many_attempts" || error?.statusCode === 429) {
    return "Too many attempts. Please try again later.";
  }
  if (code === "signup_disabled") return "Account creation is currently unavailable.";
  return "Could not create an account. Check your details or sign in if you already have an account.";
}

export default function SignInPage() {
  const { error, isAuthenticated, isLoading, loginWithRedirect } = useAuth0();
  const { state } = useLocation();
  const returnTo = getSignInDestination(state?.returnTo, window.location.origin);
  const reauthenticate = state?.reauthenticate === true;
  const [creatingAccount, setCreatingAccount] = useState(false);
  const emailInput = useRef(null);
  const [pendingAction, setPendingAction] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const formError = feedback?.error ?? (error && !feedback ? "Could not complete sign-in. Please try again." : null);

  // The router now owns the destination, including after a cancelled callback.
  useEffect(() => { signInRecovery.clear(); }, []);

  if (isAccountConfigured && isLoading) return <PageLoadingFallback />;
  if (isAccountConfigured && isAuthenticated && !reauthenticate) return <Navigate to={returnTo} replace />;

  async function beginSignIn(options) {
    const appState = reauthenticate ? { returnTo, reauthenticate, operation: state.operation } : { returnTo };
    signInRecovery.start(appState);
    try {
      await loginWithRedirect({ ...options, appState });
    } catch (failure) {
      signInRecovery.clear();
      throw failure;
    }
  }

  function switchMode() {
    setCreatingAccount(!creatingAccount);
    setPasswordVisible(false);
    setFeedback({});
    emailInput.current.focus();
  }

  async function submitCredentials(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const email = data.get("email").trim();
    const password = data.get("password");
    if (creatingAccount && password !== data.get("confirmPassword")) {
      setFeedback({ error: "Passwords do not match. Please try again." });
      form.elements.confirmPassword.focus();
      return;
    }

    form.elements.password.value = "";
    if (creatingAccount) form.elements.confirmPassword.value = "";
    setPasswordVisible(false);
    setPendingAction(creatingAccount ? "Creating your account…" : "Signing in…");
    setFeedback({});

    let accountCreated = false;
    try {
      const client = await createEmbeddedAuthClient();
      if (creatingAccount) {
        await signUpWithPassword(client, email, password);
        accountCreated = true;
        setCreatingAccount(false);
        setPendingAction("Account created. Signing in…");
      }
      await signInWithPassword({
        client,
        loginWithRedirect: beginSignIn,
        returnTo,
        email,
        password,
      });
    } catch (failure) {
      if (accountCreated) {
        setFeedback({ message: "Account created. Automatic sign-in failed. If you received a verification email, follow its link before signing in." });
      } else {
        setFeedback({ error: creatingAccount ? signUpErrorMessage(failure) : passwordErrorMessage(failure) });
      }
    } finally {
      setPendingAction(null);
    }
  }

  async function resetPassword(event) {
    const email = event.currentTarget.form.elements.email;
    if (!email.reportValidity()) return;

    setPendingAction("Requesting a reset link…");
    setFeedback({});
    try {
      const client = await createEmbeddedAuthClient();
      await requestPasswordReset(client, email.value.trim());
      setFeedback({ message: "If an account exists for that email, you’ll receive a reset link." });
    } catch {
      setFeedback({ error: "Could not request a reset link. Please try again or continue on Auth0." });
    } finally {
      setPendingAction(null);
    }
  }

  async function startHostedSignIn(authorizationParams) {
    setPendingAction("Opening sign-in…");
    setFeedback({});
    try {
      await beginSignIn({
        authorizationParams: reauthenticate ? { ...authorizationParams, prompt: "login" } : authorizationParams,
      });
    } catch {
      setFeedback({ error: "Could not open sign-in. Please try again." });
    } finally {
      setPendingAction(null);
    }
  }

  return (
    <main id="main-content" tabIndex={-1} className="bg-muted/40 px-4 py-10 sm:px-6 sm:py-16">
      <div className="mx-auto max-w-md">
        <Link
          to={APP_ROUTES.products}
          onClick={signInRecovery.clear}
          className={buttonVariants({ variant: "ghost", className: "mb-5 -ml-2" })}
        >
          <ArrowLeft aria-hidden="true" />
          Back to products
        </Link>
        <Card className="gap-7 shadow-sm [--card-spacing:--spacing(6)] sm:[--card-spacing:--spacing(8)]">
          <CardHeader className="gap-3">
            <span className="mb-1 grid size-11 place-items-center rounded-xl bg-primary text-primary-foreground">
              <ShoppingBasket className="size-5" aria-hidden="true" />
            </span>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              {creatingAccount ? "Create your account" : "Sign in to Pricebasket"}
            </h1>
            <p className="leading-relaxed text-muted-foreground">
              {creatingAccount
                ? "Save your baskets and travel preferences in Pricebasket."
                : reauthenticate
                  ? "Your session has expired. Sign in again to continue."
                  : "Manage your account and saved travel preferences."}
            </p>
          </CardHeader>
          <CardContent>
            {isAccountConfigured ? (
              <div className="space-y-3">
                <form method="post" onSubmit={submitCredentials}>
                  <fieldset disabled={Boolean(pendingAction)} className="space-y-3">
                    <div className="space-y-1.5">
                      <label className="font-medium" htmlFor="sign-in-email">Email address</label>
                      <Input
                        ref={emailInput}
                        id="sign-in-email"
                        name="email"
                        type="email"
                        autoComplete="username"
                        autoCapitalize="none"
                        required
                        className="h-10"
                      />
                    </div>
                    <div key={creatingAccount ? "signup" : "signin"} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="font-medium" htmlFor="sign-in-password">Password</label>
                        <Button type="button" variant="link" className="h-auto p-0 text-xs" onClick={() => setPasswordVisible((visible) => !visible)}>
                          {passwordVisible ? "Hide password" : "Show password"}
                        </Button>
                      </div>
                      <Input
                        id="sign-in-password"
                        name="password"
                        type={passwordVisible ? "text" : "password"}
                        autoComplete={creatingAccount ? "new-password" : "current-password"}
                        required
                        className="h-10"
                      />
                    </div>
                    {creatingAccount ? (
                      <div className="space-y-1.5">
                        <label className="font-medium" htmlFor="confirm-password">Confirm password</label>
                        <Input
                          id="confirm-password"
                          name="confirmPassword"
                          type={passwordVisible ? "text" : "password"}
                          autoComplete="new-password"
                          required
                          className="h-10"
                        />
                      </div>
                    ) : (
                      <Button type="button" variant="link" className="h-auto p-0 text-xs" onClick={resetPassword}>
                        Reset password
                      </Button>
                    )}
                    <Button type="submit" className="h-11 w-full gap-2">
                      <Mail aria-hidden="true" />
                      {creatingAccount ? "Create account" : "Sign in"}
                      <ArrowRight aria-hidden="true" />
                    </Button>
                  </fieldset>
                </form>
                {pendingAction && <p role="status" className="text-sm text-muted-foreground">{pendingAction}</p>}
                {feedback?.message && <p role="status" className="text-sm text-muted-foreground">{feedback.message}</p>}
                {formError && (
                  <div className="space-y-1">
                    <p role="alert" className="text-sm text-destructive">{formError}</p>
                    {!creatingAccount && (
                      <Button type="button" variant="link" className="h-auto p-0" onClick={() => startHostedSignIn({})}>
                        Continue on Auth0
                      </Button>
                    )}
                  </div>
                )}
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 w-full"
                  disabled={Boolean(pendingAction)}
                  onClick={() => startHostedSignIn({ connection: "google-oauth2" })}
                >
                  Continue with Google
                </Button>
                <div className="flex flex-wrap items-baseline justify-center gap-1 border-t pt-3">
                  <span>{creatingAccount ? "Already have an account?" : "New to Pricebasket?"}</span>
                  <Button
                    type="button"
                    variant="link"
                    className="h-auto p-0"
                    disabled={Boolean(pendingAction)}
                    onClick={switchMode}
                  >
                    {creatingAccount ? "Sign in" : "Create an account"}
                  </Button>
                </div>
              </div>
            ) : (
              <p role="status" className="text-muted-foreground">Sign-in is unavailable in this environment.</p>
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}

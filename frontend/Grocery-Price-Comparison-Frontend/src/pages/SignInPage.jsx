import { useLayoutEffect, useRef, useState } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import { ArrowLeft, ArrowRight, Circle, CircleCheck, CircleX, Mail, ShoppingBasket } from "lucide-react";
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
import { checkSignupPassword, minimumCharacters } from "../features/account/signupPassword";
import { APP_ROUTES } from "../router/routes";

function passwordSignInFeedback(error) {
  const code = error?.code ?? error?.error;
  // Auth0 doesn't distinguish an unknown email from a wrong password here.
  if (["invalid_user_password", "wrong_email_or_password", "access_denied", "invalid_grant"].includes(code)) {
    return {
      error: "This email may not be registered, or the password may be incorrect.",
      offerSignup: true,
    };
  }
  if (code === "too_many_attempts") return { error: "Too many sign-in attempts. Please try again later." };
  return { error: "Could not sign in with email. Please try again." };
}

function signUpErrorMessage(error) {
  const code = error?.code ?? error?.error;
  if (code === "password_leaked") return "This password has appeared in a data breach. Choose a different password.";
  if (code === "invalid_password" || code === "password_strength_error") {
    return "This password was declined. Try a different passphrase that you haven’t used before.";
  }
  if (code === "too_many_attempts" || error?.statusCode === 429) {
    return "Too many attempts. Please try again later.";
  }
  if (code === "signup_disabled") return "Account creation is currently unavailable.";
  return "Could not create an account. Check your details or sign in if you already have an account.";
}

function PasswordRequirement({ met, children, count }) {
  const Icon = met ? CircleCheck : met === false ? CircleX : Circle;
  const color = met ? "text-emerald-700 dark:text-emerald-400" : met === false ? "text-red-700 dark:text-red-400" : "text-muted-foreground";
  return (
    <div className={`flex items-center gap-2 text-xs leading-5 ${color}`}>
      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
      <span className="sr-only">{met ? "Met" : met === false ? "Unmet" : "Pending"}</span>
      <span>{children}</span>
      {count != null && <span aria-hidden="true" className="ml-auto tabular-nums">{count}</span>}
    </div>
  );
}

const emptyChecks = checkSignupPassword("", "");
const signupComplete = "Account created. Automatic sign-in failed. If you received a verification email, follow its link before signing in.";

export default function SignInPage() {
  const { error, isAuthenticated, isLoading, loginWithRedirect } = useAuth0();
  const { state } = useLocation();
  const returnTo = getSignInDestination(state?.returnTo, window.location.origin);
  const reauthenticate = state?.reauthenticate === true;
  const [creatingAccount, setCreatingAccount] = useState(false);
  const [checks, setChecks] = useState(emptyChecks);
  const emailInput = useRef(null);
  const lifetime = useRef(null);
  const [pendingAction, setPendingAction] = useState(null);
  const [createdEmail] = useState(() => signInRecovery.signupEmail(state?.callbackState));
  const [feedback, setFeedback] = useState(createdEmail ? { message: signupComplete } : null);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const formError = feedback?.error ?? (error && !feedback ? "Could not complete sign-in. Please try again." : null);
  const invalidLength = checks.tooLarge || (feedback?.submitted && !checks.longEnough);

  useLayoutEffect(() => {
    lifetime.current = new AbortController();
    // The router now owns the destination, including after a cancelled callback.
    signInRecovery.clear();
    function onPageHide() {
      lifetime.current.abort();
    }
    function onPageShow(event) {
      // Back can restore the still-disabled form from the browser's page cache.
      if (event.persisted) {
        lifetime.current = new AbortController();
        signInRecovery.clear();
        setPendingAction(null);
      }
    }
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
      lifetime.current.abort();
      signInRecovery.clear();
    };
  }, []);

  if (isAccountConfigured && isLoading) return <PageLoadingFallback />;
  if (isAccountConfigured && isAuthenticated && !reauthenticate) return <Navigate to={returnTo} replace />;

  async function beginSignIn(options) {
    const { signal } = lifetime.current;
    signal.throwIfAborted();
    const appState = reauthenticate ? { returnTo, reauthenticate, operation: state.operation } : { returnTo };
    signInRecovery.start(appState);
    try {
      await loginWithRedirect({ ...options, appState });
    } catch (failure) {
      if (!signal.aborted) signInRecovery.clear();
      throw failure;
    }
  }

  function switchMode() {
    setCreatingAccount(!creatingAccount);
    setChecks(emptyChecks);
    setPasswordVisible(false);
    setFeedback({});
    emailInput.current.focus();
  }

  function updateSignupChecks(event) {
    const { password, confirmPassword } = event.currentTarget.elements;
    setChecks(checkSignupPassword(password.value, confirmPassword.value));
    if (feedback?.error || feedback?.submitted) setFeedback({});
  }

  async function submitCredentials(event) {
    event.preventDefault();
    if (pendingAction) return;
    const controller = lifetime.current;
    const { signal } = controller;
    const formPath = window.location.pathname;
    function checkActive() {
      // The URL can change before React unmounts the form during a route transition.
      if (window.location.pathname !== formPath) controller.abort();
      signal.throwIfAborted();
    }
    const form = event.currentTarget;
    const data = new FormData(form);
    const email = data.get("email").trim();
    const password = data.get("password");
    if (creatingAccount) {
      // Recheck the submitted values, including autofill that did not fire an input event.
      const current = checkSignupPassword(password, data.get("confirmPassword"));
      if (!current.longEnough || current.tooLarge || !current.matches) {
        setChecks(current);
        setFeedback({ submitted: true });
        const invalid = !current.longEnough || current.tooLarge ? form.elements.password : form.elements.confirmPassword;
        invalid.focus();
        return;
      }
      form.elements.confirmPassword.value = "";
      setChecks(emptyChecks);
    }

    form.elements.password.value = "";
    setPasswordVisible(false);
    setPendingAction(creatingAccount ? "Creating your account…" : "Signing in…");
    setFeedback({});

    let accountCreated = false;
    try {
      const client = await createEmbeddedAuthClient();
      checkActive();
      if (creatingAccount) {
        await signUpWithPassword(client, email, password);
        checkActive();
        accountCreated = true;
        setCreatingAccount(false);
        setPendingAction("Account created. Signing in…");
      }
      // The SDK resolves when navigation starts. Keep the form locked until we leave.
      await signInWithPassword({
        client,
        loginWithRedirect: beginSignIn,
        returnTo,
        email,
        password,
        checkActive,
        beforeRedirect: accountCreated ? (callbackState) => signInRecovery.rememberSignup(callbackState, email) : undefined,
      });
    } catch (failure) {
      if (signal.aborted) return;
      setPendingAction(null);
      if (accountCreated) {
        setFeedback({ message: signupComplete });
      } else {
        setFeedback(creatingAccount ? { error: signUpErrorMessage(failure) } : passwordSignInFeedback(failure));
      }
    }
  }

  async function resetPassword(event) {
    const { signal } = lifetime.current;
    const email = event.currentTarget.form.elements.email;
    if (!email.reportValidity()) return;

    setPendingAction("Requesting a reset link…");
    setFeedback({});
    try {
      const client = await createEmbeddedAuthClient();
      signal.throwIfAborted();
      await requestPasswordReset(client, email.value.trim());
      if (signal.aborted) return;
      setFeedback({ message: "If an account exists for that email, you’ll receive a reset link." });
    } catch {
      if (!signal.aborted) setFeedback({ error: "Could not request a reset link. Please try again." });
    } finally {
      if (!signal.aborted) setPendingAction(null);
    }
  }

  async function signInWithGoogle() {
    setPendingAction("Opening sign-in…");
    setFeedback({});
    try {
      const authorizationParams = { connection: "google-oauth2" };
      if (reauthenticate) authorizationParams.prompt = "login";
      await beginSignIn({ authorizationParams });
    } catch {
      setPendingAction(null);
      setFeedback({ error: "Could not open sign-in. Please try again." });
    }
  }

  const switchModeButton = (
    <Button
      type="button"
      variant="link"
      className="h-auto p-0"
      disabled={Boolean(pendingAction)}
      onClick={switchMode}
    >
      {creatingAccount ? "Sign in" : "Create an account"}
    </Button>
  );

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
                <form method="post" onSubmit={submitCredentials} onInput={creatingAccount ? updateSignupChecks : undefined}>
                  <fieldset disabled={Boolean(pendingAction)} className="space-y-3">
                    <div className="space-y-1.5">
                      <label className="font-medium" htmlFor="sign-in-email">Email address</label>
                      <Input
                        ref={emailInput}
                        id="sign-in-email"
                        name="email"
                        type="email"
                        defaultValue={createdEmail}
                        onChange={() => { if (feedback?.offerSignup) setFeedback({}); }}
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
                        aria-describedby={creatingAccount ? "password-requirements" : undefined}
                        aria-invalid={invalidLength || undefined}
                        required
                        className="h-10"
                      />
                      {creatingAccount && (
                        <div id="password-requirements" aria-live="polite" className="space-y-1 pt-1">
                          <PasswordRequirement
                            met={checks.longEnough || (feedback?.submitted ? false : null)}
                            count={checks.longEnough ? `${checks.characters} typed` : `${minimumCharacters - checks.characters} more`}
                          >
                            At least {minimumCharacters} characters
                          </PasswordRequirement>
                          {checks.tooLarge && (
                            <PasswordRequirement met={false}>This password is too long. Shorten it to continue.</PasswordRequirement>
                          )}
                          <p className="pt-1 text-xs font-medium">Optional password tips</p>
                          <PasswordRequirement met={checks.hasUppercase || null}>At least one uppercase letter</PasswordRequirement>
                          <PasswordRequirement met={checks.hasLowercase || null}>At least one lowercase letter</PasswordRequirement>
                          <PasswordRequirement met={checks.hasNumber || null}>At least one number</PasswordRequirement>
                          <PasswordRequirement met={checks.hasSpecial || null}>At least one special character (e.g. ! @ #)</PasswordRequirement>
                        </div>
                      )}
                    </div>
                    {creatingAccount ? (
                      <div className="space-y-1.5">
                        <label className="font-medium" htmlFor="confirm-password">Confirm password</label>
                        <Input
                          id="confirm-password"
                          name="confirmPassword"
                          type={passwordVisible ? "text" : "password"}
                          autoComplete="new-password"
                          aria-describedby="password-match"
                          aria-invalid={checks.matches === false || undefined}
                          required
                          className="h-10"
                        />
                        <div id="password-match" aria-live="polite">
                          <PasswordRequirement met={checks.matches}>
                            {checks.matches === null ? "Passwords must match" : checks.matches ? "Passwords match" : "Passwords do not match"}
                          </PasswordRequirement>
                        </div>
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
                    {feedback?.offerSignup && switchModeButton}
                  </div>
                )}
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 w-full"
                  disabled={Boolean(pendingAction)}
                  onClick={signInWithGoogle}
                >
                  Continue with Google
                </Button>
                {!feedback?.offerSignup && (
                  <div className="flex flex-wrap items-baseline justify-center gap-1 border-t pt-3">
                    <span>{creatingAccount ? "Already have an account?" : "New to Pricebasket?"}</span>
                    {switchModeButton}
                  </div>
                )}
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

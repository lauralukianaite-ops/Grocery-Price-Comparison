import { useId, useState } from "react";
import { useAuth0 } from "@auth0/auth0-react";
import { Link } from "react-router-dom";
import { Button, buttonVariants } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { APP_ROUTES } from "../../../router/routes";
import { isAccountConfigured } from "../../account/authConfig";
import { useSubmitPriceReport } from "../model/useSubmitPriceReport";

export default function PriceReportForm(props) {
  const { isAuthenticated, isLoading, user } = useAuth0();
  if (!isAccountConfigured) {
    return <p className="text-sm text-muted-foreground">Sign-in is unavailable. You can still read reports.</p>;
  }
  if (isLoading) return <p role="status">Checking sign-in…</p>;
  if (!isAuthenticated || !user?.sub) {
    return (
      <Link to={APP_ROUTES.signIn} state={{ returnTo: props.returnTo }} className={buttonVariants({ variant: "outline" })}>
        Sign in to report a price
      </Link>
    );
  }

  return <ReportEntry key={user.sub} {...props} />;
}

function ReportEntry({ itemId, storeId, refresh, returnTo }) {
  const { loginWithRedirect } = useAuth0();
  const { input, edit, status, submit } = useSubmitPriceReport({ itemId, storeId, refresh });
  const [loginFailed, setLoginFailed] = useState(false);
  const inputId = useId();
  const pending = status.kind === "pending";
  const invalid = status.kind === "invalid";

  if (status.kind === "saved" || status.kind === "duplicate") {
    return (
      <p role="status" className="rounded-lg bg-muted p-3 font-medium">
        {status.kind === "saved" ? "Your price report was submitted." : status.message}
      </p>
    );
  }

  if (status.kind === "expired") {
    // The local account may still look signed in, in which case /sign-in redirects straight back.
    return (
      <div className="space-y-2">
        <p role="alert">{loginFailed ? "Could not open sign-in. Please try again." : "Your session has expired."}</p>
        <Button type="button" onClick={() => loginWithRedirect({
          appState: { returnTo }, authorizationParams: { prompt: "login" },
        }).catch(() => setLoginFailed(true))}>Sign in again</Button>
      </div>
    );
  }

  return (
    <form
      className="space-y-2 border-t border-border pt-3 sm:pt-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <label htmlFor={inputId} className="font-medium">Price you saw (€)</label>
      <div className="mt-2 flex flex-wrap gap-2">
        <Input
          id={inputId}
          className="h-9 flex-1 basis-24"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0,00"
          value={input}
          onChange={(event) => edit(event.target.value)}
          disabled={pending}
          aria-invalid={invalid}
          aria-describedby={invalid ? `${inputId}-error` : undefined}
        />
        <Button type="submit" size="lg" disabled={pending || !input.trim()}>
          {pending ? "Submitting…" : "Submit report"}
        </Button>
      </div>
      {status.message && <p id={`${inputId}-error`} role="alert" className="text-destructive">{status.message}</p>}
      <p className="text-xs text-muted-foreground">One report per product and store each day.</p>
    </form>
  );
}

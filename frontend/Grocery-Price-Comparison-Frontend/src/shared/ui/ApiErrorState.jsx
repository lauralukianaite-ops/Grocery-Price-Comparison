import { ArrowLeft, CircleAlert, Clock3, CloudOff, LockKeyhole, RotateCw, ShieldAlert } from "lucide-react";
import { Alert } from "../../components/ui/alert";
import { Button } from "../../components/ui/button";
import { classifyApiError } from "../api/apiErrors";

const signIn = {
  icon: LockKeyhole,
  title: "Sign in again",
  message: "Your session has expired. Sign in again to continue.",
  action: "sign-in",
};

const feedback = {
  server: {
    icon: CircleAlert,
    title: "Something went wrong",
    message: "We couldn't complete your request. Please try again.",
    action: "retry",
  },
  network: {
    icon: CloudOff,
    title: "Couldn't connect to the server",
    message: "Check your connection or try again in a moment.",
    action: "retry",
  },
  timeout: {
    icon: Clock3,
    title: "The request took too long",
    message: "We didn't receive a response in time.",
    action: "retry",
  },
  forbidden: {
    icon: LockKeyhole,
    title: "Access denied",
    message: "You don't have permission to access this resource.",
    action: "back",
  },
  unauthorized: signIn,
  "session-expired": signIn,
  "verification-failed": {
    icon: ShieldAlert,
    title: "We couldn't verify your account",
    message: "Please sign out and try again later.",
  },
  unknown: {
    icon: CircleAlert,
    title: "Request failed",
    message: "We couldn't complete your request.",
  },
};

// Callers own the operation and supply Retry only when repeating it is safe.
export default function ApiErrorState({
  error,
  kind = error && classifyApiError(error),
  variant = "inline",
  message,
  onRetry,
  retryLabel = "Retry",
  isRetrying = false,
  onBack,
  onSignIn,
  children,
}) {
  if (!kind || kind === "cancelled") return null;

  const { icon: Icon, title, message: defaultMessage, action } = feedback[kind] ?? feedback.unknown;
  const page = variant === "page";
  const Heading = page ? "h1" : "p";
  const notice = (
    <div role="alert" className={page ? "space-y-3" : "flex min-w-0 flex-1 items-start gap-3"}>
      <Icon aria-hidden="true" className={page ? "mx-auto size-9" : "mt-0.5 size-5 shrink-0"} />
      <div className="min-w-0 space-y-1">
        <Heading className={page ? "text-2xl font-semibold tracking-tight" : "font-medium"}>{title}</Heading>
        <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{message ?? defaultMessage}</p>
      </div>
    </div>
  );

  let controls = children;
  if (action === "retry" && onRetry) {
    controls = (
      <Button type="button" variant={page ? "default" : "outline"} onClick={onRetry}
        disabled={isRetrying} aria-busy={isRetrying}>
        <RotateCw aria-hidden="true" className={isRetrying ? "motion-safe:animate-spin" : undefined} />
        {isRetrying ? "Retrying…" : retryLabel}
      </Button>
    );
  } else if (action === "back" && onBack) {
    controls = <Button type="button" variant="outline" onClick={onBack}><ArrowLeft aria-hidden="true" />Go back</Button>;
  } else if (action === "sign-in" && onSignIn) {
    controls = <Button type="button" onClick={onSignIn}>Sign in</Button>;
  }

  if (page) {
    return (
      <div className="mx-auto max-w-md space-y-6 px-4 py-16 text-center">
        {notice}
        {controls && <div className="flex flex-wrap justify-center gap-2">{controls}</div>}
      </div>
    );
  }

  return (
    <Alert role="group" className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
      {notice}
      {controls && <div className="flex flex-wrap gap-2">{controls}</div>}
    </Alert>
  );
}

import { useId, useLayoutEffect, useRef, useState } from "react";
import { Bell, Check, LoaderCircle, Mail } from "lucide-react";
import { useBeforeUnload, useBlocker } from "react-router-dom";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "../../../components/ui/alert-dialog";
import { Button } from "../../../components/ui/button";
import { Switch } from "../../../components/ui/switch";
import { APP_ROUTES } from "../../../router/routes";
import ApiErrorState from "../../../shared/ui/ApiErrorState";
import { useAlertSettings } from "../model/useWatchlistSession";

function UnsavedSettingsPrompt() {
  const keepEditing = useRef(null);
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    nextLocation.pathname !== APP_ROUTES.signIn &&
    (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search));

  useBeforeUnload((event) => {
    event.preventDefault();
    event.returnValue = true;
  });

  if (blocker.state !== "blocked") return null;
  return (
    <AlertDialog open onOpenChange={(open) => { if (!open) blocker.reset(); }}>
      <AlertDialogContent initialFocus={keepEditing} className="w-[calc(100%-2rem)]">
        <AlertDialogHeader>
          <AlertDialogTitle>Discard changes?</AlertDialogTitle>
          <AlertDialogDescription>Your changes to price notifications haven’t been saved.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="border-border">
          <AlertDialogCancel ref={keepEditing} className="min-h-11">Keep editing</AlertDialogCancel>
          <AlertDialogAction variant="destructive" className="min-h-11 bg-red-50 text-red-700 hover:bg-red-100" onClick={blocker.proceed}>
            Discard changes
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function Channel({ icon: Icon, label, description, checked, disabled, onChange }) {
  const id = useId();
  return (
    <label className="flex cursor-pointer items-center gap-3 p-4 has-data-disabled:cursor-default sm:gap-4 sm:p-6">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-muted">
        <Icon aria-hidden="true" className="size-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span id={id} className="block font-medium">{label}</span>
        <span id={`${id}-description`} className="mt-1 block text-muted-foreground">{description}</span>
      </span>
      <Switch
        aria-labelledby={id}
        aria-describedby={`${id}-description`}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
      />
    </label>
  );
}

function SettingsFields({ preferences, onDirtyChange }) {
  const { settings, canSaveTarget: ready, isSaving, isRefreshing, save, saveError, unconfirmed, refresh } = preferences;
  const [draft, setDraft] = useState(null);
  const [submitted, setSubmitted] = useState(false);
  const values = draft ?? settings;
  const dirty = values.emailAlertsEnabled !== settings.emailAlertsEnabled ||
    values.inAppAlertsEnabled !== settings.inAppAlertsEnabled;
  const enabled = values.emailAlertsEnabled || values.inAppAlertsEnabled;

  useLayoutEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  function change(channel, checked) {
    setSubmitted(false);
    setDraft({ ...values, [channel]: checked });
  }

  async function submit(event) {
    event.preventDefault();
    if (!ready || !dirty) return;
    setSubmitted(true);
    const result = await save(values);
    if (result.status === "success") setDraft(null);
  }

  return (
    <form onSubmit={submit} aria-label="Price notifications" className="divide-y divide-border">
      {dirty && !isSaving && !onDirtyChange && <UnsavedSettingsPrompt />}
      <Channel
        icon={Mail}
        label="Email alerts"
        description="We’ll send a summary of matching offers to your account email address."
        checked={values.emailAlertsEnabled}
        disabled={!ready}
        onChange={(checked) => change("emailAlertsEnabled", checked)}
      />
      <Channel
        icon={Bell}
        label="In-app alerts"
        description="See alerts in your watchlist and the unread count on your account page."
        checked={values.inAppAlertsEnabled}
        disabled={!ready}
        onChange={(checked) => change("inAppAlertsEnabled", checked)}
      />
      {unconfirmed ? (
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-6">
          <p role="alert">We couldn’t confirm your changes.</p>
          <Button type="button" variant="outline" onClick={refresh} disabled={isRefreshing}>
            {isRefreshing ? "Checking…" : "Check again"}
          </Button>
        </div>
      ) : submitted && dirty && ready && (
        <div className="p-4 sm:px-6">
          {saveError ? (
            <ApiErrorState error={saveError} message={saveError.status === 403 ? undefined : "Couldn’t save settings. Try again."} />
          ) : (
            <p role="alert">Your changes haven’t been saved. Review them and try again.</p>
          )}
        </div>
      )}
      <div className="flex flex-col gap-4 bg-muted/40 p-4 min-[601px]:flex-row min-[601px]:items-center sm:px-6">
        <div className="flex-1 space-y-1 text-[13px] text-muted-foreground" role="status">
          <p>{enabled ? "Changes apply to future price checks." : "Notifications are off. Prices are still tracked."}</p>
          {submitted && !dirty && ready && (
            <p className="flex items-center gap-1 font-medium text-foreground">
              <Check className="size-4" aria-hidden="true" /> Notification settings saved.
            </p>
          )}
          {isRefreshing && <p>Checking notification settings…</p>}
        </div>
        <Button type="submit" className="min-h-11 px-4" disabled={!dirty || !ready} aria-busy={isSaving}>
          {isSaving && <LoaderCircle aria-hidden="true" className="motion-safe:animate-spin" />}
          {isSaving ? "Saving…" : "Save settings"}
        </Button>
      </div>
    </form>
  );
}

export default function AlertSettingsForm({ optional = false, onDirtyChange }) {
  const preferences = useAlertSettings({ optional });
  const { subject, settings, isLoading, error, unconfirmed, refresh } = preferences;
  if (!subject) return <ApiErrorState kind="verification-failed" />;

  return (
    <section className="divide-y divide-border overflow-hidden rounded-2xl border border-border text-sm">
      <header className="space-y-1 p-4 sm:p-6">
        <h2 className="text-lg font-semibold tracking-tight">Price notifications</h2>
        <p className="text-muted-foreground">Choose how to receive alerts for all target prices on your account.</p>
      </header>
      {isLoading && <p className="p-4 text-muted-foreground sm:p-6" role="status">Loading notification settings…</p>}
      {error && !unconfirmed && (
        <div className="p-4 sm:p-6">
          <ApiErrorState error={error} onRetry={refresh}
            message={error.status === 403 ? undefined : "Couldn’t load notification settings."} />
        </div>
      )}
      {settings && <SettingsFields key={subject} preferences={preferences} onDirtyChange={onDirtyChange} />}
    </section>
  );
}

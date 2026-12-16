import { useId, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { useBeforeUnload, useBlocker } from "react-router-dom";
import { Button } from "../../../components/ui/button";
import { Input } from "../../../components/ui/input";
import { APP_ROUTES } from "../../../router/routes";
import { formatPrice } from "../../catalog/productFormatting";
import { useAlertSettings } from "../model/useWatchlistSession";
import { parseTargetPrice, resolveWatchPrice } from "../model/watchlistPrices";
import AlertSettingsForm from "./AlertSettingsForm";
import StoreChooser from "./StoreChooser";
import WatchDialogFrame from "./WatchDialogFrame";
import { useWatchChange } from "./useWatchChange";

const validation = {
  "invalid-format": "Enter a price like 1,20.",
  "non-positive": "Enter a price greater than zero.",
  "too-many-decimals": "Use no more than two decimal places.",
  "above-maximum": "The highest target is 99 999 999,99 €.",
};

function NotificationSummary({ preferences, atTarget, onManage }) {
  const { settings, canSaveTarget, isLoading, isRefreshing, refresh } = preferences;
  if (isLoading || isRefreshing) return <p role="status">Checking notification settings…</p>;
  if (!canSaveTarget) {
    return (
      <div className="rounded-xl bg-muted p-3 text-[13px]">
        <p role="alert">Couldn’t verify notification settings. You can still track the price without a target.</p>
        <Button type="button" className="mt-2 min-h-11" variant="outline" onClick={refresh}>Retry</Button>
      </div>
    );
  }
  const channels = [settings.emailAlertsEnabled && "email", settings.inAppAlertsEnabled && "in-app"].filter(Boolean);
  return (
    <div className="rounded-xl bg-muted px-4 pt-3 pb-1 text-[13px]">
      {channels.length ? (
        <>
          <p>Enabled for all targets · {channels.join(" and ")} alerts.</p>
          {atTarget && <p>Already at target. Alerts depend on the next price check.</p>}
        </>
      ) : <p>Notifications are off. Your target will still be saved.</p>}
      <button type="button" className="min-h-11 font-medium underline underline-offset-2" onClick={onManage}>
        Manage settings
      </button>
    </div>
  );
}

function targetText(watch) {
  return watch?.targetPrice == null ? "" : watch.targetPrice.toFixed(2).replace(".", ",");
}

export default function WatchDialog({
  watch, product, options = [], initialStoreId, unavailableOffer, onClose, finalFocus, optional = false,
}) {
  const id = useId();
  const input = useRef(null);
  const firstRadio = useRef(null);
  const back = useRef(null);
  const keep = useRef(null);
  const [selected, setSelected] = useState(() => options.find((option) => option.storeId === initialStoreId)
    ?? (options.length === 1 && !unavailableOffer ? options[0] : null));
  const [nextStore, setNextStore] = useState(null);
  const entry = watch ?? selected?.watch ?? selected;
  const adding = entry && !entry.id;
  const chooser = options.length > 1 || unavailableOffer;
  const [draft, setDraft] = useState(null);
  const [touched, setTouched] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsDirty, setSettingsDirty] = useState(false);
  const [discard, setDiscard] = useState(false);
  const preferences = useAlertSettings({ optional });
  const { current, pending, missing, duplicate, problem, submit, checkAgain, resetAttempt, refreshing, retryRefresh } =
    useWatchChange(entry, onClose, optional);
  // Follow the session until the shopper edits. Keep the saved value they started from.
  const savedTarget = current?.targetPrice ?? null;
  const text = draft?.text ?? targetText(current);
  const { value, error } = parseTargetPrice(text);
  const { currentPrice, status } = resolveWatchPrice({
    watch: adding ? null : current, offer: selected?.offer,
  }, value ?? null);
  const dirty = !!entry && !missing && value !== savedTarget;
  const conflict = dirty && !adding && draft?.base !== savedTarget;
  const verifying = Boolean(entry?.id && !missing && !checkAgain && (refreshing || retryRefresh));
  const busy = pending || preferences.isSaving;
  // Saving notification settings leaves the target draft unsaved.
  const unsaved = (dirty && !pending) || (settingsDirty && !preferences.isSaving);
  const blocker = useBlocker(({ nextLocation }) => unsaved && nextLocation.pathname !== APP_ROUTES.signIn);
  const leaving = blocker.state === "blocked";
  const confirming = discard || leaving;
  const disabled = busy || !entry || !!duplicate || verifying || conflict ||
    (!adding && !dirty) || (value != null && !preferences.canSaveTarget);

  useBeforeUnload((event) => {
    if (unsaved) {
      event.preventDefault();
      event.returnValue = true;
    }
  });

  useLayoutEffect(() => {
    const target = confirming ? keep : settingsOpen ? back : input.current ? input : firstRadio;
    target.current?.focus();
  }, [confirming, settingsOpen]);

  function changeTarget(text) {
    setDraft({ text, base: conflict ? draft.base : savedTarget });
  }

  function choose(option) {
    setSelected(option);
    setDraft(null);
    setTouched(false);
    setNextStore(null);
    setDiscard(false);
    resetAttempt();
  }

  function selectStore(option) {
    if (dirty) {
      setNextStore(option);
      setDiscard(true);
    } else choose(option);
  }

  function discardChanges() {
    if (leaving) blocker.proceed();
    else if (nextStore) choose(nextStore);
    else if (settingsOpen) returnToWatch();
    else onClose();
  }

  function returnToWatch() {
    setSettingsOpen(false);
    setSettingsDirty(false);
    setDiscard(false);
  }

  function dismiss() {
    if (confirming) {
      if (leaving) blocker.reset();
      setNextStore(null);
      setDiscard(false);
    } else if (settingsOpen ? settingsDirty : dirty) setDiscard(true);
    else if (settingsOpen) returnToWatch();
    else onClose();
  }

  function save(event) {
    event.preventDefault();
    if (error) {
      setTouched(true);
      input.current?.focus();
    } else if (!disabled && !checkAgain) {
      submit(adding ? "add" : "update", value);
    }
  }

  // Keep the submit button keyed separately so a discard click cannot turn
  // into a form submission when the editor replaces the confirmation.
  let actions;
  if (confirming) {
    actions = (
      <>
        <Button ref={keep} className="min-h-11" variant="outline" onClick={dismiss}>Keep editing</Button>
        <Button type="button" className="min-h-11 bg-red-700 text-white hover:bg-red-800"
          onClick={discardChanges}>
          Discard changes
        </Button>
      </>
    );
  } else if (settingsOpen) {
    actions = (
      <Button ref={back} className="min-h-11" variant="outline" disabled={busy} onClick={dismiss}>
        <ArrowLeft aria-hidden="true" /> Back to watch
      </Button>
    );
  } else {
    actions = (
      <>
        <Button variant="ghost" className="min-h-11" disabled={busy} onClick={() => onClose()}>Cancel</Button>
        {checkAgain ? (
          <Button className="min-h-11" disabled={busy} onClick={checkAgain}>Check again</Button>
        ) : duplicate ? (
          <Button type="button" className="min-h-11" onClick={() => choose({ ...selected, watch: duplicate })}>
            Edit watch
          </Button>
        ) : (
          <Button key="save-target" type="submit" form={id} className="min-h-11 px-4" disabled={disabled}>
            {pending ? "Saving…" : adding || !entry ? "Add to watchlist" : "Save changes"}
          </Button>
        )}
      </>
    );
  }

  return (
    <WatchDialogFrame
      title={confirming ? "Discard changes?" : settingsOpen ? "Manage settings"
        : !entry ? "Choose a store" : adding ? "Add to watchlist" : "Edit watch"}
      description={confirming ? "Your unsaved changes will be lost." : watch?.itemName ?? product?.name}
      initialFocus={entry ? input : firstRadio} finalFocus={finalFocus} onDismiss={dismiss} busy={busy} actions={actions}
    >
      {settingsOpen ? (
        <div hidden={confirming}>
          <AlertSettingsForm optional={optional} onDirtyChange={setSettingsDirty} />
        </div>
      ) : !confirming && (
        <form id={id} onSubmit={save} className="space-y-4">
          {unavailableOffer && !entry && <p role="status">This offer is no longer available.</p>}
          {chooser ? (
            <StoreChooser options={options} selected={selected} onSelect={selectStore}
              disabled={busy || !!checkAgain} firstRadio={firstRadio} />
          ) : (
            <div className="flex items-start justify-between gap-3">
              <span className="font-medium [overflow-wrap:anywhere]">{entry.storeName}</span>
              <span className="shrink-0 tabular-nums">
                <span className="sr-only">Current price </span>
                {currentPrice == null ? "No recent price" : formatPrice(currentPrice)}
              </span>
            </div>
          )}
          {entry && !duplicate && <div>
            <div className="flex min-h-11 items-center justify-between gap-2">
              <label htmlFor={`${id}-target`} className="font-medium">
                Target price <span className="text-muted-foreground">(optional)</span>
              </label>
              {current?.targetPrice != null && (
                <button type="button" className="min-h-11 shrink-0 underline underline-offset-2 disabled:opacity-50"
                  disabled={busy || missing || !!checkAgain || !text}
                  onClick={() => { changeTarget(""); input.current?.focus(); }}>
                  Clear target
                </button>
              )}
            </div>
            <div className="relative">
              <Input ref={input} id={`${id}-target`} type="text" inputMode="decimal" placeholder="1,20"
                autoComplete="off" className="h-12 pr-10 md:text-base aria-invalid:border-red-700"
                value={text} onChange={(event) => changeTarget(event.target.value)} onBlur={() => setTouched(true)}
                disabled={busy || missing || !!checkAgain} aria-invalid={touched && !!error}
                aria-describedby={`${id}-hint`} />
              <span className="absolute inset-y-0 right-4 flex items-center text-muted-foreground">€</span>
            </div>
            <div id={`${id}-hint`} className="mt-2 text-[13px] text-muted-foreground">
              {touched && error ? <p role="alert" className="text-red-700">{validation[error]}</p>
                : text.trim() ? "Alerts apply when the store price is at or below your target."
                : "Leave blank to track the price without alerts."}
            </div>
          </div>}
          {verifying && (refreshing ? <p role="status">Checking the saved target…</p> : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p role="alert">Couldn’t check the saved target.</p>
              <Button type="button" variant="outline" className="min-h-11" onClick={retryRefresh}>Retry</Button>
            </div>
          ))}
          {conflict && !verifying && !checkAgain && (
            <div className="space-y-2 rounded-xl bg-muted p-3">
              <p role="alert">{savedTarget == null ? "The saved target was cleared."
                : `The saved target changed to ${formatPrice(savedTarget)}.`} Choose which value to use before saving.</p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" className="min-h-11"
                  onClick={() => { setDraft(null); input.current?.focus(); }}>Use saved target</Button>
                <Button type="button" variant="outline" className="min-h-11"
                  onClick={() => { setDraft({ text, base: savedTarget }); input.current?.focus(); }}>Keep my edit</Button>
              </div>
            </div>
          )}
          {!duplicate && text.trim() && <NotificationSummary preferences={preferences} atTarget={status === "target-met"}
            onManage={() => setSettingsOpen(true)} />}
          {problem && <p role="alert" className="text-red-700">{problem}</p>}
        </form>
      )}
    </WatchDialogFrame>
  );
}

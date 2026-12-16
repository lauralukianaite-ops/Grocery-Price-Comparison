import { useRef } from "react";
import { Button } from "../../../components/ui/button";
import WatchDialogFrame from "./WatchDialogFrame";
import { useWatchChange } from "./useWatchChange";

export default function RemoveWatchDialog({ watch, onClose, finalFocus }) {
  const cancel = useRef(null);
  const { pending, missing, problem, submit, checkAgain } = useWatchChange(watch, onClose);
  return (
    <WatchDialogFrame
      confirmation
      title="Remove from watchlist?"
      description={`${watch.itemName} at ${watch.storeName}`}
      initialFocus={cancel}
      finalFocus={finalFocus}
      onDismiss={() => onClose()}
      busy={pending}
      actions={
        <>
          <Button ref={cancel} type="button" variant="outline" className="min-h-11" disabled={pending} onClick={() => onClose()}>
            Cancel
          </Button>
          {checkAgain ? (
            <Button className="min-h-11" disabled={pending} onClick={checkAgain}>Check again</Button>
          ) : (
            <Button type="button" className="min-h-11 bg-red-700 px-4 text-white hover:bg-red-800"
              disabled={pending || missing} onClick={() => submit("remove")}>
              {pending ? "Removing…" : "Remove"}
            </Button>
          )}
        </>
      }
    >
      <p>This also deletes the alert history for this store offer. You can’t undo this.</p>
      {watch.targetPrice != null && (
        <p className="mt-2 text-muted-foreground">To stop alerts and keep the history, clear the target instead.</p>
      )}
      {problem && <p role="alert" className="mt-3 text-red-700">{problem}</p>}
    </WatchDialogFrame>
  );
}

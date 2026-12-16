import { useLayoutEffect, useRef } from "react";
import { X } from "lucide-react";
import { Button } from "../../../components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "../../../components/ui/dialog";

export default function WatchDialogFrame({
  title, description, children, actions, initialFocus, finalFocus, onDismiss, busy, confirmation = false,
}) {
  const popup = useRef(null);

  // Mobile keyboards can shrink the visual viewport without resizing the layout viewport.
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    function resize() {
      const style = popup.current?.style;
      style?.setProperty("--sheet-height", `${viewport.height}px`);
      style?.setProperty("--sheet-bottom", `${Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)}px`);
    }
    resize();
    viewport.addEventListener("resize", resize);
    viewport.addEventListener("scroll", resize);
    return () => {
      viewport.removeEventListener("resize", resize);
      viewport.removeEventListener("scroll", resize);
    };
  }, []);

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) onDismiss(); }}>
      <DialogContent
        ref={popup}
        showCloseButton={false}
        role={confirmation ? "alertdialog" : "dialog"}
        initialFocus={initialFocus}
        finalFocus={finalFocus}
        className="max-h-[calc(100dvh-2rem)] grid-rows-[auto_minmax(0,1fr)_auto] gap-0 overflow-hidden rounded-2xl p-0 motion-reduce:animate-none min-[601px]:max-w-[460px] sm:max-w-[460px] max-[601px]:top-auto max-[601px]:bottom-[var(--sheet-bottom,0px)] max-[601px]:max-h-[var(--sheet-height,100dvh)] max-[601px]:max-w-full max-[601px]:translate-y-0 max-[601px]:rounded-b-none"
      >
        <div className="relative px-5 pt-5 pb-2">
          <DialogTitle className="pr-10 text-xl font-semibold tracking-tight">{title}</DialogTitle>
          <DialogDescription className="mt-2 max-h-[15dvh] overflow-y-auto [overflow-wrap:anywhere]">{description}</DialogDescription>
          <Button type="button" aria-label="Close" variant="ghost" size="icon" className="absolute top-2 right-2 size-11"
            disabled={busy} onClick={onDismiss}>
            <X aria-hidden="true" />
          </Button>
        </div>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-5 py-3">{children}</div>
        <div className="flex flex-wrap items-center justify-end gap-2 px-5 pt-2 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {actions}
        </div>
      </DialogContent>
    </Dialog>
  );
}

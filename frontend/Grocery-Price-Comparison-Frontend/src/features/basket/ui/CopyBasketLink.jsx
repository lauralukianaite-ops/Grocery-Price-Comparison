import { useState } from "react";
import { Link2 } from "lucide-react";
import { Button } from "../../../components/ui/button";
import { getBasketResultRoute } from "../../../router/routes";

export default function CopyBasketLink({ basketId }) {
  const [copyStatus, setCopyStatus] = useState("idle");
  const url = new URL(getBasketResultRoute(basketId), window.location.origin).href;

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(url);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("manual");
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button type="button" variant="outline" onClick={copyLink}>
        <Link2 aria-hidden="true" /> Copy basket link
      </Button>
      {copyStatus === "copied" && <span role="status" className="text-sm">Link copied</span>}
      {copyStatus === "manual" && (
        <input
          className="min-w-0 rounded-md border bg-background px-2 py-1 text-sm"
          aria-label="Basket link"
          value={url}
          readOnly
          onFocus={(event) => event.target.select()}
        />
      )}
    </div>
  );
}

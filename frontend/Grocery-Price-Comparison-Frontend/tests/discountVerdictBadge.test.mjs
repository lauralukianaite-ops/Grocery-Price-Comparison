import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

let server, DiscountVerdictBadge;

before(async () => {
  server = await createServer({
    root: fileURLToPath(new URL("../", import.meta.url)),
    envDir: false,
    server: { middlewareMode: true, ws: false, watch: null },
    optimizeDeps: { noDiscovery: true },
  });
  ({ default: DiscountVerdictBadge } = await server.ssrLoadModule(
    "/src/features/catalog/ui/DiscountVerdictBadge.jsx",
  ));
});

after(() => server?.close());

function badge(verdict, storeName) {
  return renderToStaticMarkup(createElement(DiscountVerdictBadge, { verdict, storeName }));
}

test("each discount verdict has a named button and a decorative icon", () => {
  for (const [verdict, label] of [
    ["Real", "Genuine discount"],
    ["Exaggerated", "Exaggerated discount"],
    ["False", "False discount"],
  ]) {
    const markup = badge(verdict);
    assert.match(markup, /<button[^>]*type="button"/);
    assert.match(markup, /aria-haspopup="dialog"/);
    assert.match(markup, /<svg[^>]*aria-hidden="true"/);
    assert.ok(markup.includes(`>${label}<`));
  }
});

test("the badge can identify a store and omits unverified verdicts", () => {
  assert.match(badge("False", "Rimi"), /False discount at Rimi/);
  for (const verdict of [null, undefined, "Unknown", "constructor"]) {
    assert.equal(badge(verdict, "Rimi"), "");
  }
});

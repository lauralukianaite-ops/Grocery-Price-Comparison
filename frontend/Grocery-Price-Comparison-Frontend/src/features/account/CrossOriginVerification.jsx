import { useEffect } from "react";
import { authConfig, isAccountConfigured } from "./authConfig";
import { createEmbeddedAuthClient } from "./embeddedAuth";

export default function CrossOriginVerification() {
  useEffect(() => {
    const parentOrigin = new URLSearchParams(window.location.hash.slice(1)).get("origin");
    if (!isAccountConfigured || window.parent === window || parentOrigin !== `https://${authConfig.domain}`) {
      return;
    }

    let active = true;
    createEmbeddedAuthClient().then((client) => {
      if (active) client.crossOriginVerification();
    }).catch(() => {
      // Auth0 handles a verification attempt that does not complete.
    });
    return () => { active = false; };
  }, []);

  return null;
}

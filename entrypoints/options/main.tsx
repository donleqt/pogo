import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { browser } from "wxt/browser";
import { Toaster } from "@/components/ui/toast";
import { isOn } from "@/lib/access";
import { storedActions } from "@/lib/actions";
import type { OwnRequest } from "@/lib/ask";
import { storedOpenIn } from "@/lib/thread-bridge";
import { App } from "./app";

createRoot(document.querySelector("#root") as HTMLElement).render(
  <StrictMode>
    <Toaster>
      <App
        savedActions={await storedActions.getValue()}
        savedConnected={Boolean(
          await browser.runtime.sendMessage({
            type: "isConnected",
          } satisfies OwnRequest)
        )}
        savedOn={await isOn()}
        savedOpenIn={await storedOpenIn.getValue()}
      />
    </Toaster>
  </StrictMode>
);

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { browser } from "wxt/browser";
import { isOn } from "@/lib/access";
import { getActions } from "@/lib/actions";
import { getCurrentPage } from "@/lib/page-context";
import { App } from "./app";

const page = await getCurrentPage();

createRoot(document.querySelector("#root") as HTMLElement).render(
  <StrictMode>
    <App
      actions={await getActions(page)}
      page={page}
      savedOn={await isOn()}
      savedReviewCount={await browser.action.getBadgeText({})}
    />
  </StrictMode>
);

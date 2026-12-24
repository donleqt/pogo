import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "wxt";
import { GITHUB } from "./lib/page-context";

export default defineConfig({
  autoIcons: { baseIconPath: "assets/icon.svg" },
  imports: false,
  manifest: {
    commands: {
      "run-first-action": {
        description: "Run the first action",
        suggested_key: { default: "Alt+P" },
      },
    },
    // The shortcut opens the popup, which Chrome allows from this version.
    minimum_chrome_version: "127",
    name: "Pogo: Ask Your Agent About GitHub Pull Requests",
    // Chrome asks for these when the user turns on the review count, never at install.
    optional_host_permissions: [GITHUB],
    optional_permissions: ["alarms"],
    permissions: ["activeTab", "scripting", "storage"],
  },
  modules: ["@wxt-dev/module-react", "@wxt-dev/auto-icons"],
  vite: () => ({ plugins: [tailwindcss()] }),
});

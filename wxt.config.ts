import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "wxt";
import { GITHUB } from "./lib/page-context";

export default defineConfig({
  autoIcons: { baseIconPath: "assets/icon.svg" },
  imports: false,
  manifest: {
    commands: {
      "run-first-action": {
        description: "Ask about the selected lines, or run the first action",
        suggested_key: { default: "Alt+P" },
      },
    },
    minimum_chrome_version: "127",
    name: "Pogo: Ask Your Agent About GitHub Pull Requests",
    // Chrome asks for these when the user turns on asking and the review count, never at install.
    optional_host_permissions: [GITHUB],
    optional_permissions: ["alarms"],
    permissions: ["activeTab", "scripting", "storage"],
  },
  modules: ["@wxt-dev/module-react", "@wxt-dev/auto-icons"],
  vite: () => ({ plugins: [tailwindcss()] }),
});

import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "wxt";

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
    permissions: ["activeTab", "scripting", "storage"],
  },
  modules: ["@wxt-dev/module-react", "@wxt-dev/auto-icons"],
  vite: () => ({ plugins: [tailwindcss()] }),
});

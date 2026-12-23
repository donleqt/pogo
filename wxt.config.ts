import { defineConfig } from "wxt";

export default defineConfig({
  autoIcons: { baseIconPath: "assets/icon.svg" },
  imports: false,
  manifest: {
    name: "Pogo",
    permissions: ["activeTab", "storage"],
  },
  modules: ["@wxt-dev/module-react", "@wxt-dev/auto-icons"],
});

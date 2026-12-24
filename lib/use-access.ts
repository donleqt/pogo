import { useEffect, useState } from "react";
import { browser } from "wxt/browser";
import { isOn } from "./access";

/** Follows the switch, which moves when Chrome gives or removes the access, here or in its own settings. */
export const useAccess = (saved: boolean) => {
  const [on, setOn] = useState(saved);
  useEffect(() => {
    const update = async () => setOn(await isOn());
    browser.permissions.onAdded.addListener(update);
    browser.permissions.onRemoved.addListener(update);
    return () => {
      browser.permissions.onAdded.removeListener(update);
      browser.permissions.onRemoved.removeListener(update);
    };
  }, []);
  return on;
};

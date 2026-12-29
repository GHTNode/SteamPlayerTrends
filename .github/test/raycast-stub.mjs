// These tests live in .github because `ray publish` leaves that folder out of the Store copy.
// @raycast/api and utils only load inside Raycast, so tests get a stand-in whose LocalStorage is globalThis.stored.
import { registerHooks } from "node:module";

globalThis.stored = {};
globalThis.toasts = [];
const stub = `
export const Color = { SecondaryText: "grey", Green: "green", Red: "red" };
export const LaunchType = { UserInitiated: "userInitiated", Background: "background" };
export const environment = { get launchType() { return globalThis.launchType; } };
export const getPreferenceValues = () => globalThis.preferences ?? {};
export const showFailureToast = async (error, { title }) => { globalThis.toasts.push(title + ": " + error.message); };
export const LocalStorage = {
  allItems: async () => ({ ...globalThis.stored }),
  getItem: async (key) => globalThis.stored[key],
  setItem: async (key, value) => { globalThis.stored[key] = value; },
  removeItem: async (key) => { delete globalThis.stored[key]; },
};`;
registerHooks({
  resolve: (specifier, context, next) =>
    specifier.startsWith("@raycast/")
      ? { url: `data:text/javascript,${encodeURIComponent(stub)}`, shortCircuit: true }
      : next(/^\.\/[\w-]+$/.test(specifier) ? `${specifier}.ts` : specifier, context),
});

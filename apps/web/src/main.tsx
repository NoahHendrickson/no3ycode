/* fork:begin fork-side-chat — see .fork/customizations.yaml#fork-side-chat
   First import: it isolates the side chat window's localStorage writes
   before any persisted store loads. */
import "./custom/sideChat/surface";
/* fork:end fork-side-chat */
import React from "react";
import ReactDOM from "react-dom/client";

import "@fontsource-variable/inter";
import "./index.css";
/* fork:begin fork-marker — see .fork/customizations.yaml#fork-marker */
import "./theme.custom.css";
import "./theme.custom.split-threads.css";
import "./theme.custom.palettes.css";
import { applyForkMarker } from "./custom/forkMarker";
/* fork:end fork-marker */
/* fork:begin fork-cool-darker-theme — see .fork/customizations.yaml#fork-cool-darker-theme
   After the palettes sheet, so its glass ties with palettes rules on order. */
import "./theme.custom.glass-surfaces.css";
/* fork:end fork-cool-darker-theme */
/* fork:begin fork-glass-stage-card — see .fork/customizations.yaml#fork-glass-stage-card
   After the palettes sheet, so its gutter wins ties against the stage ramp. */
import "./theme.custom.glass-stage.css";
/* fork:end fork-glass-stage-card */
/* fork:begin fork-outset-focus-rings — see .fork/customizations.yaml#fork-outset-focus-rings */
import "./theme.custom.focus-rings.css";
/* fork:end fork-outset-focus-rings */
/* fork:begin fork-interface-size-text-only — see .fork/customizations.yaml#fork-interface-size-text-only */
import "./theme.custom.interface-size.css";
/* fork:end fork-interface-size-text-only */
/* fork:begin fork-dev-house-look — see .fork/customizations.yaml#fork-dev-house-look */
import { applyDevHouseLook } from "./custom/devHouseLook";
/* fork:end fork-dev-house-look */
/* fork:begin fork-cinnabar-live — see .fork/customizations.yaml#fork-cinnabar-live */
import { startCinnabarLive } from "./custom/cinnabarLive";
/* fork:end fork-cinnabar-live */
/* fork:begin fork-cool-dark-theme — see .fork/customizations.yaml#fork-cool-dark-theme */
import { initializeForkTheme } from "./custom/forkTheme";
/* fork:end fork-cool-dark-theme */
/* fork:begin fork-glass-new-agent-stage — see .fork/customizations.yaml#fork-glass-new-agent-stage */
import { initializeForkGlassNewAgentPicture } from "./custom/forkGlassNewAgentPicture";
/* fork:end fork-glass-new-agent-stage */
/* fork:begin fork-chat-mode — see .fork/customizations.yaml#fork-chat-mode */
import { initializeForkSidebarMode } from "./custom/chatMode";
/* fork:end fork-chat-mode */
/* fork:begin fork-glass-3d — see .fork/customizations.yaml#fork-glass-3d */
import { initializeForkGlass3d } from "./custom/forkGlass3d";
/* fork:end fork-glass-3d */
/* fork:begin fork-typography-settings — see .fork/customizations.yaml#fork-typography-settings */
import {
  initializeForkChatTextScale,
  initializeForkSidebarFontSize,
} from "./custom/forkTypographyScale";
/* fork:end fork-typography-settings */
/* fork:begin fork-touch-affordances — see .fork/customizations.yaml#fork-touch-affordances */
import { installTouchLongPressContextMenu } from "./custom/touchLongPressContextMenu";
/* fork:end fork-touch-affordances */
/* fork:begin fork-inlet-theme — see .fork/customizations.yaml#fork-inlet-theme */
import { installInletMenuMorph } from "./custom/inletMenuMorph";
/* fork:end fork-inlet-theme */

import { trackKeyboardLayout } from "./keyboardLayout";
import { hasCloudPublicConfig } from "./cloud/publicConfig";
import { isElectron } from "./env";
import { startAppServices } from "./appInit";
import { AppRoot } from "./AppRoot";
import { whenLocaleReady } from "./i18n/runtime";
import { chunkLoadState } from "./lib/chunkReloadGuard";

const stopTrackingKeyboardLayout = trackKeyboardLayout();
import.meta.hot?.dispose(stopTrackingKeyboardLayout);

const router = startAppServices();

/* fork:begin fork-marker — see .fork/customizations.yaml#fork-marker */
applyForkMarker(document.documentElement);
/* fork:end fork-marker */
/* fork:begin fork-dev-house-look — see .fork/customizations.yaml#fork-dev-house-look */
applyDevHouseLook();
/* fork:end fork-dev-house-look */
/* fork:begin fork-cinnabar-live — see .fork/customizations.yaml#fork-cinnabar-live */
startCinnabarLive();
/* fork:end fork-cinnabar-live */
/* fork:begin fork-cool-dark-theme — see .fork/customizations.yaml#fork-cool-dark-theme */
initializeForkTheme();
/* fork:end fork-cool-dark-theme */
/* fork:begin fork-glass-new-agent-stage — see .fork/customizations.yaml#fork-glass-new-agent-stage */
initializeForkGlassNewAgentPicture();
/* fork:end fork-glass-new-agent-stage */
/* fork:begin fork-chat-mode — see .fork/customizations.yaml#fork-chat-mode */
initializeForkSidebarMode();
/* fork:end fork-chat-mode */
/* fork:begin fork-glass-3d — see .fork/customizations.yaml#fork-glass-3d */
initializeForkGlass3d();
/* fork:end fork-glass-3d */
/* fork:begin fork-typography-settings — see .fork/customizations.yaml#fork-typography-settings */
initializeForkSidebarFontSize();
initializeForkChatTextScale();
/* fork:end fork-typography-settings */
/* fork:begin fork-inlet-theme — see .fork/customizations.yaml#fork-inlet-theme */
installInletMenuMorph();
/* fork:end fork-inlet-theme */
/* fork:begin fork-touch-affordances — see .fork/customizations.yaml#fork-touch-affordances */
installTouchLongPressContextMenu();
/* fork:end fork-touch-affordances */

const clerkPublishableKey = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined;

const app = <AppRoot router={router} />;

// Split by runtime to keep Clerk out of local startup and clerk-js out of browser builds.
const managedAuthShellModule =
  clerkPublishableKey && hasCloudPublicConfig()
    ? isElectron
      ? import("./components/clerk/ElectronManagedAuthShell")
      : import("./components/clerk/BrowserManagedAuthShell")
    : null;

const initialRouteLoad = router.load();
if (isElectron) {
  // Preload the /_chat route chunk while Electron's root auth check waits on the local server.
  const chatRoute = router.routesById["/_chat"];
  const { matchedRoutes } = router.getMatchedRoutes(router.state.location.pathname);
  if (matchedRoutes.includes(chatRoute)) {
    void router.loadRouteChunk(chatRoute)?.catch(() => undefined);
  }
}

export const startup = Promise.all([
  managedAuthShellModule?.then((module) => module.default) ?? null,
  // Chained so settings have usually hydrated; English resolves without a chunk load.
  initialRouteLoad.then(whenLocaleReady),
])
  .then(([ManagedAuthShell]) => {
    // Route chunk failures resolve router.load() and surface later through the error boundary.
    if (chunkLoadState.reloadScheduled) return;
    ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
      <React.StrictMode>
        {ManagedAuthShell && clerkPublishableKey ? (
          <ManagedAuthShell publishableKey={clerkPublishableKey}>{app}</ManagedAuthShell>
        ) : (
          app
        )}
      </React.StrictMode>,
    );
  })
  .catch((error: unknown) => {
    if (chunkLoadState.reloadScheduled) return;
    throw error;
  });

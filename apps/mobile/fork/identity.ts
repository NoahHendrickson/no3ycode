/** Fork-owned — see `.fork/customizations.yaml#no3y-mobile-identity`. */
import type { ExpoConfig } from "expo/config";

import { rewriteUpstreamDisplayName } from "../../../scripts/lib/fork-brand-name-core.ts";
import { NO3Y_APPLE_TEAM_ID, NO3Y_BUNDLE_IDENTIFIER } from "./no3yConstants.ts";

type AppVariant = "development" | "preview" | "production";

interface UpstreamVariant {
  readonly appName: string;
  readonly iosBundleIdentifier: string;
  readonly androidPackage: string;
  readonly assets: {
    readonly appIcon: string;
    readonly iosIcon: string;
  };
}

type RepoEnv = Readonly<Record<string, string | undefined>>;

const fromRepoRoot = (relativePath: string) => `../../${relativePath}`;

const NO3Y_VARIANTS = {
  development: {
    appName: "no3y Code Dev",
    identifier: `${NO3Y_BUNDLE_IDENTIFIER}.dev`,
    iconProject: "assets/fork/dev-app-icon.icon",
    iconPng: "assets/fork/n3-dev-macos-1024.png",
  },
  preview: {
    appName: "no3y Code Preview",
    identifier: `${NO3Y_BUNDLE_IDENTIFIER}.preview`,
    iconProject: "assets/fork/dev-app-icon.icon",
    iconPng: "assets/fork/n3-dev-macos-1024.png",
  },
  production: {
    appName: "no3y Code",
    identifier: NO3Y_BUNDLE_IDENTIFIER,
    iconProject: "assets/fork/app-icon.icon",
    iconPng: "assets/fork/n3-universal-1024.png",
  },
} as const;

// On by default in the fork; NO3Y_MOBILE_IDENTITY=0 (e.g. in .env.local) builds upstream's identity.
export function isNo3yMobileIdentity(env: RepoEnv): boolean {
  return env.NO3Y_MOBILE_IDENTITY !== "0";
}

// Runs before upstream derives the widget, share-extension, app-group and keychain IDs from it.
export function no3yVariant<V extends UpstreamVariant>(
  appVariant: AppVariant,
  upstream: V,
  env: RepoEnv,
) {
  if (!isNo3yMobileIdentity(env)) return upstream;
  const no3y = NO3Y_VARIANTS[appVariant];
  return {
    ...upstream,
    appName: no3y.appName,
    iosBundleIdentifier: no3y.identifier,
    androidPackage: no3y.identifier,
    assets: {
      ...upstream.assets,
      appIcon: fromRepoRoot(no3y.iconPng),
      iosIcon: fromRepoRoot(no3y.iconProject),
    },
  };
}

/** The app icon's tile and mark colours. */
export const NO3Y_ICON_TILE_COLOR = "#FF5353";
export const NO3Y_ICON_MARK_COLOR = "#BEFF25";
/** Drawn at this width (30pt a cell), centred, the frame the JS overlay's first frame matches. */
export const NO3Y_SPLASH_IMAGE_WIDTH = 150;
const NO3Y_SPLASH_IMAGE = "./fork/assets/no3y-splash-mark.png";

// The iOS launch screen shows the pixel mark in the app icon's colours; Android keeps upstream's.
function withNo3ySplash(plugins: ExpoConfig["plugins"]): ExpoConfig["plugins"] {
  return plugins?.map((plugin) => {
    if (!Array.isArray(plugin) || plugin[0] !== "expo-splash-screen") return plugin;
    const options = (plugin[1] ?? {}) as Record<string, unknown>;
    const ios = {
      image: NO3Y_SPLASH_IMAGE,
      imageWidth: NO3Y_SPLASH_IMAGE_WIDTH,
      backgroundColor: NO3Y_ICON_TILE_COLOR,
    };
    return [
      plugin[0],
      {
        ...options,
        ...ios,
        dark: { image: ios.image, backgroundColor: ios.backgroundColor },
      },
    ];
  });
}

// expo-widgets declares Live Activity support for its home-screen widgets' sake; no3y has none.
function withoutLiveActivities(plugins: ExpoConfig["plugins"]): ExpoConfig["plugins"] {
  return plugins?.flatMap((plugin) =>
    Array.isArray(plugin) && plugin[0] === "expo-widgets"
      ? ["./fork/plugins/withoutLiveActivities.cjs", plugin]
      : [plugin],
  );
}

// Ping's Apple team, linked domains and Expo project cannot sign or serve a different bundle.
export function no3yNativeConfig(config: ExpoConfig, env: RepoEnv): ExpoConfig {
  if (!isNo3yMobileIdentity(env)) return config;
  const ios = { ...config.ios, appleTeamId: NO3Y_APPLE_TEAM_ID };
  delete ios.associatedDomains;
  const next: ExpoConfig = {
    ...config,
    ios,
    updates: { enabled: false },
    plugins: withoutLiveActivities(withNo3ySplash(config.plugins)),
    extra: { ...config.extra, eas: { observe: config.extra?.eas?.observe } },
  };
  delete next.owner;
  return withForkBrandName(next);
}

// Native copy (permission prompts, widget gallery descriptions) is read from this config before
// Metro runs, so it takes the same rename here — see .fork/customizations.yaml#fork-brand-name.
// Only display fields, picked by key: other strings are build inputs such as file paths.
const DISPLAY_COPY_KEY = /(?:UsageDescription|Permission|^description)$/u;

function withForkBrandName<T>(value: T, key = ""): T {
  if (typeof value === "string") {
    return DISPLAY_COPY_KEY.test(key) ? ((rewriteUpstreamDisplayName(value) ?? value) as T) : value;
  }
  if (Array.isArray(value)) return value.map((entry) => withForkBrandName(entry)) as T;
  if (
    value === null ||
    typeof value !== "object" ||
    Object.getPrototypeOf(value) !== Object.prototype
  ) {
    return value;
  }
  return Object.fromEntries(
    Object.entries(value).map(([entryKey, entry]) => [
      entryKey,
      withForkBrandName(entry, entryKey),
    ]),
  ) as T;
}

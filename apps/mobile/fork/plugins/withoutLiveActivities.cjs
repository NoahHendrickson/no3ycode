"use strict";

// Fork-owned — see .fork/customizations.yaml#no3y-live-activity. The no3y app has no Live
// Activities: without these keys iOS refuses to start one, so upstream's relay path cannot either.
// Listed before expo-widgets so this mod runs after it sets them (mods run in reverse order).

const { withInfoPlist } = require("expo/config-plugins");

module.exports = function withoutLiveActivities(config) {
  return withInfoPlist(config, (cfg) => {
    delete cfg.modResults.NSSupportsLiveActivities;
    delete cfg.modResults.NSSupportsLiveActivitiesFrequentUpdates;
    return cfg;
  });
};

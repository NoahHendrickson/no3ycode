import type { CSSProperties } from "react";
import { useState } from "react";
import { msg, useGT, useMessages, type Msg } from "gt-react";
import {
  DEFAULT_ENVIRONMENT_IDENTIFICATION_MODE,
  DEFAULT_UNIFIED_SETTINGS,
  type ChatWidth,
  type HtmlPreviewWidth,
  type EffortDisplay,
  type EnvironmentIdentificationMode,
  MAX_APPEARANCE_CONTRAST,
  MAX_GLASS_OPACITY,
  MAX_PANEL_ANIMATION_DURATION_MS,
  MIN_APPEARANCE_CONTRAST,
  MIN_GLASS_OPACITY,
  MIN_PANEL_ANIMATION_DURATION_MS,
} from "@t3tools/contracts/settings";
import {
  resolveSidebarStageBackdropVariant,
  type SidebarStageBackdropVariant,
  useEnvironmentStageLabel,
} from "../SidebarStageBackdrop";
import { useCustomThemes } from "../../hooks/useCustomThemes";
import { useEnvironmentIdentificationMode } from "../../hooks/useSettings";
import { useTheme } from "../../hooks/useTheme";
import { useScopedSettings, useUpdateScopedSettings } from "./useScopedSettings";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Switch } from "../ui/switch";
import { ThemeLibrary } from "./ThemeSettings";
import {
  SettingResetButton,
  SettingsPageContainer,
  SettingsRow,
  SettingsSection,
} from "./settingsLayout";
import { useSearchableSetting } from "./settingsSearch";
import { AdvancedSettings } from "./AdvancedSettings";
import { PanelAnimationsPreview } from "./PanelAnimationsPreview";
import { TypographySection } from "./TypographySettings";
/* fork:begin fork-cool-dark-theme — see .fork/customizations.yaml#fork-cool-dark-theme */
import { COOL_DARKER_THEME, useForkAppearance } from "../../custom/forkTheme";
/* fork:end fork-cool-dark-theme */
/* fork:begin fork-basic-theme — see .fork/customizations.yaml#fork-basic-theme */
import { BASIC_THEME } from "../../custom/forkTheme";
import { ForkThemePicker } from "../../custom/ForkThemePicker";
import {
  BASIC_NEW_AGENT_BACKDROP_LABELS,
  BASIC_NEW_AGENT_BACKDROPS,
  DEFAULT_BASIC_NEW_AGENT_BACKDROP,
  useBasicNewAgentBackdrop,
} from "../../custom/basicNewAgentBackdropSetting";
import { ForkChoiceSelect } from "../../custom/ForkChoiceSelect";
/* fork:end fork-basic-theme */
/* fork:begin fork-inlet-theme — see .fork/customizations.yaml#fork-inlet-theme */
import { DEFAULT_INLET_COLOR, INLET_THEME } from "../../custom/forkTheme";
import { ForkInletColorPicker } from "../../custom/ForkInletColorPicker";
/* fork:end fork-inlet-theme */
/* fork:begin fork-glass-new-agent-stage — see .fork/customizations.yaml#fork-glass-new-agent-stage */
import {
  DEFAULT_GLASS_NEW_AGENT_BACKDROP,
  GLASS_NEW_AGENT_BACKDROPS,
  GLASS_NEW_AGENT_BACKDROP_LABELS,
  useGlassNewAgentBackdrop,
} from "../../custom/forkGlassNewAgentPicture";
/* fork:begin fork-inlet-black-texture — see .fork/customizations.yaml#fork-inlet-black-texture */
import {
  DEFAULT_INLET_NEW_AGENT_BACKDROPS,
  INLET_NEW_AGENT_BACKDROPS,
  INLET_NEW_AGENT_BACKDROP_LABELS,
  useInletNewAgentBackdrop,
} from "../../custom/inletNewAgentBackdropSetting";
/* fork:end fork-inlet-black-texture */
/* fork:end fork-glass-new-agent-stage */
/* fork:begin fork-cool-darker-theme — see .fork/customizations.yaml#fork-cool-darker-theme */
import {
  DEFAULT_FORK_GLASS_SELECTED_CARD,
  useForkGlassSelectedCard,
} from "../../custom/forkGlassSelectedCard";
/* fork:end fork-cool-darker-theme */
/* fork:begin fork-working-mark — see .fork/customizations.yaml#fork-working-mark */
import {
  FORK_WORKING_MARK_LABELS,
  FORK_WORKING_MARKS,
  useForkWorkingMark,
  useForkWorkingMarkPick,
} from "../../custom/forkWorkingMark";
/* fork:end fork-working-mark */
/* fork:begin fork-icon-style — see .fork/customizations.yaml#fork-icon-style */
import {
  FORK_ICON_STYLE_LABELS,
  FORK_ICON_STYLES,
  useForkIconStyle,
  useForkIconStylePick,
} from "../../custom/forkIconStyle";
/* fork:end fork-icon-style */
import { ThreadDetailsItemsRow } from "./ThreadDetailsItemsRow";
import { SidebarRowLayoutRow } from "./SidebarRowLayoutRow";

const ENVIRONMENT_IDENTIFICATION_LABELS: Record<EnvironmentIdentificationMode, string> = {
  artwork: msg("Artwork"),
  "nightly-artwork": msg("Nightly artwork"),
  "dev-artwork": msg("Dev artwork"),
  pill: msg("Version pill"),
  none: msg("None"),
};

// The default "artwork" follows the running channel, so it is labeled as that channel's art,
// or as "None" on Latest. The other channel's art is offered as a fixed choice.
function environmentIdentificationOptions(
  stageVariant: SidebarStageBackdropVariant | null,
): ReadonlyArray<readonly [EnvironmentIdentificationMode, string]> {
  if (stageVariant === "dev") {
    return [
      ["artwork", msg("Dev artwork")],
      ["nightly-artwork", msg("Nightly artwork")],
      ["pill", msg("Version pill")],
      ["none", msg("None")],
    ];
  }
  if (stageVariant === "nightly") {
    return [
      ["artwork", msg("Nightly artwork")],
      ["dev-artwork", msg("Dev artwork")],
      ["pill", msg("Version pill")],
      ["none", msg("None")],
    ];
  }
  return [
    ["artwork", msg("None")],
    ["nightly-artwork", msg("Nightly artwork")],
    ["dev-artwork", msg("Dev artwork")],
  ];
}

const CHAT_WIDTH_LABELS: Record<ChatWidth, string | Msg> = {
  comfortable: msg("Comfortable"),
  wide: msg("Wide"),
  full: msg({ context: "chat width" })`Full`,
};

const HTML_PREVIEW_WIDTH_LABELS: Record<HtmlPreviewWidth, string | Msg> = {
  chat: msg({ context: "HTML preview width" })`Match chat`,
  wide: CHAT_WIDTH_LABELS.wide,
  full: CHAT_WIDTH_LABELS.full,
};

const EFFORT_DISPLAY_LABELS: Record<EffortDisplay, string | Msg> = {
  label: msg({ context: "show effort as a word" })`Word`,
  bars: msg({ context: "show effort as bars" })`Bars`,
};

export function AppearanceSettingsPanel() {
  const searchableSetting = useSearchableSetting();
  const {
    appearanceMode,
    refreshTheme,
    resolvedTheme,
    setAppearanceMode,
    setTheme,
    setThemeHalf,
    theme,
    themeHalves,
  } = useTheme();
  const gt = useGT();
  const m = useMessages();
  const customThemes = useCustomThemes();
  const [isImportThemeOpen, setIsImportThemeOpen] = useState(false);
  /* fork:begin fork-cool-dark-theme — see .fork/customizations.yaml#fork-cool-dark-theme */
  const { appearance, setAppearance, inletColor, setInletColor, basicAppearance } =
    useForkAppearance(setTheme);
  /* fork:end fork-cool-dark-theme */
  /* fork:begin fork-basic-theme — see .fork/customizations.yaml#fork-basic-theme */
  const [basicNewAgentBackdrop, setBasicNewAgentBackdrop] = useBasicNewAgentBackdrop();
  /* fork:end fork-basic-theme */
  /* fork:begin fork-inlet-black-texture — see .fork/customizations.yaml#fork-inlet-black-texture */
  const [inletNewAgentBackdrop, setInletNewAgentBackdrop] = useInletNewAgentBackdrop(inletColor);
  /* fork:end fork-inlet-black-texture */
  /* fork:begin fork-glass-new-agent-stage — see .fork/customizations.yaml#fork-glass-new-agent-stage */
  const [glassNewAgentBackdrop, setGlassNewAgentBackdrop] = useGlassNewAgentBackdrop();
  /* fork:end fork-glass-new-agent-stage */
  /* fork:begin fork-cool-darker-theme — see .fork/customizations.yaml#fork-cool-darker-theme */
  const [glassSelectedCard, setGlassSelectedCard] = useForkGlassSelectedCard();
  /* fork:end fork-cool-darker-theme */
  /* fork:begin fork-working-mark — see .fork/customizations.yaml#fork-working-mark */
  const workingMark = useForkWorkingMark();
  const [workingMarkPick, setWorkingMark] = useForkWorkingMarkPick();
  /* fork:end fork-working-mark */
  /* fork:begin fork-icon-style — see .fork/customizations.yaml#fork-icon-style */
  const iconStyle = useForkIconStyle();
  const [iconStylePick, setIconStyle] = useForkIconStylePick();
  /* fork:end fork-icon-style */
  const settings = useScopedSettings();
  const updateSettings = useUpdateScopedSettings();
  const environmentStageLabel = useEnvironmentStageLabel();
  const environmentStageVariant = resolveSidebarStageBackdropVariant(environmentStageLabel);
  const environmentIdentificationOptionList =
    environmentIdentificationOptions(environmentStageVariant);
  const environmentIdentificationLabel = m(
    environmentIdentificationOptionList.find(
      ([value]) => value === settings.environmentIdentificationMode,
    )?.[1] ?? ENVIRONMENT_IDENTIFICATION_LABELS[settings.environmentIdentificationMode],
  );
  const effectiveEnvironmentIdentificationMode = useEnvironmentIdentificationMode();
  const themeHidesEnvironmentArtwork =
    effectiveEnvironmentIdentificationMode === "pill" &&
    resolveSidebarStageBackdropVariant(
      environmentStageLabel,
      settings.environmentIdentificationMode,
    ) !== null;
  const environmentIdentificationDescription = themeHidesEnvironmentArtwork
    ? environmentStageVariant
      ? gt`Only built-in themes show artwork, so this theme shows the version pill.`
      : gt`Only built-in themes show artwork.`
    : environmentStageVariant
      ? gt`Choose how Dev and Nightly environments are identified.`
      : gt`Show Dev or Nightly artwork in the sidebar header.`;
  const glassOpacityRatio =
    (settings.glassOpacity - MIN_GLASS_OPACITY) / (MAX_GLASS_OPACITY - MIN_GLASS_OPACITY);
  const glassOpacitySliderStyle = {
    "--settings-slider-progress": `${glassOpacityRatio * 100}%`,
    "--settings-slider-fill-offset": `${0.5 - glassOpacityRatio}rem`,
  } as CSSProperties;
  const appearanceContrastRatio =
    (settings.appearanceContrast - MIN_APPEARANCE_CONTRAST) /
    (MAX_APPEARANCE_CONTRAST - MIN_APPEARANCE_CONTRAST);
  const appearanceContrastSliderStyle = {
    "--settings-slider-progress": `${appearanceContrastRatio * 100}%`,
    "--settings-slider-fill-offset": `${0.5 - appearanceContrastRatio}rem`,
  } as CSSProperties;
  const panelAnimationDurationRatio =
    (settings.panelAnimationDurationMs - MIN_PANEL_ANIMATION_DURATION_MS) /
    (MAX_PANEL_ANIMATION_DURATION_MS - MIN_PANEL_ANIMATION_DURATION_MS);
  const panelAnimationDurationSliderStyle = {
    "--settings-slider-progress": `${panelAnimationDurationRatio * 100}%`,
    "--settings-slider-fill-offset": `${0.5 - panelAnimationDurationRatio}rem`,
  } as CSSProperties;

  return (
    <SettingsPageContainer>
      {/* fork:begin fork-basic-theme — see .fork/customizations.yaml#fork-basic-theme */}
      {/* oxlint-disable t3code/no-untranslated-copy -- fork copy stays English (fork-i18n-catalog) */}
      <SettingsSection id="appearance-fork-theme" title="Theme">
        <div className="p-4">
          <ForkThemePicker
            value={appearance}
            basicAppearance={basicAppearance}
            inletColor={inletColor}
            onChange={setAppearance}
          />
        </div>
        {appearance === BASIC_THEME ? (
          <SettingsRow
            title="New agent background"
            description="What Basic draws behind a new agent."
            resetAction={
              basicNewAgentBackdrop === DEFAULT_BASIC_NEW_AGENT_BACKDROP ? null : (
                <SettingResetButton
                  ariaLabel="Reset new agent background to default"
                  onClick={() => setBasicNewAgentBackdrop(DEFAULT_BASIC_NEW_AGENT_BACKDROP)}
                />
              )
            }
            control={
              <ForkChoiceSelect
                value={basicNewAgentBackdrop}
                options={BASIC_NEW_AGENT_BACKDROPS}
                labels={BASIC_NEW_AGENT_BACKDROP_LABELS}
                onChange={setBasicNewAgentBackdrop}
                ariaLabel="New agent background"
              />
            }
          />
        ) : null}
        {/* fork:end fork-basic-theme */}
        {/* fork:begin fork-inlet-theme — see .fork/customizations.yaml#fork-inlet-theme */}
        {appearance === INLET_THEME ? (
          <SettingsRow
            title="Inlet colour"
            description="The colour of the frame around the chat."
            resetAction={
              inletColor === DEFAULT_INLET_COLOR ? null : (
                <SettingResetButton
                  ariaLabel="Reset Inlet colour to default"
                  onClick={() => setInletColor(DEFAULT_INLET_COLOR)}
                />
              )
            }
            control={<ForkInletColorPicker value={inletColor} onChange={setInletColor} />}
          />
        ) : null}
        {/* fork:end fork-inlet-theme */}
        {/* fork:begin fork-inlet-black-texture — see .fork/customizations.yaml#fork-inlet-black-texture */}
        {appearance === INLET_THEME ? (
          <SettingsRow
            title="New agent background"
            description="What this Inlet colour draws behind a new agent."
            resetAction={
              inletNewAgentBackdrop === DEFAULT_INLET_NEW_AGENT_BACKDROPS[inletColor] ? null : (
                <SettingResetButton
                  ariaLabel="Reset new agent background to default"
                  onClick={() =>
                    setInletNewAgentBackdrop(DEFAULT_INLET_NEW_AGENT_BACKDROPS[inletColor])
                  }
                />
              )
            }
            control={
              <ForkChoiceSelect
                value={inletNewAgentBackdrop}
                options={INLET_NEW_AGENT_BACKDROPS}
                labels={INLET_NEW_AGENT_BACKDROP_LABELS}
                onChange={setInletNewAgentBackdrop}
                ariaLabel="New agent background"
              />
            }
          />
        ) : null}
        {/* fork:end fork-inlet-black-texture */}
        {/* fork:begin fork-glass-new-agent-stage — see .fork/customizations.yaml#fork-glass-new-agent-stage */}
        {appearance === COOL_DARKER_THEME ? (
          <SettingsRow
            title="New agent background"
            description="What Glass draws behind a new agent."
            resetAction={
              glassNewAgentBackdrop === DEFAULT_GLASS_NEW_AGENT_BACKDROP ? null : (
                <SettingResetButton
                  ariaLabel="Reset new agent background to default"
                  onClick={() => setGlassNewAgentBackdrop(DEFAULT_GLASS_NEW_AGENT_BACKDROP)}
                />
              )
            }
            control={
              <ForkChoiceSelect
                value={glassNewAgentBackdrop}
                options={GLASS_NEW_AGENT_BACKDROPS}
                labels={GLASS_NEW_AGENT_BACKDROP_LABELS}
                onChange={setGlassNewAgentBackdrop}
                ariaLabel="New agent background"
              />
            }
          />
        ) : null}
        {/* fork:end fork-glass-new-agent-stage */}
        {/* fork:begin fork-cool-darker-theme — see .fork/customizations.yaml#fork-cool-darker-theme */}
        {appearance === COOL_DARKER_THEME ? (
          <SettingsRow
            title="3D selected thread"
            description="Draws the open thread's sidebar card as a pane of glass."
            resetAction={
              glassSelectedCard === DEFAULT_FORK_GLASS_SELECTED_CARD ? null : (
                <SettingResetButton
                  ariaLabel="Reset 3D selected thread to default"
                  onClick={() => setGlassSelectedCard(DEFAULT_FORK_GLASS_SELECTED_CARD)}
                />
              )
            }
            control={
              <Switch
                checked={glassSelectedCard}
                onCheckedChange={(checked) => setGlassSelectedCard(Boolean(checked))}
                aria-label="3D selected thread"
              />
            }
          />
        ) : null}
        {/* fork:end fork-cool-darker-theme */}
        {/* fork:begin fork-working-mark — see .fork/customizations.yaml#fork-working-mark */}
        <SettingsRow
          title="Working indicator"
          description="The mark shown while an agent is working."
          resetAction={
            workingMarkPick !== null ? (
              <SettingResetButton
                ariaLabel="Reset working indicator to default"
                onClick={() => setWorkingMark(null)}
              />
            ) : null
          }
          control={
            <ForkChoiceSelect
              value={workingMark}
              options={FORK_WORKING_MARKS}
              labels={FORK_WORKING_MARK_LABELS}
              onChange={setWorkingMark}
              ariaLabel="Working indicator"
            />
          }
        />
        {/* fork:end fork-working-mark */}
        {/* fork:begin fork-icon-style — see .fork/customizations.yaml#fork-icon-style */}
        <SettingsRow
          title="Icon style"
          description="Draws icons across the app filled or as outlines."
          resetAction={
            iconStylePick !== null ? (
              <SettingResetButton
                ariaLabel="Reset icon style to default"
                onClick={() => setIconStyle(null)}
              />
            ) : null
          }
          control={
            <ForkChoiceSelect
              value={iconStyle}
              emptyLabel="Theme default"
              options={FORK_ICON_STYLES}
              labels={FORK_ICON_STYLE_LABELS}
              onChange={setIconStyle}
              ariaLabel="Icon style"
            />
          }
        />
        {/* fork:end fork-icon-style */}
        {/* fork:begin fork-basic-theme — see .fork/customizations.yaml#fork-basic-theme */}
      </SettingsSection>
      {/* oxlint-enable t3code/no-untranslated-copy */}
      {/* fork:end fork-basic-theme */}

      <SettingsSection id="appearance" title={gt`Colors & themes`} variant="plain" hideTitle>
        <div id={searchableSetting("theme").id}>
          <ThemeLibrary
            appearanceMode={appearanceMode}
            customThemes={customThemes}
            initialAppearance={resolvedTheme}
            refreshTheme={refreshTheme}
            isImportOpen={isImportThemeOpen}
            setAppearanceMode={setAppearanceMode}
            setTheme={setTheme}
            setThemeHalf={setThemeHalf}
            theme={theme}
            themeHalves={themeHalves}
            onImportOpenChange={setIsImportThemeOpen}
          />
        </div>
      </SettingsSection>

      <SettingsSection id="appearance-interface" title={gt`Interface`}>
        <SettingsRow
          {...searchableSetting("setting-appearance-contrast")}
          description={gt`Adjust the contrast of colors and borders across the interface.`}
          resetAction={
            settings.appearanceContrast !== DEFAULT_UNIFIED_SETTINGS.appearanceContrast ? (
              <SettingResetButton
                ariaLabel={gt`Reset contrast to default`}
                onClick={() =>
                  updateSettings({
                    appearanceContrast: DEFAULT_UNIFIED_SETTINGS.appearanceContrast,
                  })
                }
              />
            ) : null
          }
          control={
            <div className="flex w-full items-center gap-3 sm:w-52">
              <output
                className="min-w-12 rounded-md bg-muted px-2 py-1 text-center font-mono text-xs font-medium tabular-nums text-foreground"
                htmlFor="appearance-contrast"
              >
                {settings.appearanceContrast}%
              </output>
              <input
                aria-label={gt`Contrast`}
                className="settings-slider min-w-0 flex-1"
                id="appearance-contrast"
                max={MAX_APPEARANCE_CONTRAST}
                min={MIN_APPEARANCE_CONTRAST}
                onChange={(event) => {
                  const appearanceContrast = Number(event.currentTarget.value);
                  if (
                    Number.isInteger(appearanceContrast) &&
                    appearanceContrast >= MIN_APPEARANCE_CONTRAST &&
                    appearanceContrast <= MAX_APPEARANCE_CONTRAST
                  ) {
                    updateSettings({ appearanceContrast });
                  }
                }}
                step={5}
                style={appearanceContrastSliderStyle}
                type="range"
                value={settings.appearanceContrast}
              />
            </div>
          }
        />

        <SettingsRow
          {...searchableSetting("setting-glass-opacity")}
          description={gt`Higher values make menus, dialogs, and the composer more solid.`}
          resetAction={
            settings.glassOpacity !== DEFAULT_UNIFIED_SETTINGS.glassOpacity ? (
              <SettingResetButton
                ariaLabel={gt`Reset glass opacity to default`}
                onClick={() =>
                  updateSettings({ glassOpacity: DEFAULT_UNIFIED_SETTINGS.glassOpacity })
                }
              />
            ) : null
          }
          control={
            <div className="flex w-full items-center gap-3 sm:w-52">
              <output
                className="min-w-12 rounded-md bg-muted px-2 py-1 text-center font-mono text-xs font-medium tabular-nums text-foreground"
                htmlFor="glass-opacity"
              >
                {settings.glassOpacity}%
              </output>
              <input
                aria-label={gt`Glass opacity`}
                className="settings-slider min-w-0 flex-1"
                id="glass-opacity"
                max={MAX_GLASS_OPACITY}
                min={MIN_GLASS_OPACITY}
                onChange={(event) => {
                  const glassOpacity = Number(event.currentTarget.value);
                  if (
                    Number.isInteger(glassOpacity) &&
                    glassOpacity >= MIN_GLASS_OPACITY &&
                    glassOpacity <= MAX_GLASS_OPACITY
                  ) {
                    updateSettings({ glassOpacity });
                  }
                }}
                step={5}
                style={glassOpacitySliderStyle}
                type="range"
                value={settings.glassOpacity}
              />
            </div>
          }
        />

        <SettingsRow
          {...searchableSetting("shared-panel-width")}
          description={gt`Use one right panel width in every thread. When off, each thread keeps its own width.`}
          resetAction={
            settings.sharedPanelWidth !== DEFAULT_UNIFIED_SETTINGS.sharedPanelWidth ? (
              <SettingResetButton
                ariaLabel={gt`Reset shared panel width to default`}
                onClick={() =>
                  updateSettings({ sharedPanelWidth: DEFAULT_UNIFIED_SETTINGS.sharedPanelWidth })
                }
              />
            ) : null
          }
          control={
            <Switch
              checked={settings.sharedPanelWidth}
              onCheckedChange={(checked) => updateSettings({ sharedPanelWidth: Boolean(checked) })}
              aria-label={gt`Use the same right panel width in every thread`}
            />
          }
        />

        <SettingsRow
          {...searchableSetting("chat-width")}
          description={gt`Set how wide messages and the composer can grow on large screens.`}
          resetAction={
            settings.chatWidth !== DEFAULT_UNIFIED_SETTINGS.chatWidth ? (
              <SettingResetButton
                ariaLabel={gt`Reset chat width to default`}
                onClick={() => updateSettings({ chatWidth: DEFAULT_UNIFIED_SETTINGS.chatWidth })}
              />
            ) : null
          }
          control={
            <div className="w-full sm:w-40">
              <Select
                value={settings.chatWidth}
                onValueChange={(value) => {
                  if (value === "comfortable" || value === "wide" || value === "full")
                    updateSettings({ chatWidth: value });
                }}
              >
                <SelectTrigger size="sm" className="w-full min-w-0" aria-label={gt`Chat width`}>
                  <SelectValue>{m(CHAT_WIDTH_LABELS[settings.chatWidth])}</SelectValue>
                </SelectTrigger>
                <SelectPopup align="end" alignItemWithTrigger={false}>
                  <SelectItem value="comfortable">{gt`Comfortable (default)`}</SelectItem>
                  <SelectItem value="wide">{m(CHAT_WIDTH_LABELS.wide)}</SelectItem>
                  <SelectItem value="full">{m(CHAT_WIDTH_LABELS.full)}</SelectItem>
                </SelectPopup>
              </Select>
            </div>
          }
        />
        <SettingsRow
          {...searchableSetting("html-preview-width")}
          description={gt`Let HTML previews in a chat grow wider than its messages, which stay centered.`}
          resetAction={
            settings.htmlPreviewWidth !== DEFAULT_UNIFIED_SETTINGS.htmlPreviewWidth ? (
              <SettingResetButton
                ariaLabel={gt`Reset HTML preview width to default`}
                onClick={() =>
                  updateSettings({ htmlPreviewWidth: DEFAULT_UNIFIED_SETTINGS.htmlPreviewWidth })
                }
              />
            ) : null
          }
          control={
            <div className="w-full sm:w-40">
              <Select
                value={settings.htmlPreviewWidth}
                onValueChange={(value) => {
                  if (value === "chat" || value === "wide" || value === "full")
                    updateSettings({ htmlPreviewWidth: value });
                }}
              >
                <SelectTrigger
                  size="sm"
                  className="w-full min-w-0"
                  aria-label={gt`HTML preview width`}
                >
                  <SelectValue>
                    {m(HTML_PREVIEW_WIDTH_LABELS[settings.htmlPreviewWidth])}
                  </SelectValue>
                </SelectTrigger>
                <SelectPopup align="end" alignItemWithTrigger={false}>
                  <SelectItem value="chat">{gt`Match chat (default)`}</SelectItem>
                  <SelectItem value="wide">{m(HTML_PREVIEW_WIDTH_LABELS.wide)}</SelectItem>
                  <SelectItem value="full">{m(HTML_PREVIEW_WIDTH_LABELS.full)}</SelectItem>
                </SelectPopup>
              </Select>
            </div>
          }
        />
        <ThreadDetailsItemsRow />
        <SidebarRowLayoutRow />
        <SettingsRow
          {...searchableSetting("effort-display")}
          description={gt`Show reasoning effort in the composer as its name, such as High, or as bars.`}
          resetAction={
            settings.effortDisplay !== DEFAULT_UNIFIED_SETTINGS.effortDisplay ? (
              <SettingResetButton
                ariaLabel={gt`Reset effort display to default`}
                onClick={() =>
                  updateSettings({ effortDisplay: DEFAULT_UNIFIED_SETTINGS.effortDisplay })
                }
              />
            ) : null
          }
          control={
            <div className="w-full sm:w-40">
              <Select
                value={settings.effortDisplay}
                onValueChange={(value) => {
                  if (value === "bars" || value === "label")
                    updateSettings({ effortDisplay: value });
                }}
              >
                <SelectTrigger size="sm" className="w-full min-w-0" aria-label={gt`Effort display`}>
                  <SelectValue>{m(EFFORT_DISPLAY_LABELS[settings.effortDisplay])}</SelectValue>
                </SelectTrigger>
                <SelectPopup align="end" alignItemWithTrigger={false}>
                  <SelectItem value="label">{gt`Word (default)`}</SelectItem>
                  <SelectItem value="bars">{m(EFFORT_DISPLAY_LABELS.bars)}</SelectItem>
                </SelectPopup>
              </Select>
            </div>
          }
        />
        <SettingsRow
          {...searchableSetting("math-rendering")}
          description={gt`Typeset LaTeX math, such as $x^2$ or \\[x^2\\], in messages and Markdown previews. The composer keeps TeX source editable.`}
          resetAction={
            settings.mathRenderingEnabled !== DEFAULT_UNIFIED_SETTINGS.mathRenderingEnabled ? (
              <SettingResetButton
                ariaLabel={gt`Reset math rendering to default`}
                onClick={() =>
                  updateSettings({
                    mathRenderingEnabled: DEFAULT_UNIFIED_SETTINGS.mathRenderingEnabled,
                  })
                }
              />
            ) : null
          }
          control={
            <Switch
              checked={settings.mathRenderingEnabled}
              onCheckedChange={(checked) =>
                updateSettings({ mathRenderingEnabled: Boolean(checked) })
              }
              aria-label={gt`Render math`}
            />
          }
        />
        <AdvancedSettings
          targetIds={[
            searchableSetting("panel-animations").id,
            searchableSetting("environment-identification").id,
            searchableSetting("composer-context").id,
          ]}
        >
          <SettingsRow
            {...searchableSetting("panel-animations")}
            description={gt`Set how fast panels open and close.`}
            control={
              <div className="grid w-full grid-cols-[5rem_minmax(0,1fr)] items-center gap-3 sm:w-auto sm:grid-cols-[7rem_13rem] sm:gap-4">
                <PanelAnimationsPreview durationMs={settings.panelAnimationDurationMs} />
                <div className="flex w-full items-center gap-3">
                  <output
                    className="min-w-16 rounded-md bg-muted px-2 py-1 text-center font-mono text-xs font-medium tabular-nums text-foreground"
                    htmlFor="panel-animation-duration"
                  >
                    {settings.panelAnimationDurationMs} ms
                  </output>
                  <input
                    aria-label={gt`Panel animation duration`}
                    className="settings-slider min-w-0 flex-1"
                    id="panel-animation-duration"
                    max={MAX_PANEL_ANIMATION_DURATION_MS}
                    min={MIN_PANEL_ANIMATION_DURATION_MS}
                    onChange={(event) => {
                      const panelAnimationDurationMs = Number(event.currentTarget.value);
                      if (
                        Number.isInteger(panelAnimationDurationMs) &&
                        panelAnimationDurationMs >= MIN_PANEL_ANIMATION_DURATION_MS &&
                        panelAnimationDurationMs <= MAX_PANEL_ANIMATION_DURATION_MS
                      ) {
                        updateSettings({ panelAnimationDurationMs });
                      }
                    }}
                    step={25}
                    style={panelAnimationDurationSliderStyle}
                    type="range"
                    value={settings.panelAnimationDurationMs}
                  />
                </div>
              </div>
            }
            resetAction={
              settings.panelAnimationDurationMs !==
              DEFAULT_UNIFIED_SETTINGS.panelAnimationDurationMs ? (
                <SettingResetButton
                  ariaLabel={gt`Reset panel animations to default`}
                  onClick={() =>
                    updateSettings({
                      panelAnimationDurationMs: DEFAULT_UNIFIED_SETTINGS.panelAnimationDurationMs,
                    })
                  }
                />
              ) : null
            }
          />
          <SettingsRow
            {...searchableSetting("environment-identification")}
            description={environmentIdentificationDescription}
            resetAction={
              settings.environmentIdentificationMode !== DEFAULT_ENVIRONMENT_IDENTIFICATION_MODE ? (
                <SettingResetButton
                  ariaLabel={gt`Reset environment identification to default`}
                  onClick={() =>
                    updateSettings({
                      environmentIdentificationMode: DEFAULT_ENVIRONMENT_IDENTIFICATION_MODE,
                    })
                  }
                />
              ) : null
            }
            control={
              <Select
                value={settings.environmentIdentificationMode}
                onValueChange={(value) => {
                  const option = environmentIdentificationOptionList.find(
                    ([optionValue]) => optionValue === value,
                  );
                  if (option) updateSettings({ environmentIdentificationMode: option[0] });
                }}
              >
                <SelectTrigger
                  size="sm"
                  className="w-full sm:w-40"
                  aria-label={gt`Environment identification`}
                >
                  <SelectValue>{environmentIdentificationLabel}</SelectValue>
                </SelectTrigger>
                <SelectPopup align="end" alignItemWithTrigger={false}>
                  {environmentIdentificationOptionList.map(([value, label]) => (
                    <SelectItem hideIndicator key={value} value={value}>
                      {m(label)}
                    </SelectItem>
                  ))}
                </SelectPopup>
              </Select>
            }
          />
          <SettingsRow
            {...searchableSetting("composer-context")}
            description={gt`Keep branch and worktree controls below the composer after a thread starts.`}
            resetAction={
              settings.persistComposerContextStrip !==
              DEFAULT_UNIFIED_SETTINGS.persistComposerContextStrip ? (
                <SettingResetButton
                  ariaLabel={gt`Reset composer context to default`}
                  onClick={() =>
                    updateSettings({
                      persistComposerContextStrip:
                        DEFAULT_UNIFIED_SETTINGS.persistComposerContextStrip,
                    })
                  }
                />
              ) : null
            }
            control={
              <Switch
                checked={settings.persistComposerContextStrip}
                onCheckedChange={(checked) =>
                  updateSettings({ persistComposerContextStrip: Boolean(checked) })
                }
                aria-label={gt`Keep composer context visible in active threads`}
              />
            }
          />
        </AdvancedSettings>
      </SettingsSection>

      <TypographySection />
    </SettingsPageContainer>
  );
}

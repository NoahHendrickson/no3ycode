import { modelChipIcon } from "../lib/contextChipIconSource";
import { useMemo } from "react";
import {
  assistantCitationLabel,
  parseAssistantCitationHref,
} from "@t3tools/shared/assistantCitations";
import { Image } from "react-native";
import type { LinkPillContent, MarkdownStyle } from "react-native-enriched-markdown";
import type { ComposerContextRecord } from "@t3tools/contracts/composerContext";
import type { MessageResolver } from "../i18n/messages";
import { contextChipAccent, contextChipPresentation } from "../lib/composerChipPresentation";
import { CONTEXT_CHIP_ICON_SOURCES } from "../lib/contextChipIcons.generated";
import { useAppearancePreferences } from "../features/settings/appearance/AppearancePreferencesProvider";
import { contextChipIconSource } from "../lib/contextChipIconSource";
import { markdownFileIconSource } from "../lib/markdownFileIcons";
import { markdownLinkIcon } from "../lib/markdownLinkIcons";
import { useUniwindTheme } from "../lib/useUniwindTheme";
import { resolveMarkdownFileIcon, resolveMarkdownLinkPresentation } from "../lib/markdownLinks";
import type {
  MarkdownLinkCustomization,
  SelectableMarkdownTextProps,
} from "./SelectableMarkdownText.types";
import {
  enrichedContextLinkPresentation,
  enrichedLinkVariantPattern,
  enrichedModelReference,
  enrichedSkillReference,
  enrichedThreadLinkPresentation,
} from "../lib/enrichedLinkPresentation";
import { formatProviderSkillDisplayName } from "@t3tools/shared/inlineSkills";
/* fork:begin fork-file-link-ink — see .fork/customizations.yaml#fork-file-link-ink */
import { parseThreadLinkHref } from "@t3tools/shared/threadLinks";
/* fork:end fork-file-link-ink */
/* fork:begin no3y-mobile-interface-font — see .fork/customizations.yaml#no3y-mobile-interface-font */
import { useFontFamilies } from "../lib/fontFamilies";
/* fork:end no3y-mobile-interface-font */
/* fork:begin no3y-mobile-redesign — see .fork/customizations.yaml#no3y-mobile-redesign */
import type { No3yChipSizes } from "../../fork/no3yChipHeight";
/* fork:end no3y-mobile-redesign */
/* fork:begin no3y-subagent-link-chip — see .fork/customizations.yaml#no3y-subagent-link-chip */
import { NO3Y_INLINE_CODE_CHIP } from "../../fork/no3yTranscriptSpacing";
/* fork:end no3y-subagent-link-chip */

function chipCustomization(
  chip: ReturnType<typeof enrichedContextLinkPresentation>,
): MarkdownLinkCustomization | undefined {
  if (!chip) return undefined;
  return {
    label: chip.label,
    icon: contextChipIconSource(chip.icon),
    chip: { accent: chip.accent, tintsIcon: chip.icon.kind === "chip" },
  };
}

export function enrichedContextLinkCustomization(
  href: string,
  records?: ReadonlyArray<ComposerContextRecord>,
  resolve?: MessageResolver,
  locale?: string,
) {
  return chipCustomization(enrichedContextLinkPresentation(href, records, resolve, locale));
}

export function enrichedThreadLinkCustomization(href: string) {
  return chipCustomization(enrichedThreadLinkPresentation(href));
}

export function withChipIcon(
  customization: MarkdownLinkCustomization | undefined,
  iconUri: string | undefined,
): MarkdownLinkCustomization | undefined {
  return iconUri && customization?.chip
    ? {
        ...customization,
        icon: { uri: iconUri },
        chip: { ...customization.chip, tintsIcon: false },
      }
    : customization;
}

function presentation(
  url: string,
  props: Pick<
    SelectableMarkdownTextProps,
    "linkCustomization" | "skills" | "models" | "textStyle" | "localFileLinks"
  >,
): MarkdownLinkCustomization | undefined {
  const custom = props.linkCustomization?.(url);
  if (custom) return custom;
  const citation = parseAssistantCitationHref(url);
  if (citation)
    return {
      label: assistantCitationLabel(citation),
      icon: CONTEXT_CHIP_ICON_SOURCES["message-circle"],
      chip: { accent: contextChipPresentation("citation").accent, tintsIcon: true },
    };
  const context = enrichedContextLinkCustomization(url);
  if (context) return context;
  const skill = enrichedSkillReference(url, props.skills);
  if (skill)
    return {
      label: formatProviderSkillDisplayName(skill),
      icon: CONTEXT_CHIP_ICON_SOURCES.skill,
      chip: { accent: contextChipPresentation("skill").accent, tintsIcon: true },
    };
  const model = enrichedModelReference(url, props.models);
  if (model) {
    const icon = modelChipIcon(model);
    return {
      label: model.label,
      icon: icon.source,
      chip: {
        accent: icon.accent,
        tintsIcon: icon.tintsIcon,
      },
    };
  }
  const link = resolveMarkdownLinkPresentation(url);
  if (link.kind === "file" && props.localFileLinks !== false)
    return {
      label: link.label,
      icon: markdownFileIconSource(link.icon),
      chip: { accent: contextChipPresentation("mention").accent, tintsIcon: false },
      /* fork:begin no3y-mobile-redesign — see .fork/customizations.yaml#no3y-mobile-redesign */
      fileReference: true,
      /* fork:end no3y-mobile-redesign */
    };
  const icon = link.kind === "external" ? markdownLinkIcon(link.host) : null;
  return icon
    ? {
        color: props.textStyle.linkColor,
        icon: icon.source,
        ...(icon.tints ? { iconTintColor: props.textStyle.linkColor } : {}),
      }
    : undefined;
}

export function useEnrichedLinkVariants(
  urls: ReadonlyArray<string>,
  props: SelectableMarkdownTextProps,
  fileHrefs: ReadonlySet<string>,
  /* fork:begin no3y-mobile-redesign — see .fork/customizations.yaml#no3y-mobile-redesign */
  chipSizes?: No3yChipSizes,
  /* fork:end no3y-mobile-redesign */
) {
  const {
    linkCustomization,
    skills,
    models,
    textStyle,
    fileEmbedLabel,
    localFileLinks = true,
  } = props;
  const theme = useUniwindTheme();
  /* fork:begin no3y-mobile-interface-font — see .fork/customizations.yaml#no3y-mobile-interface-font */
  const fontFamilies = useFontFamilies(useAppearancePreferences().fontFamilies);
  /* fork:end no3y-mobile-interface-font */
  const links = useMemo(() => {
    const byUrl = new Map<string, MarkdownLinkCustomization>();
    for (const url of urls) {
      if (byUrl.has(url)) continue;
      const label = fileHrefs.has(url) ? fileEmbedLabel?.(url, false) : null;
      const link = label ? resolveMarkdownLinkPresentation(url) : null;
      const value = label
        ? {
            label,
            color: textStyle.fileTextColor,
            icon: markdownFileIconSource(
              link?.kind === "file" ? link.icon : resolveMarkdownFileIcon(label),
            ),
            /* fork:begin no3y-mobile-redesign — see .fork/customizations.yaml#no3y-mobile-redesign */
            fileReference: true as const,
            /* fork:end no3y-mobile-redesign */
          }
        : presentation(url, { linkCustomization, skills, models, textStyle, localFileLinks });
      if (value) byUrl.set(url, value);
    }
    return byUrl;
  }, [
    urls,
    linkCustomization,
    skills,
    models,
    textStyle,
    fileHrefs,
    fileEmbedLabel,
    localFileLinks,
  ]);
  const chipForegrounds = useMemo(
    () =>
      new Map(
        [...links].map(([url, link]) => [
          url,
          link.chip
            ? /* fork:begin fork-file-link-ink — see .fork/customizations.yaml#fork-file-link-ink */
              parseThreadLinkHref(url)
              ? textStyle.linkColor
              : /* fork:end fork-file-link-ink */
                (contextChipAccent(link.chip.accent, theme, textStyle.color) ?? textStyle.color)
            : undefined,
        ]),
      ),
    [links, textStyle, theme],
  );
  const icons = useMemo(
    () =>
      new Map(
        [...links].map(([url, link]) => [
          url,
          {
            iconUri: link.icon ? Image.resolveAssetSource(link.icon)?.uri : undefined,
            iconTintColor: link.chip?.tintsIcon ? chipForegrounds.get(url) : link.iconTintColor,
          },
        ]),
      ),
    [chipForegrounds, links],
  );
  // A link that shows its own text wraps with its icon in front; a pill is one unbreakable box,
  // so only links that swap in a short label become pills.
  const linkVariants = useMemo<MarkdownStyle["linkVariants"]>(
    () =>
      Object.fromEntries(
        [...links].map(([url, link]) => {
          /* fork:begin no3y-subagent-link-chip — see .fork/customizations.yaml#no3y-subagent-link-chip */
          if (link.capsule) {
            return [
              enrichedLinkVariantPattern(url),
              {
                // Inline code's chip; where the reply draws one, a file chip's size matches its height.
                pill: {
                  borderColor: "transparent",
                  borderWidth: 0,
                  borderRadius: NO3Y_INLINE_CODE_CHIP.radius,
                  paddingHorizontal: NO3Y_INLINE_CODE_CHIP.paddingHorizontal,
                  paddingVertical: 0,
                  fontScale: NO3Y_INLINE_CODE_CHIP.fontScale,
                  ...chipSizes?.file,
                },
                fontFamily: textStyle.fontFamily,
                color: link.capsule.ink ?? textStyle.color,
                underline: false,
                backgroundColor: link.capsule.surface,
              },
            ];
          }
          /* fork:end no3y-subagent-link-chip */
          /* fork:begin no3y-mobile-redesign — see .fork/customizations.yaml#no3y-mobile-redesign */
          // A file reference wears inline code's chip, ink and size when the reply styles one.
          const codeChip =
            link.fileReference && textStyle.inlineCodeBackgroundColor !== undefined
              ? textStyle.inlineCodeChip
              : undefined;
          if (codeChip) {
            return [
              enrichedLinkVariantPattern(url),
              {
                pill: {
                  borderColor: "transparent",
                  borderWidth: 0,
                  borderRadius: codeChip.radius,
                  paddingHorizontal: codeChip.paddingHorizontal,
                  paddingVertical: 0,
                  fontScale: codeChip.fontScale,
                  ...chipSizes?.file,
                },
                fontFamily: textStyle.fontFamily,
                color: textStyle.fileTextColor,
                underline: false,
                backgroundColor: textStyle.inlineCodeBackgroundColor,
              },
            ];
          }
          /* fork:end no3y-mobile-redesign */
          const chipForeground = chipForegrounds.get(url);
          const icon = icons.get(url);
          const inlineIconUri = link.label === undefined && icon?.iconUri;
          return [
            enrichedLinkVariantPattern(url),
            {
              ...(inlineIconUri
                ? { inlineIcon: { iconUri: inlineIconUri, iconTintColor: icon.iconTintColor } }
                : {
                    pill: {
                      borderColor: "transparent",
                      borderWidth: 0,
                      borderRadius: 6,
                      paddingHorizontal: 5,
                      paddingVertical: 2,
                    },
                  }),
              /* fork:begin no3y-mobile-interface-font — see .fork/customizations.yaml#no3y-mobile-interface-font */
              fontFamily: chipForeground ? fontFamilies.medium : textStyle.fontFamily,
              /* fork:end no3y-mobile-interface-font */
              color: chipForeground ?? link.color ?? textStyle.fileTextColor,
              /* fork:begin no3y-subagent-link-chip — see .fork/customizations.yaml#no3y-subagent-link-chip */
              underline: link.underline === true,
              /* fork:end no3y-subagent-link-chip */
              backgroundColor: "transparent",
            },
          ];
        }),
      ),
    // fork:begin no3y-mobile-interface-font — see .fork/customizations.yaml#no3y-mobile-interface-font
    [chipForegrounds, fontFamilies, icons, links, textStyle, chipSizes],
    // fork:end no3y-mobile-interface-font
  );
  const linkPillContent = useMemo<Record<string, LinkPillContent>>(
    () =>
      Object.fromEntries(
        [...links].map(([url, link]) => [url, { label: link.label, ...icons.get(url) }]),
      ),
    [icons, links],
  );
  return { linkVariants, linkPillContent };
}

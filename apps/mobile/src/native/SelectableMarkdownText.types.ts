export interface NativeMarkdownTextStyle {
  readonly selectionColor?: string;
  readonly selectionHandleColor?: string;
  readonly color: string;
  readonly strongColor: string;
  readonly mutedColor: string;
  readonly linkColor: string;
  readonly inlineCodeColor: string;
  /* fork:begin no3y-mobile-redesign — see .fork/customizations.yaml#no3y-mobile-redesign */
  /** Fills inline code's chip; upstream leaves it transparent. */
  readonly inlineCodeBackgroundColor?: string;
  /**
   * The chip's corner radius, side padding and size against the body text; iOS only. Upstream draws
   * 2pt corners, no side padding and 0.9 text, and fills the line, so chips on consecutive lines
   * touch; the fork's chip hugs the code at fork/no3yChipHeight's height instead.
   */
  readonly inlineCodeChip?: {
    readonly radius: number;
    readonly paddingHorizontal: number;
    readonly fontScale: number;
  };
  /** iOS weight for bold text and headings; the fork otherwise draws them bold. */
  readonly emphasisFontWeight?: "500";
  /** Fills a table's header row; upstream uses the code block fill. */
  readonly tableHeaderBackgroundColor?: string;
  /* fork:end no3y-mobile-redesign */
  readonly codeColor: string;
  readonly codeBackgroundColor: string;
  readonly codeBlockBackgroundColor: string;
  readonly fileTextColor: string;
  readonly quoteMarkerColor: string;
  readonly dividerColor: string;
  readonly contextChipBorderColor?: string;
  readonly fontSize: number;
  readonly lineHeight: number;
  readonly fontFamily: string;
  readonly headingFontFamily: string;
  readonly boldFontFamily: string;
  readonly monoFontFamily: string;
  readonly headingFontSizes?: ReadonlyArray<number>;
}

export interface SelectableMarkdownSkill {
  readonly name: string;
  readonly displayName?: string | null;
  readonly path?: string;
}

export interface SelectableMarkdownModel {
  readonly source: string;
  readonly label: string;
  readonly providerLabel: string;
  readonly driver: string;
  readonly iconUrl?: string | undefined;
}

export interface MarkdownImageRequest {
  readonly href: string;
  readonly alt: string | null;
  readonly title: string | null;
}

/** Host apps resolve workspace-relative images. Return null to retain Enriched's native media rendering. */
export type MarkdownImageRenderer = (image: MarkdownImageRequest) => import("react").ReactNode;

export type MarkdownImageSourceResolver = (
  image: MarkdownImageRequest,
) =>
  | { uri: string; headers?: Record<string, string> }
  | null
  | Promise<{ uri: string; headers?: Record<string, string> } | null>;

export interface MarkdownFileContextMenuAction {
  readonly id: string;
  readonly title: string;
  readonly disabled?: boolean;
}

export interface MarkdownFileContextMenu {
  readonly title?: string;
  readonly actions: ReadonlyArray<MarkdownFileContextMenuAction>;
}

export interface MarkdownLinkCustomization {
  readonly iconTintColor?: string;
  readonly color?: string;
  readonly label?: string;
  readonly icon?: import("react-native").ImageSourcePropType;
  readonly chip?: { readonly accent?: string; readonly tintsIcon: boolean };
  /* fork:begin no3y-mobile-redesign — see .fork/customizations.yaml#no3y-mobile-redesign */
  /** A file reference, which the no3y reply draws as an inline code chip. */
  readonly fileReference?: true;
  /* fork:end no3y-mobile-redesign */
  /* fork:begin no3y-subagent-link-chip — see .fork/customizations.yaml#no3y-subagent-link-chip */
  /** Inline code's chip in its own wash, and ink (else the body's). */
  readonly capsule?: { readonly surface: string; readonly ink: string | undefined };
  /** Underlines a link that shows its own text. */
  readonly underline?: true;
  /* fork:end no3y-subagent-link-chip */
}

export interface SelectableMarkdownTextProps {
  readonly markdown: string;
  readonly userMessage?: boolean;
  readonly textStyle: NativeMarkdownTextStyle;
  readonly skills?: ReadonlyArray<SelectableMarkdownSkill>;
  readonly models?: ReadonlyArray<SelectableMarkdownModel>;
  readonly preserveSoftBreaks?: boolean;
  readonly onLinkPress?: (href: string) => void;
  readonly onCiteText?: (text: string) => void;
  readonly onCopyThought?: () => void;
  /** Adds Read from here to the selection menu; `start` is where it starts in its block. */
  readonly onReadFromSelection?: (selection: {
    readonly text: string;
    readonly start: number;
  }) => void;
  readonly fileContextMenu?: (href: string) => MarkdownFileContextMenu | undefined;
  readonly onFileContextMenuAction?: (href: string, actionId: string) => void;
  readonly linkCustomization?: (href: string) => MarkdownLinkCustomization | undefined;
  readonly contextClipboardFragment?: string;
  readonly renderImage?: MarkdownImageRenderer;
  readonly fileEmbedLabel?: (href: string, standalone: boolean) => string | null;
  readonly localFileLinks?: boolean;
  /** The host's `windowsDrivePaths` capability; `false` leaves inline `C:\x` as code. */
  readonly windowsDrivePaths?: boolean;
  readonly resolveImageSource?: MarkdownImageSourceResolver;
  readonly onImagePress?: (href: string) => void;
  /**
   * Makes task checkboxes tappable. The renderer ticks the box itself; `index` counts checkboxes
   * in document order and `checked` is the new state.
   */
  readonly onTaskListItemPress?: (event: {
    readonly index: number;
    readonly checked: boolean;
    readonly text: string;
  }) => void;
  /** A tap on plain text; links, images, checkboxes, and table cells keep their taps. */
  readonly onTextPress?: (event: import("react-native-enriched-markdown").TextPressEvent) => void;
  /** Ranges of the text the view shows, painted behind it; see `onRenderedTextChange`. */
  readonly highlights?: ReadonlyArray<import("react-native-enriched-markdown").TextHighlight>;
  readonly onRenderedTextChange?: (
    event: import("react-native-enriched-markdown").RenderedTextChangeEvent,
  ) => void;
  readonly onHighlightLayout?: (
    event: import("react-native-enriched-markdown").HighlightLayoutEvent,
  ) => void;
  readonly marginTop?: number;
  readonly marginBottom?: number;
  readonly writingDirection?: "ltr" | "rtl";
  readonly textAlign?: "left" | "right";
}

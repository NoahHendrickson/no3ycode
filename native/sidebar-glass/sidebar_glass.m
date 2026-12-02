// Native macOS Liquid Glass sidebar & draft composer addon for T3 Code desktop.
//
// On macOS 27+, mounts AppKit's NSSplitViewController +
// NSSplitViewItem.sidebarWithViewController: behind Chromium's web view so the
// docked sidebar gets native Liquid Glass blur and live edge refraction. A second
// split item, at a docked stage panel's frame, gives that panel the same glass.
// On macOS 26, falls back to a framed inset NSGlassEffectView. On macOS < 26 or
// when Reduce Transparency / Increase Contrast is enabled, reports unsupported
// so Electron keeps its built-in vibrancy fallback.

#import <AppKit/AppKit.h>
#import <QuartzCore/QuartzCore.h>
#import <objc/message.h>
#import <objc/runtime.h>
#include <node_api.h>
#include <math.h>
#include <stdbool.h>
#include <stdint.h>

static void run_on_main(dispatch_block_t block) {
  if ([NSThread isMainThread]) {
    block();
  } else {
    dispatch_sync(dispatch_get_main_queue(), block);
  }
}

static NSInteger macos_major_version(void) {
  return NSProcessInfo.processInfo.operatingSystemVersion.majorVersion;
}

static bool glass_accessibility_blocked(void) {
  NSWorkspace *ws = NSWorkspace.sharedWorkspace;
  return ws.accessibilityDisplayShouldReduceTransparency ||
         ws.accessibilityDisplayShouldIncreaseContrast;
}

static bool is_liquid_glass_supported_on_main(void) {
  if (glass_accessibility_blocked()) return false;
  NSInteger major = macos_major_version();
  if (major >= 27) return true;
  if (major >= 26 && NSClassFromString(@"NSGlassEffectView") != nil) return true;
  return false;
}

@interface T3UnderSiblingsLayer : CALayer
@end

@implementation T3UnderSiblingsLayer
- (CGFloat)zPosition {
  return -1000.0;
}
- (void)setZPosition:(CGFloat)zPosition {
  (void)zPosition;
  [super setZPosition:-1000.0];
}
@end

@interface T3SidebarGlassHolder : NSView
@property(nonatomic, strong, nullable) NSSplitViewController *splitVC;
@property(nonatomic, strong, nullable) NSSplitViewItem *sidebarItem;
@property(nonatomic, strong, nullable) NSView *glassView;
@property(nonatomic, assign) BOOL usingSplitView;
@end

@implementation T3SidebarGlassHolder
- (instancetype)initWithFrame:(NSRect)frameRect {
  self = [super initWithFrame:frameRect];
  if (self != nil) {
    self.wantsLayer = YES;
  }
  return self;
}

- (CALayer *)makeBackingLayer {
  T3UnderSiblingsLayer *layer = [T3UnderSiblingsLayer layer];
  layer.zPosition = -1000.0;
  return layer;
}

- (NSView *)hitTest:(NSPoint)point {
  (void)point;
  return nil;
}

- (BOOL)isAccessibilityElement {
  return NO;
}

- (NSArray *)accessibilityChildren {
  return @[];
}
@end

static const void *kHolderAssocKey = &kHolderAssocKey;
static const void *kDraftHolderAssocKey = &kDraftHolderAssocKey;
static const void *kPanelHolderAssocKey = &kPanelHolderAssocKey;

typedef struct {
  CGFloat x;
  CGFloat y;
  CGFloat width;
  CGFloat height;
  CGFloat cornerRadius;
} T3GlassCardRect;

/* A card move the page animates in CSS: AppKit runs it on the same curve, since
   per-frame updates from the page cannot keep up with the glass. */
typedef struct {
  bool enabled;
  double duration;
  float x1;
  float y1;
  float x2;
  float y2;
} T3GlassCardAnimation;

@interface T3DraftBackdropView : NSView
@property(nonatomic, strong, nullable) NSBitmapImageRep *imageRep;
@end

@implementation T3DraftBackdropView
- (instancetype)initWithFrame:(NSRect)frameRect {
  self = [super initWithFrame:frameRect];
  if (self != nil) {
    self.wantsLayer = YES;
    self.layerContentsRedrawPolicy = NSViewLayerContentsRedrawOnSetNeedsDisplay;
  }
  return self;
}

- (BOOL)wantsUpdateLayer {
  return YES;
}

- (void)updateLayer {
  CALayer *layer = self.layer;
  if (layer == nil) return;
  layer.contentsGravity = kCAGravityResize;
  layer.opaque = YES;
  layer.magnificationFilter = kCAFilterNearest;
  layer.minificationFilter = kCAFilterLinear;
  layer.contents = self.imageRep != nil ? (__bridge id)self.imageRep.CGImage : nil;
}

- (NSView *)hitTest:(NSPoint)point {
  (void)point;
  return nil;
}
@end

@interface T3DraftGlassHolder : NSView
@property(nonatomic, strong) T3DraftBackdropView *imageView;
@property(nonatomic, strong) NSMutableArray<NSView *> *cardViews;
@property(nonatomic, copy, nullable) NSString *imageKey;
@end

@implementation T3DraftGlassHolder
- (instancetype)initWithFrame:(NSRect)frameRect {
  self = [super initWithFrame:frameRect];
  if (self != nil) {
    self.wantsLayer = YES;
    self.layer.masksToBounds = YES;
    _imageView = [[T3DraftBackdropView alloc] initWithFrame:NSZeroRect];
    [self addSubview:_imageView];
    _cardViews = [NSMutableArray array];
  }
  return self;
}

- (CALayer *)makeBackingLayer {
  T3UnderSiblingsLayer *layer = [T3UnderSiblingsLayer layer];
  layer.zPosition = -1000.0;
  layer.masksToBounds = YES;
  return layer;
}

- (NSView *)hitTest:(NSPoint)point {
  (void)point;
  return nil;
}

- (BOOL)isAccessibilityElement {
  return NO;
}

- (NSArray *)accessibilityChildren {
  return @[];
}
@end

static NSColor *color_from_rgb24(uint32_t rgb) {
  CGFloat r = ((rgb >> 16) & 0xFF) / 255.0;
  CGFloat g = ((rgb >> 8) & 0xFF) / 255.0;
  CGFloat b = (rgb & 0xFF) / 255.0;
  return [NSColor colorWithSRGBRed:r green:g blue:b alpha:1.0];
}

static NSView *root_view_from_handle(napi_env env, napi_value val) {
  bool is_buf = false;
  if (napi_is_buffer(env, val, &is_buf) != napi_ok || !is_buf) return nil;
  void *data = NULL;
  size_t len = 0;
  if (napi_get_buffer_info(env, val, &data, &len) != napi_ok || data == NULL ||
      len < sizeof(void *)) {
    return nil;
  }
  return *(__unsafe_unretained NSView **)data;
}

static NSView *content_view_for(NSView *rootView) {
  if (rootView == nil) return nil;
  NSWindow *window = rootView.window;
  return window != nil ? window.contentView : rootView;
}

static bool remove_holder(NSView *rootView, const void *key) {
  NSView *contentView = content_view_for(rootView);
  if (contentView == nil) return false;
  NSView *holder = objc_getAssociatedObject(contentView, key);
  if (holder == nil) return false;
  [holder removeFromSuperview];
  objc_setAssociatedObject(contentView, key, nil, OBJC_ASSOCIATION_ASSIGN);
  return true;
}

static bool hide_sidebar_glass_on_main(NSView *rootView) {
  return remove_holder(rootView, kHolderAssocKey);
}

static bool hide_draft_glass_on_main(NSView *rootView) {
  return remove_holder(rootView, kDraftHolderAssocKey);
}

/* macOS 27+: AppKit's own sidebar split item is the material. It renders the same at any frame
   in the window, which is what lets a stage panel wear the sidebar's glass. */
static void install_split_sidebar(T3SidebarGlassHolder *holder, CGFloat width) {
  NSViewController *sidebarVC = [[NSViewController alloc] init];
  sidebarVC.view = [[NSView alloc] initWithFrame:NSZeroRect];
  NSSplitViewItem *item = [NSSplitViewItem sidebarWithViewController:sidebarVC];
  item.canCollapse = NO;
  item.springLoaded = NO;
  item.minimumThickness = width;
  item.maximumThickness = width;

  NSSplitViewController *splitVC = [[NSSplitViewController alloc] init];
  [splitVC addSplitViewItem:item];
  splitVC.view.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
  splitVC.view.accessibilityElement = NO;
  splitVC.view.accessibilityChildren = @[];
  [holder addSubview:splitVC.view];

  holder.splitVC = splitVC;
  holder.sidebarItem = item;
  holder.usingSplitView = YES;
}

static void set_split_sidebar_width(T3SidebarGlassHolder *holder, CGFloat width) {
  if (holder.sidebarItem != nil) {
    if (width < holder.sidebarItem.minimumThickness) {
      holder.sidebarItem.minimumThickness = width;
      holder.sidebarItem.maximumThickness = width;
    } else {
      holder.sidebarItem.maximumThickness = width;
      holder.sidebarItem.minimumThickness = width;
    }
  }
  if (holder.splitVC != nil) {
    holder.splitVC.view.frame = holder.bounds;
  }
}

static void apply_window_backing(NSWindow *window, bool hasBacking, uint32_t backingRgb) {
  if (window == nil) return;
  window.opaque = NO;
  window.backgroundColor = hasBacking ? color_from_rgb24(backingRgb) : [NSColor clearColor];
}

/* bandHeight 0 runs the glass the full content height beside the docked sidebar; otherwise it is
   a band that tall pinned to the window's top edge (Flat Glass's tab row). The holder's frame,
   resizing and the macOS 26 pane's inset and corners are all decided here. */
static void apply_sidebar_frame(T3SidebarGlassHolder *holder, NSView *contentView, CGFloat width,
                                CGFloat bandHeight) {
  bool band = bandHeight > 0;
  CGFloat contentHeight = contentView.bounds.size.height;
  CGFloat height = band ? fmin(bandHeight, contentHeight) : contentHeight;
  holder.frame = NSMakeRect(0, contentHeight - height, width, height);
  holder.autoresizingMask = band ? NSViewMinYMargin : NSViewHeightSizable;
  if (holder.usingSplitView) {
    set_split_sidebar_width(holder, width);
  } else if (holder.glassView != nil) {
    // The docked sidebar floats as an inset rounded pane; a band, only a tab row tall, fills
    // its row edge to edge rather than shrinking to a pill.
    CGFloat inset = band ? 0.0 : 8.0;
    holder.glassView.frame = NSMakeRect(inset, inset, fmax(1.0, width - inset * 2.0),
                                        fmax(1.0, height - inset * 2.0));
    SEL setCornerRadius = sel_registerName("setCornerRadius:");
    if ([holder.glassView respondsToSelector:setCornerRadius]) {
      ((void (*)(id, SEL, CGFloat))objc_msgSend)(holder.glassView, setCornerRadius,
                                                 band ? 0.0 : 14.0);
    }
  }
}

static bool show_sidebar_glass_on_main(NSView *rootView, CGFloat width, CGFloat bandHeight,
                                       bool hasBacking, uint32_t backingRgb) {
  if (rootView == nil || width <= 0) return false;
  if (!is_liquid_glass_supported_on_main()) {
    // Reduce Transparency or Increase Contrast turned on while mounted: the renderer
    // falls back to its opaque sidebar, so the glass behind it has to go too.
    hide_sidebar_glass_on_main(rootView);
    return false;
  }

  NSWindow *window = rootView.window;
  NSView *contentView = content_view_for(rootView);
  if (contentView == nil) return false;

  T3SidebarGlassHolder *holder = objc_getAssociatedObject(contentView, kHolderAssocKey);
  if (holder == nil) {
    holder = [[T3SidebarGlassHolder alloc] initWithFrame:NSZeroRect];

    if (macos_major_version() >= 27) {
      install_split_sidebar(holder, width);
    } else {
      Class glassCls = NSClassFromString(@"NSGlassEffectView");
      if (glassCls == nil) return false;
      NSView *glass = [[glassCls alloc] initWithFrame:NSZeroRect];
      glass.autoresizingMask = NSViewHeightSizable;
      // Private (no public variant setter on macOS 26); respondsToSelector keeps a
      // removal harmless, falling back to the default glass.
      SEL setVariant = sel_registerName("set_variant:");
      if ([glass respondsToSelector:setVariant]) {
        ((void (*)(id, SEL, long long))objc_msgSend)(glass, setVariant, 16);
      }
      [holder addSubview:glass];
      holder.glassView = glass;
      holder.usingSplitView = NO;
    }

    [contentView addSubview:holder positioned:NSWindowBelow relativeTo:nil];
    objc_setAssociatedObject(contentView, kHolderAssocKey, holder, OBJC_ASSOCIATION_RETAIN_NONATOMIC);
  }
  apply_sidebar_frame(holder, contentView, width, bandHeight);
  apply_window_backing(window, hasBacking, backingRgb);

  return true;
}

static bool hide_panel_glass_on_main(NSView *rootView) {
  return remove_holder(rootView, kPanelHolderAssocKey);
}

/* A docked stage panel's glass at `topDown` (points, from the content view's top left). macOS 27+
   only: macOS 26's stand-in is an inset rounded pane, which would not match the sidebar there. */
static bool show_panel_glass_on_main(NSView *rootView, NSRect topDown, bool hasBacking,
                                     uint32_t backingRgb) {
  if (rootView == nil || topDown.size.width <= 0 || topDown.size.height <= 0) return false;
  if (!is_liquid_glass_supported_on_main() || macos_major_version() < 27) {
    hide_panel_glass_on_main(rootView);
    return false;
  }

  NSView *contentView = content_view_for(rootView);
  if (contentView == nil) return false;
  CGFloat contentHeight = contentView.bounds.size.height;
  NSRect frame = NSMakeRect(topDown.origin.x,
                            contentHeight - topDown.origin.y - topDown.size.height,
                            topDown.size.width, topDown.size.height);

  T3SidebarGlassHolder *holder = objc_getAssociatedObject(contentView, kPanelHolderAssocKey);
  if (holder == nil) {
    holder = [[T3SidebarGlassHolder alloc] initWithFrame:frame];
    install_split_sidebar(holder, frame.size.width);
    [contentView addSubview:holder positioned:NSWindowBelow relativeTo:nil];
    objc_setAssociatedObject(contentView, kPanelHolderAssocKey, holder,
                             OBJC_ASSOCIATION_RETAIN_NONATOMIC);
  }
  // Tracks a live window resize until the page re-sends: the stage column grows with the window,
  // and the rightmost panel keeps to the right edge.
  BOOL rightmost = NSMaxX(frame) >= contentView.bounds.size.width - 0.5;
  holder.autoresizingMask = NSViewHeightSizable | (rightmost ? NSViewMinXMargin : 0);
  holder.frame = frame;
  set_split_sidebar_width(holder, frame.size.width);
  apply_window_backing(rootView.window, hasBacking, backingRgb);
  return true;
}

static bool set_draft_glass_on_main(NSView *rootView, NSRect stageTopDown, NSString *imageKey,
                                    NSData * _Nullable imageData, NSRect imageTopDown,
                                    const T3GlassCardRect *cards, size_t cardCount,
                                    T3GlassCardAnimation animation) {
  if (rootView == nil || stageTopDown.size.width <= 0 || stageTopDown.size.height <= 0) {
    return false;
  }
  Class glassCls = NSClassFromString(@"NSGlassEffectView");
  if (glassCls == nil || !is_liquid_glass_supported_on_main()) {
    hide_draft_glass_on_main(rootView);
    return false;
  }

  NSView *contentView = content_view_for(rootView);
  if (contentView == nil) return false;

  CGFloat contentHeight = contentView.bounds.size.height;
  CGFloat stageAppKitY = contentHeight - stageTopDown.origin.y - stageTopDown.size.height;
  NSRect stageFrame =
      NSMakeRect(stageTopDown.origin.x, stageAppKitY, stageTopDown.size.width, stageTopDown.size.height);

  T3DraftGlassHolder *holder = objc_getAssociatedObject(contentView, kDraftHolderAssocKey);
  BOOL needsImage =
      holder == nil || holder.imageView.imageRep == nil || ![holder.imageKey isEqualToString:imageKey];
  NSBitmapImageRep *decodedRep = nil;
  if (needsImage) {
    if (imageData == nil || imageData.length == 0) {
      return false;
    }
    decodedRep = [[NSBitmapImageRep alloc] initWithData:imageData];
    if (decodedRep == nil || decodedRep.CGImage == NULL) {
      return false;
    }
  }

  if (holder == nil) {
    holder = [[T3DraftGlassHolder alloc] initWithFrame:stageFrame];
    // Chromium lays out from the top; without this a live vertical resize drags the
    // layer (anchored bottom-left) until the renderer's next update lands.
    holder.autoresizingMask = NSViewMinYMargin;
    [contentView addSubview:holder positioned:NSWindowBelow relativeTo:nil];
    objc_setAssociatedObject(contentView, kDraftHolderAssocKey, holder,
                             OBJC_ASSOCIATION_RETAIN_NONATOMIC);
  }
  if (decodedRep != nil) {
    holder.imageView.imageRep = decodedRep;
    holder.imageKey = imageKey;
  }

  [CATransaction begin];
  [CATransaction setDisableActions:YES];

  holder.frame = stageFrame;
  holder.layer.masksToBounds = YES;

  CGFloat imgAppKitY = stageTopDown.size.height - imageTopDown.origin.y - imageTopDown.size.height;
  holder.imageView.frame =
      NSMakeRect(imageTopDown.origin.x, imgAppKitY, imageTopDown.size.width, imageTopDown.size.height);
  [holder.imageView setNeedsDisplay:YES];

  NSAppearance *darkAppearance = [NSAppearance appearanceNamed:NSAppearanceNameDarkAqua];
  NSColor *tint = [NSColor colorWithSRGBRed:0.0 green:0.0 blue:0.0 alpha:0.18];
  SEL setCornerRadius = sel_registerName("setCornerRadius:");
  SEL setStyle = sel_registerName("setStyle:");
  SEL setTintColor = sel_registerName("setTintColor:");

  NSMutableArray<NSView *> *animatedViews = [NSMutableArray array];
  NSMutableArray<NSValue *> *animatedFrames = [NSMutableArray array];

  while (holder.cardViews.count > cardCount) {
    NSView *extra = holder.cardViews.lastObject;
    [extra removeFromSuperview];
    [holder.cardViews removeLastObject];
  }

  for (size_t i = 0; i < cardCount; i++) {
    T3GlassCardRect c = cards[i];
    CGFloat localX = c.x - stageTopDown.origin.x;
    CGFloat localYTop = c.y - stageTopDown.origin.y;
    CGFloat cardAppKitY = stageTopDown.size.height - localYTop - c.height;
    NSRect cardFrame = NSMakeRect(localX, cardAppKitY, c.width, c.height);

    NSView *cardView = nil;
    if (i < holder.cardViews.count) {
      cardView = holder.cardViews[i];
      if (animation.enabled && !NSEqualRects(cardView.frame, cardFrame)) {
        [animatedViews addObject:cardView];
        [animatedFrames addObject:[NSValue valueWithRect:cardFrame]];
      } else {
        cardView.frame = cardFrame;
      }
    } else {
      cardView = [[glassCls alloc] initWithFrame:cardFrame];
      cardView.wantsLayer = YES;
      cardView.accessibilityElement = NO;
      cardView.accessibilityChildren = @[];
      cardView.appearance = darkAppearance;
      if ([cardView respondsToSelector:setStyle]) {
        ((void (*)(id, SEL, NSInteger))objc_msgSend)(cardView, setStyle, 0);
      }
      if ([cardView respondsToSelector:setTintColor]) {
        ((void (*)(id, SEL, NSColor *))objc_msgSend)(cardView, setTintColor, tint);
      }
      [holder addSubview:cardView];
      [holder.cardViews addObject:cardView];
    }

    if ([cardView respondsToSelector:setCornerRadius]) {
      ((void (*)(id, SEL, CGFloat))objc_msgSend)(cardView, setCornerRadius, c.cornerRadius);
    }
  }

  [CATransaction commit];

  if (animatedViews.count > 0) {
    [NSAnimationContext runAnimationGroup:^(NSAnimationContext *context) {
      context.duration = animation.duration;
      context.timingFunction = [CAMediaTimingFunction
          functionWithControlPoints:animation.x1:animation.y1:animation.x2:animation.y2];
      context.allowsImplicitAnimation = YES;
      for (NSUInteger i = 0; i < animatedViews.count; i++) {
        animatedViews[i].animator.frame = animatedFrames[i].rectValue;
      }
    }];
  }
  return true;
}

static bool read_opt_uint32(napi_env env, napi_value obj, const char *key, uint32_t *out) {
  bool has_prop = false;
  if (napi_has_named_property(env, obj, key, &has_prop) != napi_ok || !has_prop) return false;
  napi_value val;
  if (napi_get_named_property(env, obj, key, &val) != napi_ok) return false;
  napi_valuetype type;
  if (napi_typeof(env, val, &type) != napi_ok || type != napi_number) return false;
  double num = 0;
  if (napi_get_value_double(env, val, &num) != napi_ok || !isfinite(num) || num < 0) return false;
  *out = (uint32_t)num;
  return true;
}

static bool read_double_prop(napi_env env, napi_value obj, const char *key, double *out) {
  napi_value val;
  if (napi_get_named_property(env, obj, key, &val) != napi_ok) return false;
  double num = 0;
  if (napi_get_value_double(env, val, &num) != napi_ok || !isfinite(num)) return false;
  *out = num;
  return true;
}

static bool read_rect_prop(napi_env env, napi_value obj, const char *key, NSRect *out) {
  napi_value rectVal;
  if (napi_get_named_property(env, obj, key, &rectVal) != napi_ok) return false;
  double x = 0, y = 0, w = 0, h = 0;
  if (!read_double_prop(env, rectVal, "x", &x) || !read_double_prop(env, rectVal, "y", &y) ||
      !read_double_prop(env, rectVal, "width", &w) ||
      !read_double_prop(env, rectVal, "height", &h)) {
    return false;
  }
  *out = NSMakeRect((CGFloat)x, (CGFloat)y, (CGFloat)w, (CGFloat)h);
  return true;
}

static NSString * _Nullable read_opt_string(napi_env env, napi_value obj, const char *key) {
  bool has_prop = false;
  if (napi_has_named_property(env, obj, key, &has_prop) != napi_ok || !has_prop) return nil;
  napi_value val;
  if (napi_get_named_property(env, obj, key, &val) != napi_ok) return nil;
  napi_valuetype type;
  if (napi_typeof(env, val, &type) != napi_ok || type != napi_string) return nil;
  size_t len = 0;
  if (napi_get_value_string_utf8(env, val, NULL, 0, &len) != napi_ok) return nil;
  char *buf = (char *)malloc(len + 1);
  if (buf == NULL) return nil;
  size_t copied = 0;
  NSString *result = nil;
  if (napi_get_value_string_utf8(env, val, buf, len + 1, &copied) == napi_ok) {
    result = [[NSString alloc] initWithBytes:buf length:copied encoding:NSUTF8StringEncoding];
  }
  free(buf);
  return result;
}

static napi_value napi_is_supported(napi_env env, napi_callback_info info) {
  (void)info;
  __block bool supported = false;
  run_on_main(^{
    supported = is_liquid_glass_supported_on_main();
  });
  napi_value out;
  napi_get_boolean(env, supported, &out);
  return out;
}

static napi_value napi_show(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  napi_get_cb_info(env, info, &argc, argv, NULL, NULL);

  napi_value out;
  if (argc < 2) {
    napi_get_boolean(env, false, &out);
    return out;
  }

  NSView *rootView = root_view_from_handle(env, argv[0]);
  napi_value widthVal;
  double width = 0;
  if (rootView == nil ||
      napi_get_named_property(env, argv[1], "width", &widthVal) != napi_ok ||
      napi_get_value_double(env, widthVal, &width) != napi_ok || !isfinite(width) || width <= 0) {
    napi_get_boolean(env, false, &out);
    return out;
  }

  uint32_t backingRgb = 0;
  bool hasBacking = read_opt_uint32(env, argv[1], "backing", &backingRgb);
  uint32_t bandHeight = 0;
  read_opt_uint32(env, argv[1], "height", &bandHeight);

  __block bool ok = false;
  run_on_main(^{
    ok = show_sidebar_glass_on_main(rootView, (CGFloat)width, (CGFloat)bandHeight, hasBacking,
                                    backingRgb);
  });

  napi_get_boolean(env, ok, &out);
  return out;
}

static napi_value napi_hide(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  napi_get_cb_info(env, info, &argc, argv, NULL, NULL);

  napi_value out;
  if (argc < 1) {
    napi_get_boolean(env, false, &out);
    return out;
  }

  NSView *rootView = root_view_from_handle(env, argv[0]);
  __block bool removed = false;
  run_on_main(^{
    removed = hide_sidebar_glass_on_main(rootView);
  });

  napi_get_boolean(env, removed, &out);
  return out;
}

static napi_value napi_set_draft_glass(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  napi_get_cb_info(env, info, &argc, argv, NULL, NULL);

  napi_value out;
  if (argc < 2) {
    napi_get_boolean(env, false, &out);
    return out;
  }

  NSView *rootView = root_view_from_handle(env, argv[0]);
  NSRect stageRect = NSZeroRect;
  NSRect imageRect = NSZeroRect;
  NSString *imageKey = read_opt_string(env, argv[1], "imageKey");
  if (rootView == nil || imageKey == nil || !read_rect_prop(env, argv[1], "stage", &stageRect) ||
      !read_rect_prop(env, argv[1], "image", &imageRect)) {
    napi_get_boolean(env, false, &out);
    return out;
  }

  NSString *imageBase64 = read_opt_string(env, argv[1], "imageBase64");
  NSData *imageData = imageBase64 != nil
                          ? [[NSData alloc] initWithBase64EncodedString:imageBase64 options:0]
                          : nil;

  T3GlassCardRect *cards = NULL;
  size_t cardCount = 0;
  napi_value cardsVal;
  bool isArray = false;
  if (napi_get_named_property(env, argv[1], "cards", &cardsVal) == napi_ok &&
      napi_is_array(env, cardsVal, &isArray) == napi_ok && isArray) {
    uint32_t arrLen = 0;
    if (napi_get_array_length(env, cardsVal, &arrLen) == napi_ok && arrLen > 0) {
      cards = (T3GlassCardRect *)malloc(sizeof(T3GlassCardRect) * arrLen);
      if (cards != NULL) {
        for (uint32_t i = 0; i < arrLen; i++) {
          napi_value elem;
          if (napi_get_element(env, cardsVal, i, &elem) != napi_ok) continue;
          double x = 0, y = 0, w = 0, h = 0, r = 8;
          if (!read_double_prop(env, elem, "x", &x) || !read_double_prop(env, elem, "y", &y) ||
              !read_double_prop(env, elem, "width", &w) ||
              !read_double_prop(env, elem, "height", &h) || w <= 0 || h <= 0) {
            continue;
          }
          read_double_prop(env, elem, "cornerRadius", &r);
          cards[cardCount].x = (CGFloat)x;
          cards[cardCount].y = (CGFloat)y;
          cards[cardCount].width = (CGFloat)w;
          cards[cardCount].height = (CGFloat)h;
          cards[cardCount].cornerRadius = (CGFloat)r;
          cardCount++;
        }
      }
    }
  }

  T3GlassCardAnimation animation = {false, 0, 0, 0, 1, 1};
  napi_value animationVal;
  napi_valuetype animationType = napi_undefined;
  if (napi_get_named_property(env, argv[1], "animation", &animationVal) == napi_ok &&
      napi_typeof(env, animationVal, &animationType) == napi_ok && animationType == napi_object) {
    double duration = 0, x1 = 0, y1 = 0, x2 = 1, y2 = 1;
    if (read_double_prop(env, animationVal, "duration", &duration) && duration > 0 &&
        read_double_prop(env, animationVal, "x1", &x1) &&
        read_double_prop(env, animationVal, "y1", &y1) &&
        read_double_prop(env, animationVal, "x2", &x2) &&
        read_double_prop(env, animationVal, "y2", &y2)) {
      animation = (T3GlassCardAnimation){true, duration, (float)x1, (float)y1, (float)x2, (float)y2};
    }
  }

  const T3GlassCardRect *cardsPtr = cards;
  __block bool ok = false;
  run_on_main(^{
    ok = set_draft_glass_on_main(rootView, stageRect, imageKey, imageData, imageRect, cardsPtr,
                                 cardCount, animation);
  });
  free(cards);

  napi_get_boolean(env, ok, &out);
  return out;
}

static napi_value napi_hide_draft_glass(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  napi_get_cb_info(env, info, &argc, argv, NULL, NULL);

  napi_value out;
  if (argc < 1) {
    napi_get_boolean(env, false, &out);
    return out;
  }

  NSView *rootView = root_view_from_handle(env, argv[0]);
  __block bool removed = false;
  run_on_main(^{
    removed = hide_draft_glass_on_main(rootView);
  });

  napi_get_boolean(env, removed, &out);
  return out;
}

static napi_value napi_show_panel_glass(napi_env env, napi_callback_info info) {
  size_t argc = 2;
  napi_value argv[2];
  napi_get_cb_info(env, info, &argc, argv, NULL, NULL);

  napi_value out;
  NSView *rootView = argc < 2 ? nil : root_view_from_handle(env, argv[0]);
  double x = 0, y = 0, w = 0, h = 0;
  if (rootView == nil || !read_double_prop(env, argv[1], "x", &x) ||
      !read_double_prop(env, argv[1], "y", &y) || !read_double_prop(env, argv[1], "width", &w) ||
      !read_double_prop(env, argv[1], "height", &h)) {
    napi_get_boolean(env, false, &out);
    return out;
  }
  uint32_t backingRgb = 0;
  bool hasBacking = read_opt_uint32(env, argv[1], "backing", &backingRgb);

  __block bool ok = false;
  run_on_main(^{
    ok = show_panel_glass_on_main(rootView, NSMakeRect((CGFloat)x, (CGFloat)y, (CGFloat)w, (CGFloat)h),
                                  hasBacking, backingRgb);
  });
  napi_get_boolean(env, ok, &out);
  return out;
}

static napi_value napi_hide_panel_glass(napi_env env, napi_callback_info info) {
  size_t argc = 1;
  napi_value argv[1];
  napi_get_cb_info(env, info, &argc, argv, NULL, NULL);

  napi_value out;
  NSView *rootView = argc < 1 ? nil : root_view_from_handle(env, argv[0]);
  __block bool removed = false;
  run_on_main(^{
    removed = hide_panel_glass_on_main(rootView);
  });
  napi_get_boolean(env, removed, &out);
  return out;
}

static napi_value init_module(napi_env env, napi_value exports) {
  napi_property_descriptor props[] = {
      {"isSupported", NULL, napi_is_supported, NULL, NULL, NULL, napi_default, NULL},
      {"show", NULL, napi_show, NULL, NULL, NULL, napi_default, NULL},
      {"hide", NULL, napi_hide, NULL, NULL, NULL, napi_default, NULL},
      {"setDraftGlass", NULL, napi_set_draft_glass, NULL, NULL, NULL, napi_default, NULL},
      {"hideDraftGlass", NULL, napi_hide_draft_glass, NULL, NULL, NULL, napi_default, NULL},
      {"showPanelGlass", NULL, napi_show_panel_glass, NULL, NULL, NULL, napi_default, NULL},
      {"hidePanelGlass", NULL, napi_hide_panel_glass, NULL, NULL, NULL, napi_default, NULL},
  };
  napi_define_properties(env, exports, sizeof(props) / sizeof(props[0]), props);
  return exports;
}

NAPI_MODULE_INIT() {
  return init_module(env, exports);
}

import type { Metadata, Viewport } from "next";
import { Instrument_Serif } from "next/font/google";
import Script from "next/script";
import { cookies } from "next/headers";
import "./globals.css";
import { ThemeProvider } from "@/components/theme-provider";
import { OverlayBoot } from "@/components/overlay-boot";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/toast";
import { bootstrapBootScript } from "@/lib/bootstrap-boot";
import { CHUNK_MAP_BOOT } from "@/lib/chunk-map-boot";
import { GLASS_FLAG_BOOT } from "@/lib/glass-flag-boot";
import { PREBOOT_BOOT, PREBOOT_CSS } from "@/lib/preboot-boot";
import { DirController, I18nProvider } from "@/lib/i18n/context";
import {
  GLASSBELL_RELEASED,
  LIVE_ORIGIN,
  PRODUCT_NAME,
  PRODUCT_TITLE,
} from "@/lib/brand";

// Display serif for hero/heading moments only (the welcome greeting) —
// Decision 16 (a display face for a first-run surface, confined to that
// surface). `display: "optional"` keeps it
// entirely off the critical path: the face renders only if it arrives within
// the brief block window (or from cache) and NEVER swaps in late, so there is
// no FOIT and no mid-session layout shift.
// next/font self-hosts the file (no Google request at runtime) and generates a
// metric-adjusted fallback. Exposed as `--font-heading-serif`; globals.css
// composes it into `--font-heading`. Body text stays on the system stack.
const instrumentSerif = Instrument_Serif({
  weight: "400",
  subsets: ["latin"],
  display: "optional",
  variable: "--font-heading-serif",
});

export const metadata: Metadata = {
  title: PRODUCT_TITLE,
  description:
    "A transparent, multi-model, privacy-first AI chat. See which model answered and what it cost.",
  manifest: "/manifest.webmanifest",
  applicationName: PRODUCT_NAME,
  // Share images need an absolute URL. Set only with the new brand so the
  // current production metadata stays unchanged.
  ...(GLASSBELL_RELEASED ? { metadataBase: new URL(LIVE_ORIGIN) } : {}),
  appleWebApp: {
    capable: true,
    title: PRODUCT_NAME,
    // Edge-to-edge: content draws under the status bar. Safe because the app
    // header already pads `env(safe-area-inset-top)` (chat-thread.tsx chrome
    // strip) and a fixed status-bar blur strip is rendered below.
    // `default` (not the deprecated `black-translucent`) so the status-bar
    // glyphs follow the paired light/dark `theme-color` metas below — under
    // iOS 26 `black-translucent` can force white glyphs even in light mode.
    statusBarStyle: "default",
    startupImage: [
      {
        url: "/splash-1170x2532-light.png",
        media:
          "(prefers-color-scheme: light) and (device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3)",
      },
      {
        url: "/splash-1170x2532-dark.png",
        media:
          "(prefers-color-scheme: dark) and (device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3)",
      },
    ],
  },
};

// Route-segment viewport export (Next.js 16). `viewportFit: "cover"` lets
// content draw under notches/home indicators so `env(safe-area-inset-*)`
// resolves to real values; `interactiveWidget: "resizes-content"` makes the
// Android soft keyboard shrink the layout viewport (content resizes).
// `themeColor` tints the OS/browser chrome (Android status bar, iOS Safari
// web-tinting of the toolbar + status-bar area, iOS standalone tint) to the
// `--background` token. The light value is emitted UNCONDITIONALLY
// (no `media`) as the baseline, with dark layered on as a `media` override —
// rather than two `media`-scoped entries. iOS Safari skips web-tinting when
// every theme-color is media-scoped (it wants a plain, unconditional one to
// honor); the baseline makes the tint reliably engage. Resolution still lands
// correctly: light/no-preference falls through to the baseline, and dark wins
// via its media query (a no-media meta always matches, so the later dark meta
// overrides it only under prefers-color-scheme: dark). Both values match
// `--background` exactly — light oklch(0.985 0.003 250) → #f9fafc, dark
// oklch(0.15 0.014 262) → #080b11 (the deeper navy canvas).
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
  themeColor: [
    { color: "#f9fafc" },
    { media: "(prefers-color-scheme: dark)", color: "#080b11" },
  ],
};

// afterInteractive injects this script after hydration, which can land after
// window load. Register immediately in that case; otherwise wait for load so
// registration stays off the first-paint path.
const SW_REGISTER_SNIPPET = `if ('serviceWorker' in navigator) {
  var registerSw = function () {
    navigator.serviceWorker.register('/sw.js').catch(function () {});
  };
  if (document.readyState === 'complete') {
    registerSw();
  } else {
    window.addEventListener('load', registerSw);
  }
}`;

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Document direction is sourced from the `rtl` cookie so the server renders
  // the correct `dir` on first paint; the `?rtl=1`/`?rtl=0` query hook
  // (DirController) writes that cookie and flips direction live for testing.
  const rtlCookie = (await cookies()).get("rtl")?.value;
  const dir: "ltr" | "rtl" = rtlCookie === "1" ? "rtl" : "ltr";
  return (
    <html
      lang="en"
      dir={dir}
      suppressHydrationWarning
      className={`h-full antialiased ${instrumentSerif.variable}`}
    >
      <head>
        <script
          id="olune-glass-flag"
          dangerouslySetInnerHTML={{ __html: GLASS_FLAG_BOOT }}
        />
        <script
          id="olune-chunk-maps"
          dangerouslySetInnerHTML={{ __html: CHUNK_MAP_BOOT }}
        />
        <script
          id="olune-bootstrap-boot"
          dangerouslySetInnerHTML={{
            __html: bootstrapBootScript(
              process.env.NEXT_PUBLIC_API_BASE_URL ?? "",
            ),
          }}
        />
        <script
          id="olune-preboot"
          dangerouslySetInnerHTML={{ __html: PREBOOT_BOOT }}
        />
        <style
          id="olune-preboot-css"
          dangerouslySetInnerHTML={{ __html: PREBOOT_CSS }}
        />
      </head>
      <body className="min-h-full flex flex-col">
        {/* Status-bar safety strip (iOS `black-translucent`). Content draws
            edge-to-edge under the status bar; this fixed, blurred strip keeps
            the clock/battery legible over scrolling content. The mask fades
            the strip's bottom edge so there's no hard seam against the chrome.
            Zero height when `env(safe-area-inset-top)` is 0 (non-notch / web). */}
        <div
          aria-hidden
          // `chrome-frost` carries exactly this filter — the glass blur and
          // saturation, deliberately without the `brightness(--glass-brightness)`
          // lift the `glass-*` utilities apply. That lift (1.03) is
          // sub-perceptual over colored content but pushes the near-white app
          // surface (#f9fafc) PAST the top of the gamut, every channel clipping
          // to 255, so over the page this strip rendered a pure-white band that
          // read brighter than the body. Taking the filter from the class, not
          // from an inline style, is what lets the reduced-transparency and
          // `@supports` blocks in `globals.css` drop the blur here.
          className="chrome-frost pointer-events-none fixed inset-x-0 top-0 z-[100]"
          style={{
            height: "env(safe-area-inset-top)",
            maskImage: "linear-gradient(to bottom, black, transparent)",
            WebkitMaskImage: "linear-gradient(to bottom, black, transparent)",
          }}
        />
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <I18nProvider dir={dir}>
            <TooltipProvider delay={200}>
              <OverlayBoot />
              {children}
              <Toaster />
            </TooltipProvider>
          </I18nProvider>
        </ThemeProvider>
        <DirController />
        {process.env.NODE_ENV === "production" ? (
          <Script id="sw-register" strategy="afterInteractive">
            {SW_REGISTER_SNIPPET}
          </Script>
        ) : null}
      </body>
    </html>
  );
}

import { ClerkProvider } from "@clerk/nextjs";
import { ui } from "@clerk/ui";
import Script from "next/script";
import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./design-system.css";

import { getBrandingSettings } from "@/lib/brandingData";
import { getPublicMediaUrl, getFaviconMimeType } from "@/lib/r2";
import { PostHogProvider } from "@/components/PostHogProvider";
import { SAFE_DOM_GUARD_SCRIPT } from "@/lib/safe-dom-guard";
import { PrimaryAppShell } from "@/components/PrimaryAppShell";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export async function generateMetadata(): Promise<Metadata> {
  const branding = await getBrandingSettings();
  const rawFavicon = branding.favicon_url;
  const customFavicon = rawFavicon && rawFavicon !== "/icon.svg" ? getPublicMediaUrl(rawFavicon) : null;

  return {
    title: "The Startup Map | India's startup ecosystem",
    description: "Discover the people, companies, and investors building India's future.",
    icons: customFavicon
      ? {
          icon: [{ url: customFavicon, type: getFaviconMimeType(customFavicon) }],
          shortcut: [{ url: customFavicon, type: getFaviconMimeType(customFavicon) }],
          apple: [{ url: customFavicon }],
        }
      : {
          icon: [
            { url: "/icon.svg", type: "image/svg+xml" },
            { url: "/icon.png", type: "image/png", sizes: "256x256" },
            { url: "/favicon-32x32.png", type: "image/png", sizes: "32x32" },
            { url: "/favicon.ico", sizes: "any" },
          ],
          shortcut: [{ url: "/icon.svg", type: "image/svg+xml" }],
          apple: [{ url: "/icon.png", sizes: "256x256" }],
        },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const branding = await getBrandingSettings();
  const logoUrl = branding.logo_url || "/logo.svg";
  return (
    <html lang="en">
      <body>
        <Script
          id="safe-dom-guard"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{ __html: SAFE_DOM_GUARD_SCRIPT }}
        />
        <ClerkProvider
          ui={ui}
          appearance={{
            variables: {
              colorPrimary: "#084eee",
              colorBackground: "#ffffff",
              colorForeground: "#000000",
              colorMutedForeground: "#757575",
              colorInput: "#E3E3E3",
              colorInputForeground: "#000000",
              borderRadius: "10px",
              fontFamily: "Inter, Waldenburg, Inter, sans-serif",
            },
            elements: {
              formButtonPrimary:
                "bg-[#084eee] hover:bg-[#063fc6] text-white font-semibold rounded-[10px] h-10 text-[13px] normal-case shadow-none transition-colors",
              formFieldInput:
                "rounded-[10px] border border-[#E3E3E3] bg-[#E3E3E3] focus:bg-white focus:border-[#084eee] focus:ring-2 focus:ring-black text-[13px] px-4 h-10 text-black font-medium transition-colors placeholder:text-[#808080]",
              footerActionLink: "text-[#084eee] font-semibold hover:underline",
            },
          }}
        >
          <PostHogProvider>
            <TooltipProvider>
              <PrimaryAppShell logoUrl={logoUrl}>{children}</PrimaryAppShell>
              <Toaster position="bottom-right" />
            </TooltipProvider>
          </PostHogProvider>
        </ClerkProvider>
      </body>
    </html>
  );
}

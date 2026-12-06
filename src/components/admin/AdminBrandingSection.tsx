"use client";

import React, { useState, useEffect } from "react";
import { Check, Sparkles, Upload } from "lucide-react";
import { toast } from "sonner";
import { getPublicMediaUrl } from "@/lib/r2";
import { uploadFileToR2 } from "@/lib/uploadClient";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";

export function AdminBrandingSection() {
  const [logoUrl, setLogoUrl] = useState("");
  const [faviconUrl, setFaviconUrl] = useState("");
  const [isBrandingLoading, setIsBrandingLoading] = useState(false);
  const [isBrandingSaving, setIsBrandingSaving] = useState(false);
  const [brandingSaveMsg, setBrandingSaveMsg] = useState("");
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [isUploadingFavicon, setIsUploadingFavicon] = useState(false);

  useEffect(() => {
    let isCancelled = false;
    const fetchBranding = async () => {
      setIsBrandingLoading(true);
      try {
        const res = await fetch("/api/admin/branding");
        if (res.ok) {
          const data = await res.json();
          if (!isCancelled) {
            setLogoUrl(data.logo_url || "");
            setFaviconUrl(data.favicon_url || "");
          }
        }
      } catch (err) {
        console.error("Failed to load branding settings:", err);
      } finally {
        if (!isCancelled) setIsBrandingLoading(false);
      }
    };
    void fetchBranding();
    return () => {
      isCancelled = true;
    };
  }, []);

  const handleFileUploadForBranding = async (
    file: File,
    type: "logo" | "favicon"
  ) => {
    if (type === "logo") setIsUploadingLogo(true);
    else setIsUploadingFavicon(true);

    try {
      const result = await uploadFileToR2(file, "logos");
      if (result.url) {
        if (type === "logo") {
          setLogoUrl(result.url);
        } else {
          setFaviconUrl(result.url);
        }
        toast.success(`${type === "logo" ? "Logo" : "Favicon"} uploaded`);
      }
    } catch (err: unknown) {
      toast.error(
        `Upload failed: ${
          err instanceof Error ? err.message : "Could not upload image to R2"
        }`
      );
    } finally {
      if (type === "logo") setIsUploadingLogo(false);
      else setIsUploadingFavicon(false);
    }
  };

  const handleSaveBranding = async () => {
    setIsBrandingSaving(true);
    setBrandingSaveMsg("");
    try {
      const res = await fetch("/api/admin/branding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          logo_url: logoUrl || "",
          favicon_url: faviconUrl || "",
        }),
      });

      if (!res.ok) throw new Error("Failed to save branding settings");
      const result = await res.json();
      const savedBranding = result?.branding;

      const updatePayload = {
        type: "BRANDING_UPDATED",
        logo_url: savedBranding?.logo_url || "/logo.svg",
        favicon_url: savedBranding?.favicon_url || "/icon.svg",
      };

      setLogoUrl(savedBranding?.logo_url || "");
      setFaviconUrl(savedBranding?.favicon_url || "");

      if (typeof window !== "undefined") {
        try {
          const bc = new BroadcastChannel("startupmap_branding_channel");
          bc.postMessage(updatePayload);
          bc.close();
        } catch {}
        try {
          window.dispatchEvent(
            new CustomEvent("startupmap_branding_updated", {
              detail: updatePayload,
            })
          );
        } catch {}
      }

      setBrandingSaveMsg(
        "Branding updated successfully! Live assets synced across the ecosystem."
      );
      toast.success("Branding saved");
      window.setTimeout(() => setBrandingSaveMsg(""), 5000);
    } catch (err: unknown) {
      toast.error(
        "Error saving branding: " +
          (err instanceof Error ? err.message : "Unknown error")
      );
    } finally {
      setIsBrandingSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            App Branding & Assets
          </h1>
          <p className="text-muted-foreground text-sm">
            Upload custom Logo and Favicon images. Changes sync in real-time
            across all active users and browser tabs.
          </p>
        </div>

        <Button
          type="button"
          disabled={isBrandingSaving || isUploadingLogo || isUploadingFavicon}
          onClick={() => void handleSaveBranding()}
        >
          {isBrandingSaving ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <Check data-icon="inline-start" />
          )}
          {isBrandingSaving ? "Saving..." : "Save Branding"}
        </Button>
      </div>

      {brandingSaveMsg ? (
        <Alert>
          <AlertDescription>{brandingSaveMsg}</AlertDescription>
        </Alert>
      ) : null}

      {isBrandingLoading ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <Skeleton className="h-64 w-full rounded-xl" />
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Sparkles className="text-primary size-4" />
                Application Logo
              </CardTitle>
              <CardDescription>
                Displayed in top header bar. Recommended height around 32-40px
                (SVG, WebP, PNG, JPEG).
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div className="border-border bg-muted/40 flex min-h-24 items-center justify-center rounded-xl border border-dashed p-5">
                <img
                  src={getPublicMediaUrl(logoUrl) || "/logo.svg"}
                  alt="App Logo Preview"
                  className="max-h-9 w-auto max-w-40 object-contain"
                />
              </div>

              <div className="flex items-center gap-2.5">
                <Button asChild className="flex-1" disabled={isUploadingLogo}>
                  <label className="cursor-pointer">
                    {isUploadingLogo ? (
                      <Spinner data-icon="inline-start" />
                    ) : (
                      <Upload data-icon="inline-start" />
                    )}
                    {isUploadingLogo
                      ? "Uploading Logo..."
                      : "Upload Custom Logo"}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      className="hidden"
                      disabled={isUploadingLogo}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleFileUploadForBranding(file, "logo");
                      }}
                    />
                  </label>
                </Button>

                {logoUrl ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setLogoUrl("")}
                  >
                    Reset Default
                  </Button>
                ) : null}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <Sparkles className="text-primary size-4" />
                Application Favicon
              </CardTitle>
              <CardDescription>
                Browser tab icon. Recommended 32x32 or square format (ICO, PNG,
                SVG, WebP).
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div className="border-border bg-muted/40 flex min-h-24 items-center justify-center rounded-xl border border-dashed p-5">
                <img
                  src={getPublicMediaUrl(faviconUrl) || "/icon.svg"}
                  alt="Favicon Preview"
                  className="size-8 object-contain"
                />
              </div>

              <div className="flex items-center gap-2.5">
                <Button
                  asChild
                  className="flex-1"
                  disabled={isUploadingFavicon}
                >
                  <label className="cursor-pointer">
                    {isUploadingFavicon ? (
                      <Spinner data-icon="inline-start" />
                    ) : (
                      <Upload data-icon="inline-start" />
                    )}
                    {isUploadingFavicon
                      ? "Uploading..."
                      : "Upload Custom Favicon"}
                    <input
                      type="file"
                      accept="image/png,image/x-icon,image/vnd.microsoft.icon,image/svg+xml,image/webp"
                      className="hidden"
                      disabled={isUploadingFavicon}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          void handleFileUploadForBranding(file, "favicon");
                        }
                      }}
                    />
                  </label>
                </Button>

                {faviconUrl ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setFaviconUrl("")}
                  >
                    Reset Default
                  </Button>
                ) : null}
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}

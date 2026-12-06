"use client";

import { useEffect, useRef } from "react";

export function PostHogProvider({ children }: { children: React.ReactNode }) {
  const trackedThresholds = useRef<Set<number>>(new Set());

  useEffect(() => {
    const posthogKey = process.env.NEXT_PUBLIC_POSTHOG_KEY;
    if (!posthogKey) return;

    let cancelled = false;
    let removeScrollListener: (() => void) | undefined;
    let scrollFrame = 0;
    const timer = window.setTimeout(() => {
      void import("posthog-js").then(({ default: posthog }) => {
        if (cancelled) return;
        const posthogHost = process.env.NEXT_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com";
        if (!(window as any).posthog?.__loaded) {
          posthog.init(posthogKey, {
            api_host: posthogHost,
            person_profiles: "identified_only",
            capture_pageview: true,
            capture_pageleave: true,
            capture_performance: true,
            enable_heatmaps: true,
          });
        } else {
          posthog.capture("$pageview");
        }

        const handleScroll = () => {
          if (scrollFrame) return;
          scrollFrame = window.requestAnimationFrame(() => {
            scrollFrame = 0;
            const scrollTop = window.scrollY || document.documentElement.scrollTop;
            const scrollHeight = document.documentElement.scrollHeight - window.innerHeight;
            if (scrollHeight <= 0) return;
            const scrollPercent = Math.round((scrollTop / scrollHeight) * 100);
            for (const threshold of [25, 50, 75, 90]) {
              if (scrollPercent >= threshold && !trackedThresholds.current.has(threshold)) {
                trackedThresholds.current.add(threshold);
                posthog.capture("$scroll_depth", {
                  $scroll_depth_percent: threshold,
                  percentage: threshold,
                });
              }
            }
          });
        };

        window.addEventListener("scroll", handleScroll, { passive: true });
        removeScrollListener = () => window.removeEventListener("scroll", handleScroll);
      }).catch((error) => {
        console.warn("Analytics could not be loaded:", error);
      });
    }, 1500);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (scrollFrame) window.cancelAnimationFrame(scrollFrame);
      removeScrollListener?.();
    };
  }, []);

  return <>{children}</>;
}

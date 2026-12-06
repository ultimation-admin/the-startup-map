"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { SignIn, ClerkLoaded, ClerkLoading } from "@clerk/nextjs";
import { SignInIllustration, SignInHeaderIllustration } from "@/components/AuthIllustrations";

export default function SignInPage() {
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  if (!isMounted) {
    return (
      <div className="flex justify-center items-center min-h-screen bg-[#FFFFFF] p-4">
        <div className="w-[360px] h-[400px] bg-white rounded-[24px] animate-pulse" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FFFFFF] text-black flex flex-col justify-between relative overflow-hidden">
      {/* Top Bar with Brand & Back Link */}
      <header className="relative z-20 flex items-center justify-between px-6 py-5 max-w-7xl mx-auto w-full">
        <Link href="/" className="inline-flex items-center gap-2.5 group" title="The Startup Map">
          <img src="/logo.svg" alt="The Startup Map" className="h-8 w-auto" />
        </Link>

        <Link
          href="/"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-black bg-white hover:bg-[#E3E3E3] border border-[#E3E3E3] rounded-[8px] transition-colors"
        >
          ← Back to map
        </Link>
      </header>

      {/* Main Content: Split layout on desktop, clean centered card on mobile */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-4 py-6 sm:px-6">
        <div className="w-full max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          
          {/* Left Column (Desktop Illustration & Value Prop) */}
          <div className="hidden lg:flex lg:col-span-7 flex-col justify-center pr-4">
            <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-[6px] bg-[#E3E3E3] border border-[#E3E3E3] text-xs font-medium text-[#737373] mb-4 w-fit">
              <span className="w-1.5 h-1.5 rounded-full bg-[#084eee]" />
              Ecosystem Connectivity
            </div>

            <h1 className="text-3xl xl:text-4xl font-bold tracking-tight text-black leading-tight mb-3">
              Welcome back to <br />
              <span className="text-[#084eee]">India’s startup network</span>
            </h1>

            <p className="text-sm text-[#757575] max-w-md leading-relaxed mb-6">
              Track real-time ecosystem updates, discover new ventures in your city, and engage with builders across tech hubs.
            </p>

            {/* Custom SVG Vector Illustration */}
            <div className="relative max-w-lg">
              <SignInIllustration />
            </div>

            {/* Feature Highlights */}
            <div className="grid grid-cols-3 gap-3 mt-4 max-w-lg">
              <div className="bg-[#E3E3E3] border border-[#E3E3E3] rounded-[10px] p-3 text-center">
                <span className="block text-base font-bold text-black">12+</span>
                <span className="text-[11px] text-[#757575]">Startup cities</span>
              </div>
              <div className="bg-[#E3E3E3] border border-[#E3E3E3] rounded-[10px] p-3 text-center">
                <span className="block text-base font-bold text-black">3,000+</span>
                <span className="text-[11px] text-[#757575]">Mapped startups</span>
              </div>
              <div className="bg-[#E3E3E3] border border-[#E3E3E3] rounded-[10px] p-3 text-center">
                <span className="block text-base font-bold text-black">Daily</span>
                <span className="text-[11px] text-[#757575]">Founder stream</span>
              </div>
            </div>
          </div>

          {/* Right Column: Card container strictly per DESIGN.md */}
          <div className="w-full lg:col-span-5 flex justify-center">
            <div className="auth-modal-card w-full max-w-[380px] shadow-2xl">
              {/* Chrome Navigation: Segmented Switcher */}
              <div className="flex items-center justify-between mb-3">
                <div className="inline-flex items-center p-0.5 bg-[#E3E3E3] rounded-[8px] text-xs font-semibold">
                  <span className="py-1 px-3 rounded-[6px] bg-white text-black shadow-xs font-semibold">
                    Sign in
                  </span>
                  <Link
                    href="/sign-up"
                    className="py-1 px-3.5 rounded-[6px] text-[#737373] hover:text-black font-medium transition-colors"
                  >
                    Create Account
                  </Link>
                </div>
              </div>

              {/* Mobile / Tablet Compact Illustration */}
              <div className="lg:hidden flex justify-center mb-1">
                <SignInHeaderIllustration />
              </div>

              {/* Editorial Greeting */}
              <div className="mb-3 text-center">
                <h2 className="text-[18px] font-bold tracking-tight text-black">Welcome back</h2>
                <p className="text-xs text-[#757575] mt-0.5">Enter your email to continue</p>
              </div>

              <div className="auth-modal-content min-h-[300px] flex flex-col justify-center">
                <ClerkLoading>
                  <div className="flex flex-col items-center justify-center py-12 gap-3" aria-live="polite">
                    <div className="w-6 h-6 border-2 border-neutral-300 border-t-[#084eee] rounded-full animate-spin" />
                    <span className="text-xs text-[#757575] font-medium">Securing session...</span>
                  </div>
                </ClerkLoading>
                <ClerkLoaded>
                  <SignIn path="/sign-in" routing="path" signUpUrl="/sign-up" forceRedirectUrl="/" fallbackRedirectUrl="/" />
                </ClerkLoaded>
              </div>
            </div>
          </div>

        </div>
      </main>

      {/* Footer */}
      <footer className="relative z-10 py-4 text-center text-xs text-[#757575]">
        © {new Date().getFullYear()} The Startup Map Made for people building what’s next.
      </footer>
    </div>
  );
}

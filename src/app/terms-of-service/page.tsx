"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { DEFAULT_TERMS_OF_SERVICE } from "@/lib/legalContent";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";

export default function TermsOfServicePage() {
  const router = useRouter();
  const [content, setContent] = useState<string>(DEFAULT_TERMS_OF_SERVICE);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/legal?doc=terms_of_service")
      .then((res) => res.json())
      .then((data) => {
        if (data.content) {
          setContent(data.content);
        }
      })
      .catch((err) => console.error("Error loading terms of service:", err))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="bg-muted/30 min-h-screen antialiased">
      <header className="bg-background/90 border-border sticky top-0 z-40 flex items-center justify-between border-b px-6 py-4 backdrop-blur">
        <div className="flex items-center gap-3">
          <Link href="/" title="The Startup Map">
            <img src="/logo.svg" alt="The Startup Map" className="h-7 w-auto" />
          </Link>
          <Badge variant="secondary">BETA</Badge>
        </div>
        <Badge variant="outline">LEGAL</Badge>
      </header>

      <main className="mx-auto flex max-w-4xl flex-col gap-6 px-6 py-8">
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              if (typeof window !== "undefined" && window.history.length > 1) {
                router.back();
              } else {
                router.push("/");
              }
            }}
          >
            <ArrowLeft data-icon="inline-start" />
            Back
          </Button>
        </div>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-4 border-b">
            <div>
              <CardTitle className="text-2xl sm:text-3xl">
                Terms of Service
              </CardTitle>
              <CardDescription className="mt-1">
                The Startup Map Platform
              </CardDescription>
            </div>
            <Badge variant="outline">LEGAL</Badge>
          </CardHeader>

          <CardContent className="pt-6">
            {loading ? (
              <div className="flex flex-col gap-3 py-4">
                <Skeleton className="h-4 w-3/4" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-5/6" />
                <Skeleton className="h-4 w-2/3" />
              </div>
            ) : (
              <article className="text-foreground/90 font-sans text-sm leading-relaxed whitespace-pre-wrap">
                {content}
              </article>
            )}
          </CardContent>

          <Separator />

          <CardFooter className="text-muted-foreground flex flex-wrap items-center justify-between gap-4 pt-6 text-xs">
            <p>© {new Date().getFullYear()} The Startup Map. All rights reserved.</p>
            <Button variant="link" size="sm" asChild>
              <Link href="/privacy-policy">
                Privacy Policy
                <ArrowRight data-icon="inline-end" />
              </Link>
            </Button>
          </CardFooter>
        </Card>
      </main>
    </div>
  );
}

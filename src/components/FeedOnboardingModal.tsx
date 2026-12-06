"use client";

import React, { useState, useEffect } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";

interface FeedOnboardingModalProps {
  isOpen: boolean;
  userId?: string;
  onComplete: (selectedInterests: string[], joinedCommunities: string[]) => void;
  onDismiss: () => void;
}

export const INTEREST_TOPICS = [
  { id: "genai", label: "AI & GenAI", desc: "LLMs, Agents & Neural Nets" },
  { id: "saas", label: "SaaS & Enterprise", desc: "B2B Software & Cloud" },
  { id: "d2c", label: "D2C & E-Commerce", desc: "Consumer Brands & Retail" },
  { id: "ev_mobility", label: "EV & Mobility", desc: "Electric Vehicles & Tech" },
  { id: "co_founders", label: "Co-Founders & Hiring", desc: "Talent & Co-Founder Matching" },
  { id: "vc_deals", label: "VC Deals & Funding", desc: "Angel Rounds & Term Sheets" },
  { id: "growth", label: "Growth & Marketing", desc: "User Acquisition & Distribution" },
  { id: "engineering", label: "Engineering & Tech", desc: "Architecture & Code" },
  { id: "healthtech", label: "HealthTech & Bio", desc: "Digital Health & Biotech" },
  { id: "gaming", label: "Gaming & Web3", desc: "Interactive & Emerging Tech" },
];

export const DEFAULT_COMMUNITIES = [
  { id: "startups", name: "/startups", desc: "General startup ecosystem discussions" },
  { id: "genai", name: "/genai", desc: "Building & scaling AI products" },
  { id: "saas", name: "/saas", desc: "SaaS metrics, pricing & GTM strategies" },
  { id: "founders", name: "/founders", desc: "Founder-only peer support & stories" },
  { id: "vc-deals", name: "/vc-deals", desc: "Pitch decks, term sheets & angel investing" },
  { id: "engineering", name: "/engineering", desc: "Full-stack code, infra & system design" },
  { id: "d2c", name: "/d2c", desc: "Supply chain, branding & D2C growth" },
  { id: "hiring", name: "/hiring", desc: "Early stage startup hiring & job posts" },
];

export function FeedOnboardingModal({
  isOpen,
  userId,
  onComplete,
  onDismiss,
}: FeedOnboardingModalProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [selectedInterests, setSelectedInterests] = useState<string[]>([]);
  const [joinedCommunities, setJoinedCommunities] = useState<string[]>([]);
  const [communitiesList, setCommunitiesList] = useState(DEFAULT_COMMUNITIES);

  useEffect(() => {
    fetch("/api/communities")
      .then((res) => (res.ok ? res.json() : []))
      .then((data) => {
        const list = Array.isArray(data) ? data : data.communities || [];
        if (list.length > 0) {
          const formatted = list.map((c: { id?: string; slug?: string; name: string; description?: string }) => ({
            id: c.id || c.slug || c.name.toLowerCase().replace(/[^a-z0-9]/g, ""),
            name: c.name.startsWith("/") ? c.name : `/${c.name}`,
            desc: c.description || `Follow discussions in ${c.name}`,
          }));
          setCommunitiesList(formatted);
        }
      })
      .catch(() => {});
  }, []);

  const toggleInterest = (id: string) => {
    setSelectedInterests((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleCommunity = (id: string) => {
    setJoinedCommunities((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleFinish = () => {
    if (typeof window !== "undefined" && userId) {
      localStorage.setItem(`startupmap_feed_onboarded_${userId}`, "true");
      localStorage.setItem(
        `startupmap_interests_${userId}`,
        JSON.stringify(selectedInterests)
      );
      localStorage.setItem(
        `startupmap_communities_${userId}`,
        JSON.stringify(joinedCommunities)
      );
    }
    onComplete(selectedInterests, joinedCommunities);
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onDismiss();
      }}
    >
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <div className="flex items-center gap-2 pr-6">
            <Badge variant="default">Step {step} of 2</Badge>
            <Badge variant="outline">Feed preferences</Badge>
          </div>
          <DialogTitle>
            {step === 1
              ? "What do you want to see on your feed?"
              : "Join communities to follow discussions"}
          </DialogTitle>
          <DialogDescription>
            {step === 1
              ? "Pick any topics you like to personalize your feed. You can change these later."
              : "Join any communities you want to follow. This step is optional."}
          </DialogDescription>
        </DialogHeader>

        <div className="flex items-center justify-between">
          <Badge variant="secondary">
            {step === 1
              ? selectedInterests.length
                ? `${selectedInterests.length} topics selected`
                : "No topics selected"
              : joinedCommunities.length
              ? `${joinedCommunities.length} communities joined`
              : "No communities joined"}
          </Badge>
        </div>

        <ScrollArea className="max-h-[48vh] pr-3">
          {step === 1 ? (
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {INTEREST_TOPICS.map((topic, index) => {
                const isSelected = selectedInterests.includes(topic.id);
                return (
                  <button
                    key={topic.id}
                    type="button"
                    onClick={() => toggleInterest(topic.id)}
                    className={cn(
                      "flex items-center gap-3 rounded-xl border p-3 text-left transition-colors",
                      isSelected
                        ? "border-primary bg-primary/5"
                        : "border-border bg-card hover:bg-muted/50"
                    )}
                  >
                    <span className="text-muted-foreground font-mono text-xs font-semibold">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate text-sm font-semibold">
                        {topic.label}
                      </span>
                      <span className="text-muted-foreground truncate text-xs">
                        {topic.desc}
                      </span>
                    </div>
                    {isSelected ? (
                      <Check className="text-primary size-4 shrink-0" />
                    ) : null}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col gap-2.5">
              {communitiesList.map((c) => {
                const isJoined = joinedCommunities.includes(c.id);
                return (
                  <Card key={c.id} className="py-3">
                    <CardContent className="flex items-center justify-between gap-3 px-4">
                      <div className="flex min-w-0 flex-col gap-0.5">
                        <span className="truncate text-sm font-semibold">
                          {c.name}
                        </span>
                        <span className="text-muted-foreground truncate text-xs">
                          {c.desc}
                        </span>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant={isJoined ? "default" : "outline"}
                        onClick={() => toggleCommunity(c.id)}
                      >
                        {isJoined ? "Joined" : "Join"}
                      </Button>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </ScrollArea>

        <DialogFooter className="flex-row items-center justify-between gap-2 sm:justify-between">
          {step === 1 ? (
            <>
              <Button type="button" variant="ghost" onClick={onDismiss}>
                Skip for now
              </Button>
              <Button type="button" onClick={() => setStep(2)}>
                Next
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => setStep(1)}
              >
                Back
              </Button>
              <div className="flex items-center gap-2">
                <Button type="button" variant="ghost" onClick={onDismiss}>
                  Cancel
                </Button>
                <Button type="button" onClick={handleFinish}>
                  Save & Continue
                </Button>
              </div>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

"use client";

import React, { useState, useEffect } from "react";
import { Check } from "lucide-react";
import { toast } from "sonner";
import {
  DEFAULT_PRIVACY_POLICY,
  DEFAULT_TERMS_OF_SERVICE,
} from "@/lib/legalContent";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FieldLabel } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";

export function AdminLegalSection() {
  const [selectedLegalDoc, setSelectedLegalDoc] = useState<
    "privacy_policy" | "terms_of_service"
  >("privacy_policy");
  const [privacyPolicyText, setPrivacyPolicyText] = useState(
    DEFAULT_PRIVACY_POLICY
  );
  const [termsOfServiceText, setTermsOfServiceText] = useState(
    DEFAULT_TERMS_OF_SERVICE
  );
  const [isLegalLoading, setIsLegalLoading] = useState(false);
  const [isLegalSaving, setIsLegalSaving] = useState(false);
  const [legalSaveMsg, setLegalSaveMsg] = useState("");

  useEffect(() => {
    let isCancelled = false;
    const fetchLegal = async () => {
      setIsLegalLoading(true);
      try {
        const res = await fetch("/api/admin/legal");
        if (res.ok) {
          const data = await res.json();
          if (!isCancelled) {
            if (data.privacy_policy) setPrivacyPolicyText(data.privacy_policy);
            if (data.terms_of_service) {
              setTermsOfServiceText(data.terms_of_service);
            }
          }
        }
      } catch (err) {
        console.error("Failed to load legal documents:", err);
      } finally {
        if (!isCancelled) setIsLegalLoading(false);
      }
    };
    void fetchLegal();
    return () => {
      isCancelled = true;
    };
  }, []);

  const handleSaveLegalDoc = async () => {
    setIsLegalSaving(true);
    setLegalSaveMsg("");
    try {
      const content =
        selectedLegalDoc === "privacy_policy"
          ? privacyPolicyText
          : termsOfServiceText;
      const res = await fetch("/api/admin/legal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ doc: selectedLegalDoc, content }),
      });
      if (!res.ok) throw new Error("Failed to save legal document.");
      const label =
        selectedLegalDoc === "privacy_policy"
          ? "Privacy Policy"
          : "Terms of Service";
      setLegalSaveMsg(`Successfully published live ${label}.`);
      toast.success(`${label} saved`);
      window.setTimeout(() => setLegalSaveMsg(""), 5000);
    } catch (err) {
      toast.error(
        "Error saving legal document: " +
          (err instanceof Error ? err.message : "Unknown error")
      );
    } finally {
      setIsLegalSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">
            Legal & Compliance Documents
          </h1>
          <p className="text-muted-foreground text-sm">
            Manage live terms of service and privacy policy documents displayed
            across the startup map platform.
          </p>
        </div>

        <Button
          type="button"
          disabled={isLegalSaving}
          onClick={() => void handleSaveLegalDoc()}
        >
          {isLegalSaving ? (
            <Spinner data-icon="inline-start" />
          ) : (
            <Check data-icon="inline-start" />
          )}
          {isLegalSaving ? "Saving..." : "Save Changes"}
        </Button>
      </div>

      {legalSaveMsg ? (
        <Alert>
          <AlertDescription>{legalSaveMsg}</AlertDescription>
        </Alert>
      ) : null}

      <Tabs
        value={selectedLegalDoc}
        onValueChange={(value) =>
          setSelectedLegalDoc(value as "privacy_policy" | "terms_of_service")
        }
      >
        <TabsList>
          <TabsTrigger value="privacy_policy">Privacy Policy</TabsTrigger>
          <TabsTrigger value="terms_of_service">Terms of Service</TabsTrigger>
        </TabsList>
      </Tabs>

      {isLegalLoading ? (
        <Skeleton className="h-96 w-full rounded-xl" />
      ) : (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-semibold">
              <FieldLabel htmlFor="legal-editor">
                Edit{" "}
                {selectedLegalDoc === "privacy_policy"
                  ? "Privacy Policy"
                  : "Terms of Service"}
              </FieldLabel>
            </CardTitle>
            <span className="text-muted-foreground text-xs">
              Markdown / Plain text format supported
            </span>
          </CardHeader>
          <CardContent>
            <Textarea
              id="legal-editor"
              rows={20}
              className="font-mono text-xs leading-relaxed"
              value={
                selectedLegalDoc === "privacy_policy"
                  ? privacyPolicyText
                  : termsOfServiceText
              }
              onChange={(e) => {
                if (selectedLegalDoc === "privacy_policy") {
                  setPrivacyPolicyText(e.target.value);
                } else {
                  setTermsOfServiceText(e.target.value);
                }
              }}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}

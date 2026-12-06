"use client";

import React, { useEffect, useReducer, useRef, useState } from "react";
import { ArrowLeft, MapPin, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import type { Listing } from "@/lib/db";
import { operationReducer } from "@/lib/stateMachines/asyncResource";
import { uploadFileToR2 } from "@/lib/uploadClient";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { TermsAgreementCheckbox } from "./TermsAgreementCheckbox";

interface AddListingFormProps {
  onCancel: () => void;
  onSuccess: (newListing: Listing) => void;
  pickedCoords: [number, number] | null;
  setPickedCoords: (coords: [number, number] | null) => void;
}

const CITIES_LIST = [
  "Bengaluru",
  "Delhi NCR",
  "Mumbai",
  "Hyderabad",
  "Pune",
  "Chennai",
];

const STAGES_LIST = [
  "Seed",
  "Bootstrapped",
  "Series A",
  "Series B",
  "Series C",
  "Public",
];

const SECTORS_LIST = [
  "AI",
  "SaaS",
  "D2C",
  "E-commerce",
  "FinTech",
  "EdTech",
  "HealthTech",
  "EV/Mobility",
  "Gaming",
  "Logistics",
  "Entertainment",
  "Manufacturing",
  "Others",
];

const ROLES_LIST = [
  "Founder",
  "Co-Founder",
  "Engineer",
  "Product",
  "Design",
  "Growth",
  "Operator",
  "Angel Investor",
];

export function AddListingForm({
  onCancel,
  onSuccess,
  pickedCoords,
  setPickedCoords,
}: AddListingFormProps) {
  const [tab, setTab] = useState<"startup" | "person">("startup");

  const [name, setName] = useState("");
  const [city, setCity] = useState("Bengaluru");
  const [phone, setPhone] = useState("");
  const [website, setWebsite] = useState("");
  const [tweetUrl, setTweetUrl] = useState("");
  const [logoUrl, setLogoUrl] = useState("");
  const [fileName, setFileName] = useState("");

  const [submitOperation, dispatchSubmitOperation] = useReducer(
    operationReducer,
    { status: "idle" }
  );
  const loading = submitOperation.status === "pending";
  const [error, setError] = useState<string | null>(null);

  const [description, setDescription] = useState("");
  const [stage, setStage] = useState("Seed");
  const [sector, setSector] = useState("AI");
  const [role, setRole] = useState("Founder");

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [agreedToTerms, setAgreedToTerms] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewUrlRef = useRef<string | null>(null);

  useEffect(
    () => () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    },
    []
  );

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      e.currentTarget.value = "";
      setError("Choose an image file for your logo or profile picture.");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      e.currentTarget.value = "";
      setError("Image must be 5MB or smaller. Please choose a smaller file.");
      return;
    }

    setFileName(file.name);
    setSelectedFile(file);
    setError(null);

    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    const previewUrl = URL.createObjectURL(file);
    previewUrlRef.current = previewUrl;
    setLogoUrl(previewUrl);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError(null);

    if (!agreedToTerms) {
      return setError(
        "You must agree to the Terms of Service and Privacy Policy before submitting."
      );
    }

    if (!pickedCoords) {
      return setError("Please select a location pin on the map.");
    }

    if (tab === "startup") {
      if (!name.trim()) return setError("Company name is required.");
      if (!logoUrl) return setError("Upload a logo (5MB max) is required.");
      if (!website.trim()) return setError("Website URL is required.");
      if (!description.trim()) {
        return setError("Short description is required.");
      }
      if (!stage) return setError("Funding stage is required.");
      if (!sector) return setError("Sector is required.");
    } else {
      if (!name.trim()) return setError("Full name is required.");
      if (!logoUrl) {
        return setError("Upload a profile picture (5MB max) is required.");
      }
      if (!role) return setError("Role is required.");
      if (!website.trim()) {
        return setError("Portfolio / Website link is required.");
      }
      if (!description.trim()) {
        return setError("Short description is required.");
      }
    }

    dispatchSubmitOperation({ type: "start" });
    let finalR2LogoUrl = logoUrl.startsWith("blob:") ? "" : logoUrl;

    if (selectedFile) {
      try {
        const uploadResult = await uploadFileToR2(selectedFile, "logos");
        if (!uploadResult.url) {
          throw new Error("Image upload did not return a usable URL.");
        }
        finalR2LogoUrl = uploadResult.url;
      } catch (err) {
        const message =
          err instanceof Error
            ? err.message
            : "Image upload failed. Please try again.";
        setError(message);
        dispatchSubmitOperation({ type: "failure", message });
        return;
      }
    }

    try {
      const res = await fetch("/api/listings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          type: tab === "startup" ? "startup" : "person",
          city,
          sector: tab === "startup" ? sector : "People & Talent",
          website,
          description: description.trim(),
          stage: tab === "startup" ? stage : role,
          logo_url: finalR2LogoUrl,
          tweet_url: tweetUrl,
          phone_number: phone.trim(),
          longitude: pickedCoords[0],
          latitude: pickedCoords[1],
        }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Failed to publish listing.");
      }

      const data = await res.json();
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
      dispatchSubmitOperation({ type: "success" });
      toast.success("Listing published to the map");
      onSuccess(data.listing);
    } catch (err: unknown) {
      const message =
        err instanceof Error
          ? err.message
          : "Failed to publish listing. Please check inputs.";
      setError(message);
      dispatchSubmitOperation({ type: "failure", message });
    }
  };

  const slugPreview = (
    name.trim() || (tab === "startup" ? "StartupName" : "YourName")
  )
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

  return (
    <Card className="compact-create-profile-container m-3 gap-4 py-4">
      <CardHeader className="flex flex-row items-center justify-between gap-2 px-4 pb-0">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          <ArrowLeft data-icon="inline-start" />
          Back
        </Button>
        <Badge variant="secondary" className="font-mono text-xs">
          {tab === "startup" ? `s/${slugPreview}` : `p/${slugPreview}`}
        </Badge>
      </CardHeader>

      <CardContent className="flex flex-col gap-4 px-4">
        <CardTitle className="text-lg">Put yourself on the map</CardTitle>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={tab}
            onValueChange={(value) => {
              if (value === "startup" || value === "person") {
                setTab(value);
                setError(null);
              }
            }}
            aria-label="Listing type"
          >
            <ToggleGroupItem value="startup">Startup</ToggleGroupItem>
            <ToggleGroupItem value="person">People</ToggleGroupItem>
          </ToggleGroup>

          <div
            className={cn(
              "flex items-center gap-2 rounded-lg border px-3 py-1.5 text-xs",
              pickedCoords
                ? "border-primary/40 bg-primary/5"
                : "border-border bg-muted/40"
            )}
          >
            <MapPin className="text-primary size-3.5 shrink-0" />
            <span className="font-medium">
              {pickedCoords
                ? `${pickedCoords[1].toFixed(3)}, ${pickedCoords[0].toFixed(3)}`
                : "Click map to pin"}
            </span>
            {pickedCoords ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={() => setPickedCoords(null)}
                aria-label="Reset map pin"
              >
                <X />
              </Button>
            ) : null}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          {error ? (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          ) : null}

          <FieldGroup className="gap-3.5">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="listing-name">
                  {tab === "startup" ? "Company Name *" : "Full Name *"}
                </FieldLabel>
                <Input
                  id="listing-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={
                    tab === "startup" ? "e.g. Acme AI" : "e.g. Rahul Sharma"
                  }
                  required
                  disabled={loading}
                />
              </Field>

              <Field>
                <FieldLabel htmlFor="listing-phone">
                  Phone Number (optional)
                </FieldLabel>
                <Input
                  id="listing-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  disabled={loading}
                />
                <FieldDescription>Public on your profile.</FieldDescription>
              </Field>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <Field>
                <FieldLabel htmlFor="listing-city">City *</FieldLabel>
                <Select
                  value={city}
                  onValueChange={setCity}
                  disabled={loading}
                >
                  <SelectTrigger id="listing-city" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {CITIES_LIST.map((c) => (
                        <SelectItem key={c} value={c}>
                          {c}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </Field>

              {tab === "startup" ? (
                <Field>
                  <FieldLabel htmlFor="listing-stage">Stage *</FieldLabel>
                  <Select
                    value={stage}
                    onValueChange={setStage}
                    disabled={loading}
                  >
                    <SelectTrigger id="listing-stage" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {STAGES_LIST.map((s) => (
                          <SelectItem key={s} value={s}>
                            {s}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
              ) : (
                <Field>
                  <FieldLabel htmlFor="listing-role">Role *</FieldLabel>
                  <Select
                    value={role}
                    onValueChange={setRole}
                    disabled={loading}
                  >
                    <SelectTrigger id="listing-role" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {ROLES_LIST.map((r) => (
                          <SelectItem key={r} value={r}>
                            {r}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>
              )}
            </div>

            {tab === "startup" ? (
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                <Field>
                  <FieldLabel htmlFor="listing-sector">Sector *</FieldLabel>
                  <Select
                    value={sector}
                    onValueChange={setSector}
                    disabled={loading}
                  >
                    <SelectTrigger id="listing-sector" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {SECTORS_LIST.map((sec) => (
                          <SelectItem key={sec} value={sec}>
                            {sec}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </Field>

                <Field>
                  <FieldLabel htmlFor="listing-website">Website URL *</FieldLabel>
                  <Input
                    id="listing-website"
                    type="url"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                    placeholder="https://yourcompany.com"
                    required
                    disabled={loading}
                  />
                </Field>
              </div>
            ) : (
              <Field>
                <FieldLabel htmlFor="listing-website">
                  Portfolio / Website Link *
                </FieldLabel>
                <Input
                  id="listing-website"
                  type="url"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  placeholder="https://yourportfolio.com or LinkedIn"
                  required
                  disabled={loading}
                />
              </Field>
            )}

            <Field>
              <FieldLabel htmlFor="listing-tweet">
                X / Twitter Handle or Link{" "}
                <span className="text-muted-foreground font-normal">
                  (Optional)
                </span>
              </FieldLabel>
              <Input
                id="listing-tweet"
                type="url"
                value={tweetUrl}
                onChange={(e) => setTweetUrl(e.target.value)}
                placeholder="https://x.com/username"
                disabled={loading}
              />
            </Field>

            <Field>
              <FieldLabel htmlFor="listing-logo-upload">
                {tab === "startup"
                  ? "Upload Logo *"
                  : "Upload Profile Picture *"}
              </FieldLabel>
              <div className="flex flex-wrap items-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={loading}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload data-icon="inline-start" />
                  {logoUrl
                    ? tab === "startup"
                      ? "Change Logo"
                      : "Change Photo"
                    : "Choose File"}
                </Button>
                <input
                  id="listing-logo-upload"
                  type="file"
                  accept="image/*"
                  onChange={handleFileUpload}
                  ref={fileInputRef}
                  disabled={loading}
                  className="hidden"
                />
                {logoUrl ? (
                  <div className="flex items-center gap-2">
                    <Avatar className="size-8 rounded-md">
                      <AvatarImage src={logoUrl} alt="Upload preview" />
                      <AvatarFallback className="rounded-md">IMG</AvatarFallback>
                    </Avatar>
                    <Badge variant="secondary">Uploaded</Badge>
                  </div>
                ) : (
                  <span className="text-muted-foreground text-xs">
                    {fileName || "No file selected (5MB max)"}
                  </span>
                )}
              </div>
            </Field>

            <Field>
              <FieldLabel htmlFor="listing-desc">
                Short Description *
              </FieldLabel>
              <Textarea
                id="listing-desc"
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={
                  tab === "startup"
                    ? "Explain what you build in 1-2 concise sentences."
                    : "Introduce yourself and your work in 1-2 concise sentences."
                }
                required
                disabled={loading}
              />
            </Field>
          </FieldGroup>

          <TermsAgreementCheckbox
            checked={agreedToTerms}
            onChange={setAgreedToTerms}
          />

          <Button type="submit" disabled={loading || !agreedToTerms}>
            {loading ? <Spinner data-icon="inline-start" /> : null}
            {loading ? "Creating Profile..." : "Create Profile & Join Map"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

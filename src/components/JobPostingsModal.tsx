"use client";

import React, { useState, useEffect, useReducer, useRef } from "react";
import { Briefcase, ExternalLink, MapPin, Plus } from "lucide-react";
import { toast } from "sonner";
import { JobPosting, Listing } from "@/lib/db";
import {
  asyncResourceReducer,
  idleResource,
  operationReducer,
} from "@/lib/stateMachines/asyncResource";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";

interface JobPostingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  listing: Listing;
  currentUser: { id?: string; email?: string; initials?: string } | null;
}

export function JobPostingsModal({
  isOpen,
  onClose,
  listing,
  currentUser,
}: JobPostingsModalProps) {
  const [jobsResource, dispatchJobs] = useReducer(
    asyncResourceReducer<JobPosting[]>,
    undefined,
    idleResource<JobPosting[]>
  );
  const jobRequestId = useRef(0);
  const jobs = jobsResource.data ?? [];
  const loading = jobsResource.status === "idle" || jobsResource.status === "loading";
  const loadError = jobsResource.status === "error" ? jobsResource.error : null;

  const setJobs = (
    next: JobPosting[] | ((current: JobPosting[]) => JobPosting[])
  ) =>
    dispatchJobs({
      type: "update",
      update: (current) =>
        typeof next === "function" ? next(current ?? []) : next,
    });

  const [showAddForm, setShowAddForm] = useState(false);
  const [title, setTitle] = useState("");
  const [location, setLocation] = useState("");
  const [employmentType, setEmploymentType] = useState("Full-time");
  const [applicationUrl, setApplicationUrl] = useState("");
  const [submitOperation, dispatchSubmitOperation] = useReducer(operationReducer, {
    status: "idle",
  });
  const submitting = submitOperation.status === "pending";
  const [error, setError] = useState<string | null>(null);
  const [retryVersion, setRetryVersion] = useState(0);

  // Match the server-side ownership check; system-owned placeholder listings are not editable.
  const isOwner = Boolean(currentUser && listing.owner_id === currentUser.id);

  useEffect(() => {
    if (!isOpen) return;

    const controller = new AbortController();
    async function loadJobs() {
      const requestId = ++jobRequestId.current;
      dispatchJobs({ type: "start", requestId });
      try {
        const res = await fetch(`/api/jobs?listing_id=${listing.id}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error("Job postings could not be loaded.");
        const data = await res.json();
        if (!controller.signal.aborted) {
          dispatchJobs({
            type: "success",
            requestId,
            data: Array.isArray(data) ? data : data.jobs || [],
          });
        }
      } catch (err) {
        if (
          controller.signal.aborted ||
          (err instanceof DOMException && err.name === "AbortError")
        ) {
          return;
        }
        console.error("Failed to load jobs:", err);
        dispatchJobs({
          type: "failure",
          requestId,
          error:
            err instanceof Error
              ? err.message
              : "Job postings could not be loaded.",
        });
      }
    }

    loadJobs();
    return () => controller.abort();
  }, [isOpen, listing.id, retryVersion]);

  const handleAddJobSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    if (!title || !location || !applicationUrl) return;

    dispatchSubmitOperation({ type: "start" });
    setError(null);
    try {
      const res = await fetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          listing_id: listing.id,
          title,
          location,
          employment_type: employmentType,
          application_url: applicationUrl,
        }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "Failed to create job posting.");
      }

      const data = await res.json();
      setJobs((prev) => [data.job || data, ...prev]);
      setTitle("");
      setLocation("");
      setApplicationUrl("");
      setShowAddForm(false);
      dispatchSubmitOperation({ type: "success" });
      toast.success("Job posted");
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Failed to create job posting.";
      setError(message);
      dispatchSubmitOperation({ type: "failure", message });
    }
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent className="max-h-[85vh] sm:max-w-lg">
        <DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
            <Badge variant="outline">{listing.name} careers</Badge>
            {isOwner && !showAddForm ? (
              <Button
                type="button"
                size="sm"
                onClick={() => setShowAddForm(true)}
              >
                <Plus data-icon="inline-start" />
                Post a job
              </Button>
            ) : null}
          </div>
          <DialogTitle>Careers at {listing.name}</DialogTitle>
          <DialogDescription>
            Open roles at {listing.name}
            {listing.city ? ` in ${listing.city}` : ""}.
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="max-h-[60vh] pr-3">
          {showAddForm ? (
            <form onSubmit={handleAddJobSubmit} className="flex flex-col gap-4 py-1">
              {error ? (
                <Alert variant="destructive">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              ) : null}

              <FieldGroup className="gap-4">
                <Field>
                  <FieldLabel htmlFor="job-title">Job Title</FieldLabel>
                  <Input
                    id="job-title"
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Lead Frontend Engineer"
                    required
                    disabled={submitting}
                  />
                </Field>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor="job-location">Location</FieldLabel>
                    <Input
                      id="job-location"
                      type="text"
                      value={location}
                      onChange={(e) => setLocation(e.target.value)}
                      placeholder="e.g. Bengaluru (Hybrid), Remote"
                      required
                      disabled={submitting}
                    />
                  </Field>

                  <Field>
                    <FieldLabel htmlFor="job-type">Employment Type</FieldLabel>
                    <Select
                      value={employmentType}
                      onValueChange={setEmploymentType}
                      disabled={submitting}
                    >
                      <SelectTrigger id="job-type" className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          <SelectItem value="Full-time">Full-time</SelectItem>
                          <SelectItem value="Part-time">Part-time</SelectItem>
                          <SelectItem value="Contract">Contract</SelectItem>
                          <SelectItem value="Internship">Internship</SelectItem>
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                  </Field>
                </div>

                <Field>
                  <FieldLabel htmlFor="job-url">Application URL</FieldLabel>
                  <Input
                    id="job-url"
                    type="url"
                    value={applicationUrl}
                    onChange={(e) => setApplicationUrl(e.target.value)}
                    placeholder="https://company.com/careers/apply"
                    required
                    disabled={submitting}
                  />
                </Field>
              </FieldGroup>

              <div className="flex items-center justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setShowAddForm(false);
                    setError(null);
                  }}
                  disabled={submitting}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting}>
                  {submitting ? <Spinner data-icon="inline-start" /> : null}
                  {submitting ? "Posting..." : "Publish role"}
                </Button>
              </div>
            </form>
          ) : loading ? (
            <div className="flex flex-col gap-3 py-2" aria-label="Loading jobs">
              <Skeleton className="h-20 w-full rounded-xl" />
              <Skeleton className="h-20 w-full rounded-xl" />
            </div>
          ) : loadError ? (
            <Alert variant="destructive" className="my-2">
              <AlertDescription className="flex items-center justify-between gap-3">
                <span>{loadError}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setRetryVersion((v) => v + 1)}
                >
                  Retry
                </Button>
              </AlertDescription>
            </Alert>
          ) : jobs.length === 0 ? (
            <Empty className="border-border my-2 rounded-xl border p-6">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Briefcase />
                </EmptyMedia>
                <EmptyTitle>No open roles listed</EmptyTitle>
                <EmptyDescription>
                  {isOwner
                    ? "Publish your first open position to attract builders."
                    : `${listing.name} hasn’t posted any open roles yet.`}
                </EmptyDescription>
              </EmptyHeader>
              {isOwner ? (
                <EmptyContent>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setShowAddForm(true)}
                  >
                    <Plus data-icon="inline-start" />
                    Post a job
                  </Button>
                </EmptyContent>
              ) : null}
            </Empty>
          ) : (
            <div className="flex flex-col gap-2.5 py-1">
              {jobs.map((job) => (
                <Card key={job.id} className="py-3">
                  <CardContent className="flex items-center justify-between gap-4 px-4">
                    <div className="flex min-w-0 flex-col gap-1">
                      <h3 className="truncate text-sm font-semibold">
                        {job.title}
                      </h3>
                      <div className="text-muted-foreground flex flex-wrap items-center gap-2 text-xs">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="size-3" />
                          {job.location}
                        </span>
                        <Badge variant="secondary" className="text-[11px]">
                          {job.employment_type}
                        </Badge>
                      </div>
                    </div>
                    <Button size="sm" asChild>
                      <a
                        href={job.application_url}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Apply
                        <ExternalLink data-icon="inline-end" />
                      </a>
                    </Button>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}

"use client";

import { Inbox } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";

interface EmptyFeedStateProps {
  title?: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
}

export function EmptyFeedState({
  title = "No posts yet",
  description = "When builders and founders share updates, they will show up here.",
  actionLabel,
  onAction,
  secondaryActionLabel,
  onSecondaryAction,
}: EmptyFeedStateProps) {
  return (
    <Empty className="border-border bg-card my-4 rounded-xl border p-8">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Inbox />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {(actionLabel && onAction) ||
      (secondaryActionLabel && onSecondaryAction) ? (
        <EmptyContent>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {actionLabel && onAction ? (
              <Button type="button" onClick={onAction} size="sm">
                {actionLabel}
              </Button>
            ) : null}
            {secondaryActionLabel && onSecondaryAction ? (
              <Button
                type="button"
                variant="outline"
                onClick={onSecondaryAction}
                size="sm"
              >
                {secondaryActionLabel}
              </Button>
            ) : null}
          </div>
        </EmptyContent>
      ) : null}
    </Empty>
  );
}

export default EmptyFeedState;

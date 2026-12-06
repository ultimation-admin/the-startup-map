"use client";

import React from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";

interface TermsAgreementCheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  className?: string;
  error?: boolean;
}

export function TermsAgreementCheckbox({
  checked,
  onChange,
  className = "",
  error = false,
}: TermsAgreementCheckboxProps) {
  return (
    <div className={cn("my-2 flex items-start gap-2.5 text-xs", className)}>
      <Checkbox
        id="terms-agreement-checkbox"
        checked={checked}
        onCheckedChange={(value) => onChange(value === true)}
        aria-invalid={error || undefined}
        className="mt-0.5"
      />
      <Label
        htmlFor="terms-agreement-checkbox"
        className="text-muted-foreground block cursor-pointer text-xs leading-snug font-normal select-none"
      >
        I have read and agree to the{" "}
        <Link
          href="/terms-of-service"
          className="text-primary font-semibold hover:underline"
          onClick={(e) => e.stopPropagation()}
        >
          Terms of Service
        </Link>{" "}
        and{" "}
        <Link
          href="/privacy-policy"
          className="text-primary font-semibold hover:underline"
          onClick={(e) => e.stopPropagation()}
        >
          Privacy Policy
        </Link>
        . <span className="font-semibold">*</span>
      </Label>
    </div>
  );
}

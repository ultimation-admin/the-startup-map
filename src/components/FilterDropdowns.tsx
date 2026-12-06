"use client";

import React from "react";
import { ChevronDown, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface FilterDropdownProps {
  label: string;
  options: string[];
  selected: string;
  onSelect: (value: string) => void;
}

export function FilterDropdown({
  label,
  options,
  selected,
  onSelect,
}: FilterDropdownProps) {
  const defaultOption = options[0];
  const isFiltered = selected !== defaultOption;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant={isFiltered ? "secondary" : "outline"}
          size="sm"
          className={cn(
            "rounded-full",
            isFiltered && "border-primary/40 bg-primary/10 text-primary"
          )}
          aria-label={`Filter by ${label}`}
        >
          {isFiltered ? (
            <span className="bg-primary size-1.5 rounded-full" aria-hidden="true" />
          ) : null}
          <span>{isFiltered ? `${label}: ${selected}` : label}</span>
          <ChevronDown data-icon="inline-end" />
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="start" className="w-52">
        {isFiltered ? (
          <>
            <DropdownMenuItem onSelect={() => onSelect(defaultOption)}>
              <RotateCcw />
              <span>Reset filter</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        ) : null}
        <DropdownMenuRadioGroup value={selected} onValueChange={onSelect}>
          {options.map((option) => (
            <DropdownMenuRadioItem key={option} value={option}>
              {option}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export const TYPE_OPTIONS = ["All Types", "Startups", "People", "VCs"];

/* Startups Filters */
export const STARTUP_STAGE_OPTIONS = [
  "All Stages",
  "Seed",
  "Bootstrapped",
  "Series A",
  "Series B",
  "Series C",
  "Public",
];

export const STARTUP_SECTOR_OPTIONS = [
  "All Sectors",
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

/* People Filters */
export const PEOPLE_ROLE_OPTIONS = [
  "All Roles",
  "Founder",
  "Co-Founder",
  "Engineer",
  "Product",
  "Design",
  "Growth",
  "Operator",
  "Angel Investor",
];

export const PEOPLE_SECTOR_OPTIONS = [
  "All Sectors",
  "AI",
  "SaaS",
  "D2C",
  "FinTech",
  "HealthTech",
  "EdTech",
  "Web3",
  "Others",
];

/* VCs Filters */
export const VC_STAGE_OPTIONS = [
  "All Investment Stages",
  "Pre-Seed",
  "Seed",
  "Series A / B",
  "Growth / Late Stage",
  "All Stages",
];

export const VC_TYPE_OPTIONS = [
  "All Fund Types",
  "Micro VC",
  "Venture Capital",
  "Angel Network",
  "Corporate VC",
  "Family Office",
  "Accelerator",
];

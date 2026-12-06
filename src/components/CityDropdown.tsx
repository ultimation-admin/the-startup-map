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
import { IndiaFlagIcon } from "./Icons";

export const CITIES = [
  "All Cities",
  "Bengaluru",
  "Delhi NCR",
  "Mumbai",
  "Hyderabad",
  "Pune",
  "Chennai",
];

export const CITY_COORDS: Record<string, [number, number]> = {
  Bengaluru: [77.59, 12.97],
  "Delhi NCR": [77.21, 28.61],
  Delhi: [77.21, 28.61],
  Mumbai: [72.88, 19.08],
  Hyderabad: [78.48, 17.38],
  Pune: [73.86, 18.52],
  Chennai: [80.27, 13.08],
};

export const CITY_BOUNDS: Record<
  string,
  [[number, number], [number, number]]
> = {
  Bengaluru: [
    [77.46, 12.83],
    [77.74, 13.14],
  ],
  "Delhi NCR": [
    [76.84, 28.4],
    [77.34, 28.88],
  ],
  Delhi: [
    [76.84, 28.4],
    [77.34, 28.88],
  ],
  Mumbai: [
    [72.77, 18.88],
    [72.99, 19.28],
  ],
  Hyderabad: [
    [78.32, 17.28],
    [78.6, 17.54],
  ],
  Pune: [
    [73.74, 18.42],
    [73.98, 18.63],
  ],
  Chennai: [
    [80.12, 12.92],
    [80.32, 13.2],
  ],
};

interface CityDropdownProps {
  selectedCity: string;
  onSelectCity: (city: string) => void;
}

export function CityDropdownSelector({
  selectedCity,
  onSelectCity,
}: CityDropdownProps) {
  const isFiltered = selectedCity !== "All Cities";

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
          aria-label="Select City Filter"
          title="Select City"
        >
          <IndiaFlagIcon />
          <span>{selectedCity}</span>
          <ChevronDown data-icon="inline-end" />
        </Button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="start" className="w-48">
        {isFiltered ? (
          <>
            <DropdownMenuItem onSelect={() => onSelectCity("All Cities")}>
              <RotateCcw />
              <span>Reset city</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        ) : null}
        <DropdownMenuRadioGroup
          value={selectedCity}
          onValueChange={onSelectCity}
        >
          {CITIES.map((city) => (
            <DropdownMenuRadioItem key={city} value={city}>
              {city}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

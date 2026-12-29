import type { ComponentProps, CSSProperties } from "react";
import { cn } from "@/lib/cn";

interface SliderProps extends Omit<ComponentProps<"input">, "type" | "onChange" | "value" | "min" | "max"> {
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}

const TRACK = "[&::-webkit-slider-runnable-track]:h-1.5 [&::-webkit-slider-runnable-track]:rounded-full [&::-webkit-slider-runnable-track]:bg-[linear-gradient(to_right,var(--accent)_var(--at),var(--line-strong)_var(--at))]";
const THUMB =
  "[&::-webkit-slider-thumb]:-mt-2 [&::-webkit-slider-thumb]:size-5.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-[#fff] [&::-webkit-slider-thumb]:shadow-[0_0_0_0.5px_rgb(0_0_0/0.2),0_2px_6px_rgb(0_0_0/0.24)]";
const FIREFOX =
  "[&::-moz-range-progress]:h-1.5 [&::-moz-range-progress]:rounded-full [&::-moz-range-progress]:bg-accent [&::-moz-range-track]:h-1.5 [&::-moz-range-track]:rounded-full [&::-moz-range-track]:bg-line-strong";

/** The browser's own slider, so arrow keys, Home and End work. Give it a label. */
export function Slider({ value, min, max, onChange, className, ...props }: SliderProps) {
  return (
    <input
      type="range"
      value={value}
      min={min}
      max={max}
      onChange={(event) => onChange(event.target.valueAsNumber)}
      style={{ "--at": `${(100 * (value - min)) / (max - min)}%` } as CSSProperties}
      className={cn("h-7 w-full -outline-offset-2 cursor-grab appearance-none bg-transparent active:cursor-grabbing disabled:cursor-default disabled:opacity-50", TRACK, THUMB, FIREFOX, className)}
      {...props}
    />
  );
}

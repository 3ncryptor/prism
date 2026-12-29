"use client";

import { Button } from "@/components/ui/Button";

export function PrintButton() {
  return (
    <span className="print:hidden">
      <Button look="main" onClick={() => window.print()}>
        Print
      </Button>
    </span>
  );
}

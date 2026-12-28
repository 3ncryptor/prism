"use client";

import { Button } from "@/components/ui/Button";
import styles from "./PrintButton.module.css";

export function PrintButton() {
  return (
    <span className={styles.onScreen}>
      <Button look="main" onClick={() => window.print()}>
        Print
      </Button>
    </span>
  );
}

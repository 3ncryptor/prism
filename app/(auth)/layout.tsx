import type { ReactNode } from "react";
import { Brand } from "@/components/layout/Brand";
import styles from "./layout.module.css";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className={styles.page}>
      <Brand />
      {children}
    </main>
  );
}

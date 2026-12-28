import { redirect } from "next/navigation";
import { ProofExample } from "@/app/_components/ProofExample";
import { Brand } from "@/components/layout/Brand";
import { ButtonLink } from "@/components/ui/Button";
import { getSession } from "@/lib/auth/session";
import styles from "./page.module.css";

export default async function Home() {
  const session = await getSession();
  if (session?.user.role === "STUDENT") redirect("/student");
  if (session?.user.role === "ADMIN") redirect("/admin");

  return (
    <main className={styles.page}>
      <div className={styles.top}>
        <Brand />
        <ButtonLink href="/sign-in">Sign in</ButtonLink>
      </div>

      <section className={styles.opening}>
        <h1>
          Every student checked.
          <br />
          Every match backed by a line from their resume.
        </h1>
        <p>
          Prism compares all your students&apos; resumes with a job description and gives the placement cell a shortlist
          it can explain.
        </p>
      </section>

      <section className={styles.example}>
        <h2>What a match looks like</h2>
        <ProofExample />
      </section>

      <p className={styles.end}>
        <a href="https://github.com/3ncryptor/prism">Code on GitHub</a>
      </p>
    </main>
  );
}

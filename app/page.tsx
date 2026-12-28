import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth/session";

export default async function Home() {
  const session = await getSession();
  if (session?.user.role === "STUDENT") {
    redirect("/student");
  }
  if (session?.user.role === "ADMIN") {
    redirect("/admin");
  }

  return (
    <main>
      <h1>Prism</h1>
      <Link href="/sign-in">Sign in</Link>
    </main>
  );
}

import { requireRole } from "@/lib/auth/guard";
import { signOut } from "@/lib/auth/config";

async function handleSignOut() {
  "use server";
  await signOut({ redirectTo: "/" });
}

export default async function StudentLayout({ children }: LayoutProps<"/student">) {
  const session = await requireRole("STUDENT");

  return (
    <>
      <header>
        <p>{session.user.email}</p>
        <form action={handleSignOut}>
          <button type="submit">Sign out</button>
        </form>
      </header>
      <main>{children}</main>
    </>
  );
}

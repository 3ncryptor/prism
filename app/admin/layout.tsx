import { requireRole } from "@/lib/auth/guard";
import { signOut } from "@/lib/auth/config";

async function handleSignOut() {
  "use server";
  await signOut({ redirectTo: "/" });
}

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const session = await requireRole("ADMIN");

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

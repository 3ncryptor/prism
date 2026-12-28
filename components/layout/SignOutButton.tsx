import { signOut } from "@/lib/auth/config";
import { Button } from "@/components/ui/Button";

async function handleSignOut(): Promise<void> {
  "use server";
  await signOut({ redirectTo: "/" });
}

export function SignOutButton() {
  return (
    <form action={handleSignOut}>
      <Button type="submit" look="text">
        Sign out
      </Button>
    </form>
  );
}

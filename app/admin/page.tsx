import { requireRole } from "@/lib/auth/guard";

export default async function AdminHome() {
  await requireRole("ADMIN");

  return <h1>Placement cell</h1>;
}

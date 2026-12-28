import { PageHeader } from "@/components/layout/PageHeader";
import { requireRole } from "@/lib/auth/guard";

export default async function AdminHome() {
  await requireRole("ADMIN");

  return <PageHeader title="Today" />;
}

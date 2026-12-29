import { EmptyState } from "@/components/layout/EmptyState";
import { ButtonLink } from "@/components/ui/Button";

export default function StudentNotFound() {
  return (
    <EmptyState isPage title="This student does not exist" action={<ButtonLink href="/admin/students">All students</ButtonLink>}>
      The link may be old, or the student deleted the account.
    </EmptyState>
  );
}

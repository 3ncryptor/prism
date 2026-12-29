import { EmptyState } from "@/components/layout/EmptyState";
import { ButtonLink } from "@/components/ui/Button";

export default function JobNotFound() {
  return (
    <EmptyState isPage title="This job does not exist" action={<ButtonLink href="/admin/companies">All companies</ButtonLink>}>
      The link may be old, or cut short.
    </EmptyState>
  );
}

import { EmptyState } from "@/components/layout/EmptyState";
import { ButtonLink } from "@/components/ui/Button";

export default function CompanyNotFound() {
  return (
    <EmptyState isPage title="This company is not on the list" action={<ButtonLink href="/admin/companies">All companies</ButtonLink>}>
      The link may be old, or cut short.
    </EmptyState>
  );
}

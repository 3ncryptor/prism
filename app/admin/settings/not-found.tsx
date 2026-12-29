import { EmptyState } from "@/components/layout/EmptyState";
import { ButtonLink } from "@/components/ui/Button";

export default function SkillNotFound() {
  return (
    <EmptyState isPage title="This skill is not on the list" action={<ButtonLink href="/admin/settings">All skills</ButtonLink>}>
      Someone else on the team may have removed it.
    </EmptyState>
  );
}

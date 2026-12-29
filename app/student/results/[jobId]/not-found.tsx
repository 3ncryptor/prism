import { EmptyState } from "@/components/layout/EmptyState";
import { ButtonLink } from "@/components/ui/Button";

export default function ResultNotFound() {
  return (
    <EmptyState isPage title="This result is not published" action={<ButtonLink href="/student/results">Back to my results</ButtonLink>}>
      The placement team may have taken it back to correct something.
    </EmptyState>
  );
}

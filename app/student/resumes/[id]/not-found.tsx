import { EmptyState } from "@/components/layout/EmptyState";
import { ButtonLink } from "@/components/ui/Button";

export default function ResumeNotFound() {
  return (
    <EmptyState title="This resume was removed" action={<ButtonLink href="/student">Back to my resumes</ButtonLink>}>
      It may have been deleted on another device.
    </EmptyState>
  );
}

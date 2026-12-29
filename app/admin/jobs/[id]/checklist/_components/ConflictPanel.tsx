import { compareItems, type Content } from "@/app/admin/jobs/[id]/checklist/_components/checklistEdits";
import { Button } from "@/components/ui/Button";
import { FormActions } from "@/components/ui/FormActions";
import { Message } from "@/components/ui/Status";
import type { ChecklistView } from "@/lib/services/jobService";

interface ConflictPanelProps {
  mine: Content;
  theirs: ChecklistView;
  onLoadTheirs: () => void;
  onKeepMine: () => void;
}

const list = (texts: string[]) => texts.map((text) => `"${text}"`).join(", ");

/** Two officers changed the same checklist. The second one chooses, because Prism can't know who is right. */
export function ConflictPanel({ mine, theirs, onLoadTheirs, onKeepMine }: ConflictPanelProps) {
  const { changed, onlyMine, onlyTheirs } = compareItems(mine.items, theirs.items);
  const areRulesDifferent = JSON.stringify(mine.rules) !== JSON.stringify(theirs.rules);

  return (
    <>
      <Message tone="bad">
        <p>
          Someone else on the team {theirs.status === "APPROVED" ? "approved" : "changed"} these criteria while you were editing. Your last change is
          not saved.
        </p>
        {changed.length > 0 && <p>Different in the two versions: {list(changed)}</p>}
        {onlyTheirs.length > 0 && <p>Only in their version: {list(onlyTheirs)}</p>}
        {onlyMine.length > 0 && <p>Only in yours: {list(onlyMine)}</p>}
        {areRulesDifferent && <p>The rules for who can apply are different too.</p>}
      </Message>
      <FormActions>
        <Button onClick={onLoadTheirs}>Load their version</Button>
        <Button onClick={onKeepMine}>Keep mine</Button>
      </FormActions>
    </>
  );
}

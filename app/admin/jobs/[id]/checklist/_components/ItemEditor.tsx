import { canAcceptOthers } from "@/app/admin/jobs/[id]/checklist/_components/checklistEdits";
import { SkillPicker } from "@/app/admin/jobs/[id]/checklist/_components/SkillPicker";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { FormActions } from "@/components/ui/FormActions";
import { Input } from "@/components/ui/Input";
import { MAX_ITEM_TEXT } from "@/lib/config/checklistLimits";
import type { ChecklistItem } from "@/lib/schemas/checklist";
import type { SkillName } from "@/lib/skills";

interface ItemEditorProps {
  item: ChecklistItem;
  skills: SkillName[];
  isLocked: boolean;
  onChange: (change: Partial<ChecklistItem>) => void;
  onRemove: () => void;
  onClose: () => void;
}

/** Everything about one requirement. There is no save button, because each change is saved by itself. */
export function ItemEditor({ item, skills, isLocked, onChange, onRemove, onClose }: ItemEditorProps) {
  const isNamed = item.check === "NAMED_SKILL";

  function changeSkills(names: string[]) {
    // Choices already made for one skill stay true when any one of several is enough.
    const anyOf = item.anyOf || (names.length > 1 && item.acceptEquivalents.length > 0);
    const [first] = names;
    const text = item.text || (skills.find(({ name }) => name === first)?.label ?? "");
    onChange({ skills: names, anyOf, text });
  }

  return (
    <div className="border-b border-line px-2 py-4">
      {item.jdQuote && (
        <p className="[overflow-wrap:anywhere]">
          <span className="text-soft">From the JD:</span> &quot;{item.jdQuote}&quot;
        </p>
      )}
      <fieldset disabled={isLocked} className="max-w-120">
        <legend className="sr-only">{item.text || "New requirement"}</legend>
        <Input
          label="Requirement"
          value={item.text}
          maxLength={MAX_ITEM_TEXT}
          autoComplete="off"
          onChange={(event) => onChange({ text: event.target.value })}
        />
        <SkillPicker
          label="Skills"
          hint="What Prism looks for in a resume"
          skills={skills}
          chosen={item.skills}
          isLocked={isLocked}
          onChange={changeSkills}
        />
        {item.skills.length > 1 && (
          <Checkbox label="Any one of these is enough" checked={item.anyOf} onChange={(event) => onChange({ anyOf: event.target.checked })} />
        )}
        {canAcceptOthers(item) && (
          <SkillPicker
            label="Also accept"
            hint="A close skill you would take instead, such as OpenShift for Kubernetes"
            skills={skills.filter(({ name }) => !item.skills.includes(name))}
            chosen={item.acceptEquivalents}
            isLocked={isLocked}
            onChange={(acceptEquivalents) => onChange({ acceptEquivalents })}
          />
        )}
        <Checkbox
          label="The skill's name is enough"
          hint={
            item.skills.length === 0
              ? "Choose a skill first. Without one, AI reads the proof."
              : "Turn this off to let AI read the proof, for a requirement that says more than a name."
          }
          checked={isNamed}
          disabled={item.skills.length === 0}
          onChange={(event) => onChange({ check: event.target.checked ? "NAMED_SKILL" : "NEEDS_READING" })}
        />
      </fieldset>
      <FormActions>
        <Button onClick={onClose}>{isLocked ? "Close" : "Done"}</Button>
        {!isLocked && (
          <Button look="text" onClick={onRemove}>
            Remove requirement
          </Button>
        )}
      </FormActions>
    </div>
  );
}

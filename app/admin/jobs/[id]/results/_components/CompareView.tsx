import { compareRows } from "@/app/admin/jobs/[id]/results/_components/compareRows";
import type { LoadedDetail } from "@/app/admin/jobs/[id]/results/_components/useResultDetails";
import { CompareTable } from "@/components/shared/CompareTable";
import { Button } from "@/components/ui/Button";
import { FormActions } from "@/components/ui/FormActions";
import { Message } from "@/components/ui/Status";
import styles from "./ResultsView.module.css";

interface CompareViewProps {
  students: { id: string; name: string; detail: LoadedDetail | undefined }[];
  onClose: () => void;
  onRetry: (studentId: string) => void;
}

export function CompareView({ students, onClose, onRetry }: CompareViewProps) {
  const failed = students.filter(({ detail }) => detail && "error" in detail);
  const results = students.flatMap(({ detail }) => (detail && "result" in detail ? [detail.result] : []));

  return (
    <section className={styles.compare} aria-labelledby="compare">
      <div className={styles.compareTop}>
        <h2 id="compare" tabIndex={-1}>
          Compare {students.length} students
        </h2>
        <Button onClick={onClose}>Back to the list</Button>
      </div>
      {failed.length > 0 ? (
        <>
          <Message tone="bad">Could not load {failed.map(({ name }) => name).join(" and ")}.</Message>
          <FormActions>
            <Button onClick={() => failed.forEach(({ id }) => onRetry(id))}>Try again</Button>
          </FormActions>
        </>
      ) : results.length < students.length ? (
        <p role="status" className="muted">
          Loading…
        </p>
      ) : (
        <>
          <p className="muted small">Rows that differ come first.</p>
          <CompareTable names={students.map(({ name }) => name)} rows={compareRows(results)} />
        </>
      )}
    </section>
  );
}

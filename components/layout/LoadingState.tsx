import styles from "./LoadingState.module.css";

/** Grey lines in the shape of a page: a title, then a few rows. Each area's loading.tsx is this. */
export function LoadingState() {
  return (
    <div role="status" data-loading className={styles.loading}>
      <span className="visually-hidden">Loading</span>
      <div className={styles.title} />
      <div />
      <div />
      <div />
    </div>
  );
}

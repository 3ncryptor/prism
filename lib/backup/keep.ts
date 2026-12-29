const DAYS = 7;
const WEEKS = 4;
const DAY_MS = 86_400_000;
const NAME = /^prism-(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2})\.backup$/;

export const backupName = (at: Date): string => `prism-${at.toISOString().slice(0, 19).replaceAll(":", "-")}.backup`;

const timeOf = (name: string): number | null => {
  const found = NAME.exec(name)?.[1];
  if (!found) return null;
  const [day, time] = found.split("T");
  return Date.parse(`${day}T${time.replaceAll("-", ":")}Z`);
};

/**
 * The newest backup of each of the last 7 days that have one, and of each of the last 4 weeks.
 * Returns the others. A file that isn't named like a backup is never in the list.
 */
export function backupsToDelete(names: readonly string[]): string[] {
  const backups = names
    .flatMap((name) => {
      const time = timeOf(name);
      return time === null ? [] : [{ name, time }];
    })
    .sort((a, b) => b.time - a.time);
  const newestOfEach = (length: number, count: number) => {
    const periods = new Map<number, string>();
    for (const { name, time } of backups) {
      const period = Math.floor(time / length);
      if (!periods.has(period)) periods.set(period, name);
    }
    return [...periods.values()].slice(0, count);
  };
  const kept = new Set([...newestOfEach(DAY_MS, DAYS), ...newestOfEach(7 * DAY_MS, WEEKS)]);
  return backups.map(({ name }) => name).filter((name) => !kept.has(name));
}

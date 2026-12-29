/** Chrome and Edge fire this once, soon after the page loads. It is kept until someone presses Install. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<{ outcome: "accepted" | "dismissed" }>;
}

let saved: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function save(event: InstallPromptEvent | null): void {
  saved = event;
  listeners.forEach((listener) => listener());
}

/** Returns a function that stops listening. */
export function watchInstallPrompt(): () => void {
  const onOffer = (event: Event) => {
    event.preventDefault();
    save(event as InstallPromptEvent);
  };
  const onInstalled = () => save(null);

  window.addEventListener("beforeinstallprompt", onOffer);
  window.addEventListener("appinstalled", onInstalled);
  return () => {
    window.removeEventListener("beforeinstallprompt", onOffer);
    window.removeEventListener("appinstalled", onInstalled);
  };
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function canInstall(): boolean {
  return saved !== null;
}

/** The browser allows one prompt per event, so it is dropped either way. */
export async function install(): Promise<void> {
  const event = saved;
  save(null);
  await event?.prompt();
}

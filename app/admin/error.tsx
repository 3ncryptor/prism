"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div role="alert">
      <p>Something went wrong.</p>
      <button type="button" onClick={reset}>
        Try again
      </button>
    </div>
  );
}

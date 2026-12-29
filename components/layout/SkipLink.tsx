/** Lets a keyboard user jump past the links. It appears when it has the focus. */
export function SkipLink() {
  return (
    <a href="#main" className="absolute -top-16 left-2 z-50 rounded-lg bg-float px-3 py-2 shadow-float focus:top-2">
      Skip to the page
    </a>
  );
}

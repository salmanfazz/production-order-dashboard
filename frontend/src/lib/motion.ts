/** "auto" when the user prefers reduced motion, so scrolling jumps instead of animating. */
export function scrollBehavior(): ScrollBehavior {
  return typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ? "auto"
    : "smooth";
}

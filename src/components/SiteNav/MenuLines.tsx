/**
 * The menu button's three thin lines (#636). In the open menu they are its ×: they meet in
 * the middle, then turn. Not an `Icon`, because each line moves on its own
 * (`.menu-lines` in `globals.css`).
 */
export function MenuLines() {
  return (
    <span aria-hidden="true" className="menu-lines">
      <span />
      <span />
      <span />
    </span>
  );
}

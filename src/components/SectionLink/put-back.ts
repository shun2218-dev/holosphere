const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));

/**
 * For stories that jump (`beforeEach`): puts the address and the scroll back afterwards,
 * and waits until the window is really there. In Chromium, a smooth scroll that starts
 * while an instant one is still being applied can stop after its first frame.
 */
export function putBack() {
  const before = window.location.href;
  return async () => {
    window.history.replaceState(null, '', before);
    window.scrollTo(0, 0);
    for (let i = 0; i < 3; i++) await frame();
  };
}

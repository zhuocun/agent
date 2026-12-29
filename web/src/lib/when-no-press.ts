// The presses that are down now, by pointer id, with when each began. The glass
// boot script keeps the list, so it has presses made before any chunk loaded.
type Presses = Record<string, number>;

// A lift can go missing; no press counts for longer than this.
const MAX_PRESS_MS = 10_000;

export function pressed(): boolean {
  const presses = (window as Window & { __olunePresses?: Presses })
    .__olunePresses;
  return Object.values(presses ?? {}).some(
    (since) => Date.now() - since < MAX_PRESS_MS,
  );
}

/**
 * Runs `run` once no pointer is down, so that replacing a control does not
 * drop a press on it. It looks again later, after the press has had its click.
 * Returns a cancel function.
 */
export function whenNoPress(run: () => void): () => void {
  let timer = 0;
  const check = (quiet: boolean) => {
    const down = pressed();
    if (!down && quiet) run();
    else timer = window.setTimeout(check, 100, !down);
  };
  check(true);
  return () => window.clearTimeout(timer);
}

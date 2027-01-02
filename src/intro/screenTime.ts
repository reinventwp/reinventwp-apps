// Copied from Media Cleanup's entry film (components/entry/screenTime.ts): procedure plugin-design-system, override/entry-screen.md F.
/** What a screen shows at the same time. Times are in ms. */
interface Shown {
  /** A picture, with the time it takes to fade in. */
  fadeIn?: number;
  /** A movement, with its own length. */
  movement?: number;
  /** Text, one line after the other. */
  lines: readonly string[];
}

/** Time to look at a picture. */
const LOOK = 1200;
const PER_WORD = 300;
/** Even one word needs a moment to be found and read. */
const SHORTEST_LINE = 1500;

function readingTime(line: string) {
  const words = line.split(/\s+/).filter(Boolean).length;
  return words ? Math.max(SHORTEST_LINE, words * PER_WORD) : 0;
}

/** How long people need for a screen, in ms. They see the picture and the movement while they read, so the longest decides. */
export function screenTime({ fadeIn, movement = 0, lines }: Shown): number {
  const picture = fadeIn === undefined ? 0 : fadeIn + LOOK;
  const reading = lines.reduce((total, line) => total + readingTime(line), 0);
  return Math.max(picture, movement, reading);
}

/**
 * How Biti should lay out on a foldable such as iPhone Duo.
 * A normal iPhone (and an iPad with no fold signal) stays "compact", which keeps today's layout.
 * The OS can report a hinge; otherwise a named Duo uses the window shape.
 */
export type FoldPosture = "compact" | "portrait" | "landscape" | "book" | "tabletop";

export type FoldSignals = {
  width: number;
  height: number;
  /** "closed" cover, "flat" open, "half-opened" book or tabletop. */
  state?: "closed" | "flat" | "half-opened" | null;
  hinge?: "vertical" | "horizontal" | null;
  /** Simulator or device name, for example "iPhone Duo". */
  model?: string | null;
  /** Screenshot and test override. Wins over size. */
  preview?: FoldPosture | null;
};

const PHONE_SHORT = 540;
const POSTURES: FoldPosture[] = ["compact", "portrait", "landscape", "book", "tabletop"];

export function isFoldPosture(value: string | null | undefined): value is FoldPosture {
  return POSTURES.includes(value as FoldPosture);
}

export function foldPosture(signals: FoldSignals): FoldPosture {
  if (isFoldPosture(signals.preview)) return signals.preview;
  const short = Math.min(signals.width, signals.height);
  const foldable = Boolean(signals.state || signals.hinge) || /duo|fold/i.test(signals.model || "");
  if (!foldable || signals.state === "closed" || short < PHONE_SHORT) return "compact";
  if (signals.state === "half-opened") {
    if (signals.hinge === "vertical") return "book";
    if (signals.hinge === "horizontal") return "tabletop";
    return signals.width > signals.height ? "book" : "tabletop";
  }
  const ratio = signals.width / Math.max(1, signals.height);
  if (ratio >= 1.45) return "landscape";
  if (ratio <= 0.72) return "portrait";
  return signals.width >= signals.height ? "book" : "portrait";
}

/** Room a vertical tab bar needs beside the content. */
export const SIDE_COLUMN = 60;

/**
 * iPhone Duo keeps a column free on the right of both its screens (camera and status items), and the tab bar
 * stands in that column. An ordinary iPhone has no right inset when upright, and equal ones when on its side.
 */
export function sideTabs(leftInset: number, rightInset: number): boolean {
  return rightInset - leftInset >= SIDE_COLUMN;
}

/** Lesson cards across the inner screen. Compact stays a single trail. */
export function lessonColumns(posture: FoldPosture): number {
  if (posture === "landscape") return 4;
  if (posture === "portrait" || posture === "book") return 2;
  return 1;
}

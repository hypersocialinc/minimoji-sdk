// @minimoji/react/paperlings: flat SVG heads for the places a 3D one is too much (a chat list, a sidebar, a header). An app
// that imports only this subpath never loads three.js
import type { CSSProperties, ReactNode } from 'react';
import type { AgentState, GlossFace, MinimojiHeadProps, PerformanceInput } from './index.js';

export { useLine } from './index.js';
export type { AgentState, GlossFace, LinePlayerApi, PerformanceInput } from './index.js';

/** the sixteen jobs */
export type PaperlingJobShape = 'crown' | 'megaphone' | 'pad' | 'palette' | 'computer' | 'bug' | 'glasses' | 'flask' | 'pencil' | 'bars' | 'book' | 'bulb' | 'shield' | 'rocket' | 'bubble' | 'sprout';
/** the other characters; `dash` is D.A.S.H., the mascot */
export type PaperlingCharacterShape = 'dash' | 'toast' | 'cat' | 'ember' | 'cloud' | 'dome' | 'daisy' | 'ghost' | 'crate' | 'star' | 'shroom' | 'drop' | 'bear' | 'bunny'
  | 'frog' | 'heart' | 'cactus' | 'folder' | 'mug' | 'peak' | 'planet' | 'cell';
export type PaperlingShape = PaperlingJobShape | PaperlingCharacterShape;
export type PaperlingColor = 'coral' | 'amber' | 'lemon' | 'lime' | 'green' | 'teal' | 'sky' | 'blue' | 'violet' | 'pink' | 'cocoa' | 'slate';
/** @deprecated every head is drawn with the tall 'pill' eyes. An avatar saved with 'dot' stays valid, and is drawn the same */
export type PaperlingEyes = 'pill' | 'dot';
export interface PaperlingLook {
  shape: PaperlingShape;
  /** one of the twelve names, or any `#rgb` / `#rrggbb`: every shade of the head is made from it. Default: the shape's own */
  color?: PaperlingColor | `#${string}`;
  /** 'bright' (the default) or 'soft', a pale body */
  tone?: 'bright' | 'soft';
  /** @deprecated it changes nothing that is drawn */
  eyes?: PaperlingEyes;
}
/** A PAPERLING, the document to store: what `POST /avatars` saves and `GET /avatars/<key>.json` answers. Make one with
 *  `paperlingAvatar`. A mood, a state and a size are never in it */
export interface PaperlingAvatar {
  world: 'paperlings';
  v: 1;
  shape: PaperlingShape;
  color: `#${string}`;
  tone: 'bright' | 'soft';
  /** @deprecated in every stored avatar, and changes nothing that is drawn */
  eyes: PaperlingEyes;
}
/** a look → the avatar to store, whole, its colour as `#rrggbb`: `paperlingAvatar(dealPaperling(agent.name))`, `paperlingAvatar({ shape: 'cat' })` */
export function paperlingAvatar(look: PaperlingLook | PaperlingAvatar): PaperlingAvatar;
/** every shape: its name ("Reviewer", "Toast"), whether it is a job, and the colour it comes in */
export const PAPERLING_SHAPES: Readonly<Record<PaperlingShape, Readonly<{ name: string; job: boolean; color: `#${string}`; eyes: PaperlingEyes }>>>;
/** the twelve named colours, `#rrggbb` */
export const PAPERLING_COLORS: Readonly<Record<PaperlingColor, `#${string}`>>;
/** the look a name is dealt: the same one every time. A job word in it picks that job's shape ("Brand Designer" is the palette) */
export function dealPaperling(name: string): { shape: PaperlingShape; color: PaperlingColor; eyes: PaperlingEyes };

/** `<MinimojiHead>`'s states, and one of the Paperlings' own: 'stopped', an agent the person paused (flat eyes, completely still) */
export type PaperlingState = AgentState | 'stopped';

export interface MinimojiPaperlingProps {
  /** a stored Paperling. It wins over `look` */
  avatar?: PaperlingAvatar | null;
  /** what the head looks like. Without one, or an `avatar`, it wears the look its `name` is dealt */
  look?: PaperlingLook | null;
  /** the agent's name, for `dealPaperling`. It is not read out: that is `label` */
  name?: string;
  /** css px, 48 by default. At 32 and under a head is in small mode (`detail`, `marks`); teeth and a tongue show over 40, but on D.A.S.H.'s screen */
  size?: number;
  /** what a screen reader calls it. Without one the head is hidden from screen readers (its name is usually beside it) */
  label?: string;
  /** as `<MinimojiHead>`'s: a change plays one of the mood's own performances, the first one does not */
  expression?: GlossFace;
  /** as `<MinimojiHead>`'s, worn over `expression` with a small sign in the state's colour. The sign is ringed in the CSS
   *  variable `--minimoji-ground`: set it to the colour behind the head */
  agentState?: PaperlingState | null;
  /** as `<MinimojiHead>`'s: seconds to talk (< 60) with no line behind it; `true`, or a larger changing number, is 2 s. A line playing has the mouth */
  talking?: number | boolean;
  /** how much face. 'full': the eyes, and a mouth to talk or for a feeling (a calm face has none). 'eyes': bigger eyes, a
   *  calmer head (no bounce or sway, a hop every 4 s for an awake needsYou; Ember's flame and Boo's hem still move), and a mouth only while it talks. 'none': no face. Default: 'eyes' at 32 px and under, 'full' above */
  detail?: 'full' | 'eyes' | 'none';
  /** the state's sign. 'full': one for each, but an awake working Ember or Boo, whose moving outline says it; thinking has a cloud over 40 px, which reaches outside
   *  the head's box: up by 13 % of `size` (more for a moment if it hops) and to the right by 4 %. 'dot': a green tick for done, a corner dot for needsYou
   *  (orange) and errored (red), and none for the rest. Default: 'dot' at 32 px and under, 'full' above */
  marks?: 'full' | 'dot' | 'none';
  /** AN ICON: the shape alone in its full colour, with no face, no motion and no work once settled (a `marks`
   *  dot or tick stays). Off unless the app asks: an idle head shows its eyes and holds still (`rest`) */
  icon?: boolean;
  /** as `<MinimojiHead look>`: while not at `rest` (or `interactive`), 'mouse' (the default) follows the page's pointer, 'near' only
   *  one close by, 'idle' glances about, `{x,y}` in -1..1 is a point, null looks straight out. While a `performance` is active, it has the eyes */
  lookAt?: 'mouse' | 'near' | 'idle' | { x: number; y: number } | null;
  /** as `<MinimojiHead>`'s: a `useLine()` player's `performance` plugs in unchanged. It is read each time the page is drawn (`setPaperlingFrames`) while the head is on
   *  screen (never for an icon or a stopped head), so for a resting head that costs nothing, pass it only while the player plays */
  performance?: PerformanceInput | null;
  /** as `<MinimojiHead>`'s: one authored gesture, or one of a mood's; bump `generation` to play it again */
  cue?: MinimojiHeadProps['cue'];
  /** as `<MinimojiHead>`'s: false, and an expression change plays no performance (a `useLine()` player sends its own `cue`) */
  emotes?: boolean;
  /** AT REST, the default: say only what the agent is doing. A new `agentState` plays its own movement once, for two seconds at
   *  most ('done' plays a whole performance), and is held as a pose that still says it; a state the head is first shown with is held at once. No blinks, glances or
   *  breath, eyes straight out (or at a point). A held head costs nothing.
   *  Pass false for one that stays awake: it looks about (`lookAt`), blinks and breathes, and a state moves for as long as it is shown */
  rest?: boolean;
  /** the pointer gets something out of it: a short stretch as it comes over, one hop for a press, and at `rest` its eyes follow a
   *  pointer close by (not with a `lookAt` of its own, nor while thinking, waiting, connecting or unreachable, which have a look of their own). Nothing while 'asleep', 'errored' or 'stopped'. It takes no click from the button it is in. Off by default */
  interactive?: boolean;
  /** the person picked this one (or grabbed it): it hops once as this becomes true, not when first shown with it */
  selected?: boolean;
  /** the head is drawn and live. Called again when a new `look`, `size`, `detail` or `marks` makes a new one */
  onReady?: (svg: SVGSVGElement) => void;
  className?: string;
  style?: CSSProperties;
}
/** A FLAT HEAD: SVG, drawn on the server too, no stage and no anchor. All of a page's share one animation frame; one that
 *  is off screen or at rest asks for none. Reduced motion keeps the faces, states and the talking mouth, and stops the rest */
export function MinimojiPaperling(props: MinimojiPaperlingProps): ReactNode;

/** HOW OFTEN THE PAGE'S PAPERLINGS ARE REDRAWN, at most: 10 to 60 times a second, 60 by default. One setting for the whole page,
 *  before or after its heads are on it. Movement keeps its true speed, a change is still drawn at once, and while a head talks
 *  (`talking`, or a `performance` with a mouth) the page draws at up to 60. Fewer frames cost less; how many heads move hardly matters */
export function setPaperlingFrames(options: { fps?: number }): void;

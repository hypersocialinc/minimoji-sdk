export interface CharacterSelection { id: string; seed?: number; pick?: Record<string, string> }
export interface CharacterInfo { id: string; name: string; family: string; color: string }
export const CHARACTERS: readonly CharacterInfo[];
/** the animal families a photo can show; the photo rung offers one species per family */
export const ANIMAL_FAMILIES: readonly string[];
/** the species ids a photo can offer, one per animal family, each a plain English noun */
export const PHOTO_SUBJECTS: readonly string[];
export const ALIEN_KIT: Record<string, readonly string[]>;
export const DASH_KIT: Record<string, readonly string[]>;
/** D.A.S.H.'s kit as pickers offer it: `DASH_KIT` without `headset` (which still validates on saved heads) */
export const DASH_KIT_OFFERED: Record<string, readonly string[]>;
/** the kits pickers offer, as GET /capabilities publishes them */
export const CHARACTER_KITS_OFFERED: { alien: Record<string, readonly string[]>; dash: Record<string, readonly string[]> };
/** what a new D.A.S.H. deal pins: `{ headset: "none" }` */
export const DASH_NEW_PICK: Readonly<Record<string, string>>;
/** a new pick of a catalogue id as pickers make one: the dealt D.A.S.H. pins `DASH_NEW_PICK` */
export function freshCharacter(id: string, seed?: number): CharacterSelection;
export function characterInfo(id: string): CharacterInfo | null;
export function normalizeCharacter(value: unknown): CharacterSelection | null;
export function characterKit(id: string): 'alien' | 'dash' | null;

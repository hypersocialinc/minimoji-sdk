---
name: minimoji-swift
description: Add Minimoji 3D avatar heads to an iOS app with MinimojiKit — use when asked to "add Minimoji", integrate MinimojiKit, show an avatar head, open the avatar editor (selfie, AI edit), lip-sync a head to a voice, cue a gesture, read a mood from text, or show a flat Paperling for each agent in a list.
---

# MinimojiKit: integrating Minimoji heads in a Swift app

MinimojiKit is a Swift package that shows **baked Minimoji heads** as
SwiftUI views (Metal or RealityKit), ships the **avatar editor** as one view,
talks to the **avatar service** (`AvatarService`), and can build heads **on
the device** (`MinimojiEngine`). This file is the rules and the smallest
snippets; every Swift snippet is copied from the package
[README](https://www.minimoji.com/developers/kit/README.md)
or the Minimoji app, so it compiles against the version you pin. The
[release notes](https://www.minimoji.com/developers/kit/RELEASE_NOTES.md)
say what each version changed and what a host must do. Both links are on a
private repository: read the copies inside the checked-out package
(`README.md`, `RELEASE_NOTES.md` next to this file) when you cannot open
them.

## 1. Pin the package and pick products

Add `https://github.com/hypersocialinc/MinimojiKit` (private: the machine
needs GitHub access to it). Tags are `v<bakeVersion>.<minor>.<patch>`; the
major is the bake version, so never take a new major without reading its
release note. Link only the products you use:

```yaml
# xcodegen project.yml
packages:
  MinimojiKit:
    url: https://github.com/hypersocialinc/MinimojiKit
    from: "9.41.0"
targets:
  YourApp:
    dependencies:
      - package: MinimojiKit
        product: MinimojiKit        # HeadDocument, FaceLife, the RealityKit views
      - package: MinimojiKit
        product: MinimojiMetal      # MinimojiMetalHeadView — a head as an ordinary view
      - package: MinimojiKit
        product: MinimojiService    # AvatarService — the URL contract as one call
      - package: MinimojiKit
        product: MinimojiEditor     # the editor's model: catalogue, rules, thumbnails
      - package: MinimojiKit
        product: MinimojiEditorUI   # MinimojiEditorView — the editor as a view
      - package: MinimojiKit
        product: MinimojiEngine     # LocalBaker — the engine on the device, for the editor's previews
```

In Xcode without xcodegen: File → Add Package Dependencies, the same URL,
"Up to Next Major" from 9.41.0, and tick the same products. `MinimojiLive`
(live lip-sync, section 8) is a seventh product.

| you want | link |
|---|---|
| a head in a view | `MinimojiKit`, `MinimojiMetal`, `MinimojiService` |
| the editor | add `MinimojiEditor`, `MinimojiEditorUI` |
| previews built on the phone | add `MinimojiEngine` |
| lip-sync from a live call's audio | add `MinimojiLive` |

Older than 9.38 lacks `MinimojiHeadPoster(placementDocument:)` (and before
9.39 its still draws too big); older than 9.25 has no species.

**iOS 18 gate.** The package links from iOS 17 (set your deployment target
to 17.0 or later), but every view is
`@available(iOS 18, *)`: wrap each head and the editor in
`if #available(iOS 18, *) { … } else { … }` and show the 2D picture
(section 4) in the `else`. The model, the service and the caches run on 17.

## 2. The service and the keys

**Getting a key.** In the app's folder, run:

```sh
npx minimoji login   # prints a code and a link; the person approves it in the browser
npx minimoji init    # mints a publishable key, writes it to the app's Info.plist
```

`init` adds `MINIMOJI_PUBLISHABLE_KEY` and `MINIMOJI_SERVICE_URL` to the
app's `Info.plist` (or `Minimoji.plist` when Xcode generates the plist) and
never writes a secret key. Read them with
`Bundle.main.object(forInfoDictionaryKey:)`. Without the CLI, mint the key at
minimoji.com/developers/keys.

Signed in, `npx minimoji generate "red curls" --name kai` keeps the avatar in
the account's library: `npx minimoji avatars` lists it on any machine, and
`npx minimoji avatars get kai` prints its `avatarKey` for the app to show.
`npx minimoji edit kai "make the hair blue"` (or `--photo me.jpg`) changes
it: the name follows the edit to a new `avatarKey` (the first line it
prints; `--json` gives `avatarKey` and `previousKey`), and `--as kai-blue`
keeps the edit as a new entry instead.
An app showing a hard-coded key keeps the old look until you update the key.

`npx minimoji voice kai 21m00Tcm4TlvDq8ikWAM` gives a library avatar an
ElevenLabs voice (`--effect robot` for D.A.S.H.; `--list` shows your voices),
and `npx minimoji say kai "[excited] Hi, I'm Billie"` makes the line, one
ElevenLabs call on the developer's own key (`ELEVENLABS_API_KEY`, which is
never sent to Minimoji): `minimoji-lines/hi-i-m-billie.json` plus a `.wav`.
That JSON is a prebuilt line, played with `host.say(try SpeechLine(json: data), audio: wavURL)`. Never hand-roll TTS timestamps
into a line: `say` already ran `buildLine` on them.

- A **publishable key** (`mk_pub_…`, from minimoji.com/developers) lives in
  the app: it may bake heads, cut editor pieces, generate avatars and pick
  moods.
- A **secret key** never ships in the app. Saving an avatar (`POST
  /avatars`) is your backend's call, with the secret key.
- The base URL is the deployment's **`.convex.site`** origin (not
  `.convex.cloud`).

```swift
import MinimojiMetal
import MinimojiService

let service = AvatarService(base: URL(string: "https://<deployment>.convex.site")!, key: "mk_pub_…")
```

Make one service for the app and pass it everywhere.

## 3. Build on the device (`MinimojiEngine`)

Attach the engine once, from a long-lived place, and the editor's taps and
proposals build on the phone instead of waiting for the server. Fill in your
origin and key in `loggedAvatar`; hand the editor `editorService()`'s answer
and show a `ProgressView` until it comes (at most about 3 s):

```swift
import MinimojiEditorUI   // builder() is the editor's
import MinimojiEngine
import MinimojiService

enum Service {
  static let loggedAvatar: AvatarService? = AvatarService(base: URL(string: "https://<deployment>.convex.site")!, key: "mk_pub_…")
  private static let baker = LocalBaker()

  /// the service to hand the editor: with the device builder when the service
  /// bakes the same version (or has not answered in 3 s), else the server path
  static func editorService() async -> AvatarService? {
    guard let remote = loggedAvatar else { return nil }
    return await baker.attachIf(capabilities: remote)
  }
}

// in the view that shows the editor
@State private var editorService: AvatarService?
// …
.task { editorService = await Service.editorService() }
```

Rules:

- **Attach only on a matching bake version** (`capabilities().bakeVersion
  == LocalBaker.bakeVersion`); a mismatch means the device would preview
  heads the service bakes differently. **The 3 s rule**: if
  `capabilities()` has not answered within 3 s (or failed), attach anyway.
  `attachIf(capabilities:)` runs both; do not reimplement them.
- `builder()` throws on a stale bundle; `attachIf` then answers the
  service without a builder (the server path).
- Keep one `LocalBaker` for the app's lifetime (its engine load is about
  half a second, done in the background on attach).
- Still on the server with a builder attached: saving, a friend's head by
  key, CDN URLs, the `.png` renders.
- A grid of `.png` stills (a picker, a list of people): add `&frame=face`
  to `<service>/avatars/<key>.png?size=256`, so every face is the same size
  and a tall hat or long hair is clipped at the edge instead of shrinking it.
- **A failed or slow device build is answered by the server**: a throw or
  more than `timeout` (10 s) retries the tap on the server path; three
  failures in a row stop the device until the editor reopens
  (`service.resetBreaker()`). Warm-ups never go to the server. Tune or turn
  it off on the builder (`attachIf(capabilities:configure:)`, `fallback:
  .none` for the old throw); `onLocalFailure` hears each failure.

## 4. Show a head

Run the `await` in a `.task { }` and keep the result in
`@State private var head: HeadDocument?` (`HeadDocument` is in `import
MinimojiKit`); draw the view once it is non-nil:

```swift
// an avatar document (the same JSON the web edits) → a head, baked on first ask anywhere,
// cached on this device by content key from then on
let doc: [String: Any] = ["seed": 4821, "head": "round", "skin": "brown", "hair": ["style": "afro", "color": "ink"]]
let head = try await service.head(for: doc)                 // HeadDocument
MinimojiMetalHeadView(document: head, expression: "happy").frame(width: 96, height: 96)
```

- `MinimojiMetalHeadView` is a head as an ordinary transparent view (lists,
  chat bubbles). `MinimojiHeadView` (RealityKit, `MinimojiKit`) takes the
  same arguments and lives on one `MinimojiStageView` at the window's root.
- Every surface that cannot run a live head (notifications, widgets, the
  iOS 17 fallback) shows the 2D picture of a **saved** avatar:

```swift
AsyncImage(url: service.renderURL(for: saved.avatarKey, size: 256))
```

- Store an **avatar key** against a user, never a document. A friend's head
  comes by their key:

```swift
let theirs = try await service.head(forKey: theirKey)
MinimojiMetalHeadView(document: theirs).frame(width: 96, height: 96)
```

- A head's first `expression` is on in full from frame one (no blend, no
  emote); later changes blend and emote.
- Below 64 pt fetch `detail: .25, lite: true` and run `frameRate:
  .reduced` (34–63 pt) or `.low` (under 34 pt); see the README's size table.
- A status head that mostly waits (a dock, a grid tile, a crew rail) takes
  `rest: true`: no breath or drift, it looks out, draws at `restFrameRate:`
  (15 fps) while idle and at full rate while a face change, cue, talking,
  blink or thinking/working agent state plays. Ten idle resting heads cost
  about a quarter of the CPU and a tenth of the GPU of ten ordinary ones.
- Heads pause themselves when nobody can see them (off window, hidden,
  scrolled away, scene inactive) and resume without a jump; `autoPause:
  false` opts out, `isActive: false` still pauses. Don't add your own
  on-appear/disappear `isActive` toggling just for visibility.
- To turn the head itself toward a finger or the phone's tilt, pass
  `inspectionYaw:` (+ toward the right of the screen) and `inspectionPitch:`
  (+ looks up), radians, on top of the head's own motion: it still talks,
  gestures and glances while turned. Cap them (the Minimoji app uses 0.3 and
  0.18); never rotate the view to fake a turn. Metal only: `MinimojiHeadView`
  (RealityKit) takes neither.
- A small D.A.S.H. you drive with `agentState:` takes `lite: .agent`
  (`AvatarService.Lite`): lite, but it keeps his agent screens (the dots,
  code, check and `!`), which `lite: true` leaves out. About 4.3 MB at
  `detail: .25` (684 KB over the wire) against 3.2 MB plain lite and 6.6 MB
  for the default `.4` full bake: `service.head(for: CharacterSelection(id:
  "agent"), detail: 0.25, lite: .agent)`; `head(forKey:)` and
  `headURL(forKey:)` take it too. A person at `.agent` is the service's
  bake (the device builder makes `.on`/`.off` only).

### Showing a head while it loads

Do not draw your own placeholder: `MinimojiHeadPoster` (in `MinimojiMetal`)
is the head's own loader, the one the website shows. The box is never blank:
a local, soft breathing silhouette draws from the placement estimate immediately,
then cross-fades to the still when it arrives and to the live head with a puff
when it is ready. On a head error the still stays sharp. No Metal view exists until the
head is ready, so a feed of them is cheap. `tint:` colours the silhouette
(default grey; use a contrasting shade of the tile colour). A failed still
leaves the silhouette sharp; `.none` keeps it until the live head arrives.
Reduce Motion swaps both handovers without animation.

```swift
MinimojiHeadPoster(still: .url(service.renderURL(for: avatarKey, size: 256))) {
  try await service.head(forKey: avatarKey)      // your load, your caching
}
.frame(width: 120, height: 120)
```

- `fit: .render` (default) lands the service's picture where the live head
  draws under the same `framing:`; `fit: .contain` for a still of your own
  (`.url` of a bundled file or `.image(cgImage)`, any shape, never
  stretched), `.none` for no still. Until the head loads, `.render` places
  the still from a typical head's estimate; pass `placementDocument:` (the
  document from an earlier load) and it is exact from the start. Long
  hair under `.face` misses the estimate by up to a third: pass it for those.
- **A curated character** (D.A.S.H., an alien, an animal, the penguin, the
  ghost): pass `character: CharacterSelection(id: "agent")` and the still is
  exact on a cold load too (the Kit keeps every catalogue character's
  measures). A still of your own framed your own way: `placementHint:
  HeadPosterPlacement(side:dy:)` (fractions of the view's height) places it
  there throughout.
- `head:` takes your own `MinimojiMetalHeadView(document:…)` (mood, frame
  rate, colours); without it the head is decorative. Bump `reload:` to retry.
- An unsaved species has no service picture: bundle a still or pass `.none`.

### A species: D.A.S.H., an alien, an animal

```swift
let dash = try await service.head(for: CharacterSelection(id: "agent"))    // a fixed guide; bundled? remember(_:for:)
let starter = try await service.head(for: CharacterSelection(id: "dashDealt", seed: installSeed))   // same seed, same face
let cast = try await service.characters()   // ids, names, families, pick axes; SpeciesUnsupported on an old service
```

- The first, uncached bake of a species takes ~15 s on the service; it waits
  `characterBakeTimeout` (45 s), so no timeout to raise. Later loads are cached.
- Asleep at a gentle angle: `presence: .asleep(z: true, roll: FaceLife.asleepGentleRoll)`
  (16°; the Zs upright, the snore kept; no `roll` is today's droop/lie-down);
  the matching still is `<service>/avatars/<key>.png?size=256&face=asleep` (no Zs).
- A head mounted with `presence: .asleep(…)` is asleep on its first frame (no doze-in); only a
  change on screen eases. Don't hold the head still to hide a doze-in.
- Play it like a person: expressions, `HeadCue`, listening, presence,
  `SpeechVoice` / `SingingVoice` through one `AvatarPerformanceInput`. No
  per-species host code; D.A.S.H. draws the mouth on its screen.
- `save(character:)` (backend key) gives a key that `head(forKey:)` and
  `renderURL(for:)` take; `HeadDocument.character` tells a species from a person.
- The editor picks species with `offersSpecies: true` (kind row; `doc` becomes
  `{"character": …}`, `service.save(doc)` saves it, `CharacterSelection(document: doc)`
  reads it back, nil for a person); `colors:` overrides do nothing on one.

### A packed character's colours (recolour by slot)

A creator's packed character (`minimoji characters pack`) loads like any head:
`GLB.decodeHead(data)` (check the file against its manifest `sha256` first). Its file names
which parts wear each colour slot (`doc.meta.custom?.slots`; nil: its colours are fixed).
Recolour live by slot:

```swift
let colors = try ColorOverrides(slots: ["skin": "#9b5de5", "light": "#ffcc00"], in: doc)
MinimojiMetalHeadView(document: doc, colors: colors)
```

It throws `SlotColorError` on an unknown slot or a colour that is not `#rrggbb`; a slot empty on
this look changes nothing; a glow part glows in its new colour. An editor for a character's looks
and colours is the `minimoji-editor` skill (section 5 below is the official Mini avatar editor).

## 5. The editor

```swift
import MinimojiEditorUI

@State var doc: [String: Any] = me.minimojiDoc ?? MinimojiEditorView.starter()
@State var head: HeadDocument?   // the last baked preview, for a Save screen

MinimojiEditorView(service: service, doc: $doc, head: $head)
  .minimojiEditorTheme(MinimojiEditorTheme(page: …, card: …, ink: …, dim: …, accent: …))   // or the default
// on Save: hand `doc` to your backend, which POSTs /avatars with its secret key
```

`me.minimojiDoc` stands for the document you stored for the user; a new user
starts from `MinimojiEditorView.starter()`. The theme line is optional: omit
it for the default look.

With the built-in selfie camera and AI edit:

```swift
MinimojiEditorView(service: service, doc: $doc, head: $head,
                   imports: .kit(camera: true),
                   proposalOpen: $stageBusy)              // true while the camera, the read or a new face owns the stage
```

- `imports: .kit(camera: true)` needs a nonempty
  **`NSCameraUsageDescription`** in your `Info.plist`; without one (or on the
  simulator) the camera button opens the photo library and the pick is the
  send. Voice needs `NSMicrophoneUsageDescription` and
  `NSSpeechRecognitionUsageDescription`; the mic hides without them.
- **Hide your own Cancel/Save while `proposalOpen` is true.** The Kit's Keep,
  Undo, Retake and ✕ are the only exits then.
- The editor fills the space you give it (the stage takes what the parts
  panel doesn't use; the camera takes all of it), so put it in a sheet or a
  screen with no fixed height. `shuffleHeads:` is deprecated and ignored.
- A "replace my avatar" screen starts fresh:

```swift
MinimojiEditorView(service: service, doc: $newDraft, head: $newHead,
                   imports: .kit(camera: true), creatingAvatar: true, creationSource: .selfie)
```

  `.selfie` opens the stage camera on arrival, `.description` the composer
  with the keyboard up. `onReplacement` runs after Keep to persist.
- The editor never saves. Persistence, and the `POST /avatars` through your
  backend, are yours.

**On the Mac** (macOS 15, a SwiftUI/AppKit app; not Catalyst) the same
`MinimojiEditorView` calls work, `creatingAvatar: true` included. Present it
in a `.sheet` with a size floor (`.frame(minWidth: 560, minHeight: 720)`):
a Mac sheet has no detents. What differs:

- **Selfie = a file or a drag-in** (not the Photos picker; drag from Photos
  instead): "Import from selfie…" (and the camera's Choose a File) open a file picker
  for images, and a picture dragged from Finder, Photos or a browser onto the
  stage is sent the same way. A sandboxed host needs
  `com.apple.security.files.user-selected.read-only`.
- **The camera** is the FaceTime camera on the stage, no flip button. It
  needs `NSCameraUsageDescription` and, sandboxed,
  `com.apple.security.device.camera`; without the usage string the camera
  button opens the file picker.
- **Dictation is off**: no mic button, no microphone or speech prompt.
- **No haptics.** `toolsInToolbar` is ignored: the ⋯ menu stays on the stage
  (a Mac sheet has no navigation bar). Bring your own Cancel/Save and hide
  them while `proposalOpen` is true, as on the phone.
- Describe it / describe a change send exactly as on the phone. Attach the
  device engine (`LocalBaker`, JavaScriptCore on the Mac) for instant part
  previews. A runnable sample is `apps/mac-editor-sample` in the Minimoji repo.

### Several heads from one selfie

The Kit editor does this for you: after a selfie with `imports: .kit(...)`,
the likely heads sit in a strip under the stage (best first and on the
stage), a tap shows another, Keep saves the one shown. Pass
`offersSeveralHeads: false` to `MinimojiEditorView` for the one face. The
rest of this section is for an app that runs its own selfie flow.

To let the person pick their head from a few likely reads of one selfie
(curly or wavy, brown or black), ask `generate` for candidates. It is the
same single call and one generation of the day's quota:

```swift
let made = try await service.generate(photo: jpegData, candidates: 4)   // 2–6
for head in made.candidates {      // best first; made.candidates[0].doc is made.doc
  // head.doc: a whole document to bake or open in the editor
  // head.differs: ["hair.style"], the paths it changes from made.doc, for a label
  // head.score: its likelihood among these heads (they sum to 1)
}
```

`made.candidateSource` is `"decisions"` when the alternatives come from the
decision model's runner-ups, `"single"` when the service answered another
way and `made.doc` is the only head (show it alone). A sure read may offer
fewer heads than asked. Bake each `head.doc` as any document (section 3).

### The same editor for your own world (`EditorWorld`)

If your app has avatars with their own parts and their own renderer, give them the same editor instead of building a
second one: the rail of parts, the tiles and the colour dock. Write an `@Observable` class that conforms to
`EditorWorld`, then show `MinimojiWorldEditorView(world:)`:

```swift
@MainActor @Observable final class RobotWorld: EditorWorld {
  var catalog: EditorCatalog?        // EditorCatalog(fields:categories:), from EditorField(path:options:) and EditorCategory
  var picks: [String: JSONish] = [:] // what is picked now, by field path ("antenna": .s("coil"))
  var stage: some View { RobotView(model: model) }           // your head, drawn your way
  func choose(_ value: JSONish, at path: String) -> String? { // apply it, update picks (the ring follows);
    nil                                                      // or return why it was refused (the head says so)
  }
  // optional, with defaults:
  func isPicked(_ value: JSONish, at path: String) -> Bool? { nil }  // for rows where several are on; nil reads picks
  func refusal(_ value: JSONish, at path: String) -> String? { nil } // a reason fades the tile and says why
  func isBusy(category id: String) -> Bool { false }                  // true spins that part's chip
  func thumbnail(path: String, value: JSONish) async -> CGImage? { nil } // asked once a tile: await the drawing; nil shows words
  var canShuffle: Bool { true }                                       // "Shuffle avatar" in the menu calls shuffle()
  func shuffle() { /* change everything at once */ }
}

MinimojiWorldEditorView(world: robots)   // you save: read your own model when the person taps Save
```

The editor only picks. Your world keeps its own rules and draws its own head. Undo, compare, saved looks, AI edit,
the selfie and the moods belong to Minis, so they don't show for a world. Every requirement runs on the main actor.
Use field paths without dots. `MinimojiEditorView` is unchanged.

## 6. Cue a gesture

```swift
@State private var cue: HeadCue? = nil
@State private var cues = 0

MinimojiMetalHeadView(document: head, expression: "happy",
                      cue: cue,
                      onGestureEnd: { gesture, cancelled in /* chain the next one here */ })

// on the moment
cues += 1
cue = HeadCue(.gesture(.doubleTake), generation: cues)   // a named track, any face's
cue = HeadCue(.forMood("laugh"), generation: cues)       // one of laugh's three, never the last one twice
```

- A cue is a **value**: it fires once per distinct `HeadCue`. Bump
  `generation` to play the same gesture again; nil clears.
- `HeadCue(.gesture(.dizzy), generation: cues)` makes the eyes circle as the head
  wobbles, dips and shakes it off in 1.32 seconds. Only an explicit cue plays it.
- The face never changes. One shot only: chain from `onGestureEnd`.
- Under Reduce Motion nothing moves and `onGestureEnd` still comes on the
  next frame, so a chain advances. Do not add your own Reduce Motion check.
- Cueing your own gestures? Pass `emotes: false`: a new `expression` then
  plays no emote of its own (and does not cut your cue short), cues still
  play. Do not pass `performances: false` for that: it silences cues too.
  `bursts: false` drops only the stickers that pop on a mood change.
- A face you set for bookkeeping (a mood lapsing back to neutral, a mute, a
  reset)? Pass `emotes: false` with that `expression` on the same update,
  and `emotes: true` with a face the person picks. It is read per change, so
  the lapse plays no emote; cues still play.
- D.A.S.H.'s screen shows the mood on the whole glass (LEDs, glow and glass
  in the mood's colour; neutral is the theme's own) and its eyes change shape
  for sad, angry and surprised/scared: `expression` drives it, nothing to wire.
  Its CRT look (scanlines and glass brightness following the mood) is
  `crt:` on `MinimojiMetalHeadView` (and its `linePlayer:` init): `0` off,
  `1` (the default), `2` loud. Reduce Motion keeps the scanlines dark. A
  head of skin ignores it. On a `FaceLife` you drive yourself:
  `setScreenCrt(_:)`.
- D.A.S.H. as an agent (bake 19): `agentState:` on `MinimojiMetalHeadView`
  (`AgentState`) makes his screen show what an agent is doing. `.thinking` is
  a wave of three neon dots in his theme's colours; `.working` is code
  flowing up; `.needsYou` is one big glitching neon `!` in place of his face;
  the rest are his face in the state's colour on dark glass: `.waiting` (eyes up, a `…`
  mouth), `.done` (a check that stays), `.errored` (big bold red x x, a small
  round mouth, an RGB glitch), `.unreachable` (the agent's machine cannot be
  reached: the same x x in amber, calm, the head tilting slowly over waiting's
  `…`; an older Kit's `AgentState(id:)` is nil for it), `.asleep` (closed eyes). Each state has its own
  colour; pass your app's with `screenColor: "#ff9f43"` and `screenGlass:`
  (about `0.3` keeps the glass dark, `2.2` floods it). `nil` (the default)
  leaves the screen exactly as it was. A
  string from a server: `AgentState(id: "needs-you")`. On a `FaceLife`:
  `setAgentState(_:color:glass:barColor:)` and `setScreenColor(_:glass:)`.
- Connecting with progress: `agentState: .connecting` plus
  `agentProgress: 0.5` on `MinimojiMetalHeadView` turns D.A.S.H.'s screen into
  a 16 × 8 dot matrix, a mint wave scrolling over a yellow progress bar you
  fill, `0...1` (clamped; it eases to each new value; `nil` shows only a pulse
  at its start). Send discrete steps (0, 0.25, 0.5, 0.75, 1) as your connect
  steps finish; don't draw your own bar under him. `color:` recolours the
  wave, `barColor:` the bar (`FaceLife.setAgentState`); on a `FaceLife`,
  `setAgentProgress(_:)`. Every bake 19 Dash shows it, a `lite: .agent` one
  too; any other head thinks, as for `.thinking`. Reduce Motion holds the
  wave still and the bar still follows the value.
- Agent states on every head: `agentState:` works on every Mini avatar, not
  only D.A.S.H. A head without a screen (a person, an animal, the ghost, the
  penguin) shows the state with its own face and one held sticker beside it,
  in the state's colour (or `screenColor:`): `.thinking` the thinking face and
  a thought bubble; `.working` the happy face typing on a small keyboard in
  front, real code flowing up behind (monospace, syntax-coloured, a line every
  0.35 s, still while it thinks), and every few seconds a look up and aside
  with the bubble; `.needsYou` surprised with one `!` standing behind the head; `.waiting` a glance
  up and a clock in a thought bubble; `.done` a nod and a check behind the head that stays; `.errored` X
  eyes, a head shake every 3 s and a ✕ in a thought bubble; `.unreachable` X eyes held still and a thought
  bubble with dots in its amber; `.asleep` the gentle asleep pose
  with Zs rising beside it. `nil` hands back the neutral face. On a `FaceLife` you draw
  yourself, `agentStickers` is each frame's stickers (`AgentSticker`, in skull
  diameters from the skull's centre). Runtime only: any bake works.
- The code flow follows your surface: `colorScheme: .light | .dark` on
  `MinimojiMetalHeadView` gives the code deeper ink on light and brighter neon
  on dark. `nil` (the default) follows the environment's `colorScheme`; pass
  your own when the surface behind the head differs from the system's (a dark
  card in a light app). Under about 40 pt each line draws as one coloured bar
  per token, since glyphs that small speckle.
- Over a host's beat (a `performance:` source with `beat`), a cue rides over
  the nod and the nod keeps the beat. A singing app leaves `performances`
  on, passes `emotes: false`, and cues a nod or a double take on its moments.
- A recorded line's cue track (`{at, mood}` / `{at, gesture}`) plays
  through `SpeechCueTrack`: `cues(since:through:)` each frame, `held(at:)`
  on a seek.

## 7. Read a mood from text

`service.pickExpression(for:mode:gesture:)` returns the face a line of text
reads as and, with `gesture: true`, a gesture to cue beside it. As the demo
asks:

```swift
guard let pick = try? await service.pickExpression(for: text, mode: .balanced, gesture: true), let mood = pick.expression else { return nil }
```

- **A nil pick changes nothing**: `expression == nil` means keep the face
  the head wears, not "neutral".
- `pick.gesture` is a `HeadGesture?`; cue it with `HeadCue(.gesture(g),
  generation: …)`.
- Debounce: ask on a typing pause or a finished phrase, never per
  keystroke. The service gives up after 3 s (a `504`), the client after
  5 s.
- **Words go to the service; audio never does.** Send text (a status, a
  transcript you made on the device), not recordings.

For a talking line, opt into a starting level with `.auto`, `.fixed(.calm)`
or inclusive `.adaptive` bounds. The SDK applies your policy even if the
service predates acting. Omit it to leave `pick.acting` nil. Give explicit
direction priority and pass the existing track through unchanged.

```swift
let pick = try await service.pickExpression(for: text, mode: .balanced, gesture: true,
                                             acting: .adaptive(min: .calm, max: .natural))
host.say(line, audio: url, acting: authoredLevel ?? pick.acting ?? .natural, actingTrack: track)
```

## 8. Live speech (`MinimojiLive`)

For a call with no transcript, `LiveVisemes` guesses a mouth shape from the
PCM you already play, on the device, and a per-head `SpeechVoice` eases it:

```swift
import MinimojiLive

let visemes = LiveVisemes(sampleRate: 48_000)        // one per voice (per participant), kept

// wherever your voice SDK hands you a remote track's PCM (mono Float32), on its own queue:
func render(pcm: UnsafeBufferPointer<Float>) {
  visemes.process(pcm, at: CACurrentMediaTime())     // the time the buffer ARRIVED is all it needs
}

// in each head's performance source, on the main actor:
func performanceSnapshot(at hostTime: TimeInterval) -> AvatarPerformanceSnapshot {
  let dt = hostTime - lastTime; lastTime = hostTime        // your own frame step
  let (viseme, level) = visemes.now(at: hostTime)    // a pure read: every head of this voice gets the same answer
  return AvatarPerformanceSnapshot(mouth: voice.sample(dt: dt, viseme: viseme, level: level), voiceLevel: viseme == nil ? nil : level)
}
```

- Fed speech is all it takes: the mouth articulates (lips meet on
  `.shut`), the head breathes in the phrase gaps, and natural talk glances
  aside, follows pitch and nods at phrase ends. All on by default, no host
  code; the views have no switch for them (the opt-outs and
  `FaceLife.inhale(length:lead:)` are on a `FaceLife` you drive yourself).
  `SpeechVoice(articulate: false)` / `LiveVisemes(…, articulate: false)`
  bring back the pre-9.40 mouth.
- **Look-ahead** (voice chat): delay the voice's playout by 100 ms on your
  side and say so: `LiveVisemes(sampleRate: 48_000, lookAhead: 0.1)` (or set
  `visemes.lookAhead` any time). The shapes then lead the sound by 70 ms and
  the lips meet on m, b and p before they are heard. 100 ms is inaudible in
  a voice note and barely so in chat. Not where the speaker hears
  themselves (their own mic, a karaoke monitor): there it is only lag. It
  adds to `playoutOffset`. Without it a closure shows as the voice comes
  back (a dip only counts once the level recovers, so fading vowels never
  shut the mouth).
- Pitch is off by default (it costs CPU). With `LiveVisemes(sampleRate:
  48_000, pitch: true)`, read `let (viseme, level, pitch) =
  visemes.voice(at: hostTime)` and pass `voice.sample(dt:viseme:level:pitch:)`,
  so natural talk's brows follow it.
- A head that hears someone else: feed `heardVoice: HeardVoice(level:pitch:look:)`
  in its snapshot every frame (`level: 0` through pauses, `nil` on the
  speaking head); a feed 300 ms stale releases.
- The performance source is an `@MainActor` class conforming to
  `AvatarPerformanceInput`, held once per head and passed as
  `performance:` with `talking: true`.
- **Always feed a shape** while the voice plays: through silences hand
  `SpeechVoice` `.rest`, and `nil` only once the voice ends, or the head's
  own talk jaw takes over.
- One `LiveVisemes` per voice (any number of heads read it), one
  `SpeechVoice` per head. A gap in arrivals (DTX, a mute) re-anchors by
  itself; call `reset()` when the voice behind it changes.
- `LiveVisemes` opens no microphone and no audio session, and records or
  sends nothing (only `MinimojiLinePlayer` sets `.ambient`, and you can opt
  out).
- **The speaker's own mic: use `LiveMic`, never a tap of your own.** An
  input tap hands over ~100 ms at a time and the mouth trails the words;
  `LiveMic` feeds it 10 ms pieces off a sink with voice processing on, the
  Minimoji app's pipeline, on iPhone and Mac:

  ```swift
  @StateObject private var mic = LiveMic()
  // ask first (AVAudioApplication.requestRecordPermission): start throws .permissionMissing, it never prompts
  try mic.start()                                   // LiveMic.Options(voiceProcessing:visemes:lookAhead:pitch:)
  MinimojiMetalHeadView(document: head, talking: mic.isOn, performance: mic.voice)
  mic.onBuffer = { request.append($0) }             // a transcriber gets the tap's whole buffers (audio thread)
  mic.stop()                                        // safe idle and after any failure
  ```

  `input` says whether voice processing or the raw fallback opened; on iOS
  it takes the `AVAudioSession` while on and stops when a call takes it.
- Events ride the same snapshot as counters, never flags: bump
  `blinkSequence` for a blink, `dropSequence` for the listening drop (a
  bigger nod and a burst of notes: a pluck, a beat drop). Each fires once
  per change and is never replayed after a stop; a drop needs the view's
  `listening:` set, or it does nothing.

### Mouth a streaming reply (`TextMouth`, no audio)

An agent's reply that arrives as silent text: the head mouths the words as they
stream in, paced like speech. Not a `SpeechLine`: a line is a finished clip with
a duration, and a stream has neither. On the device, with no key and no network.

```swift
import MinimojiLive
import MinimojiMetal

let reply = TextMouthSource()        // one per head, kept; TextMouthSource(lag: 1) to trail the text less

for try await token in stream { reply.append(token) }
reply.finish()

// the head: `reply` is an AvatarPerformanceInput. The head's player holds it weakly, so keep it
MinimojiMetalHeadView(document: head, expression: "happy", performance: reply)
```

Or hold the pacer yourself, on your own frame step (`var mouth = TextMouth()`, or `TextMouth(lag:)`, with `import MinimojiKit` for the snapshot):
`if let m = mouth.sample(dt: dt) { AvatarPerformanceSnapshot(mouth: m.mouth, voiceLevel: m.level) }`.

- **The pace is its own.** About 15 characters a second, up to 1.5x when
  behind. More than `lag` behind the newest text it skips forward, at a word
  boundary where there is one, to about 3/4 of `lag` behind; the last phrase is
  still mouthed. After `finish()` the same rules run, then the mouth closes (`sample`
  is nil, the snapshot inactive); `cancel()` closes it at once. Text after that
  starts a new reply. Do not pass `talking: true`: the source feeds the mouth,
  and when it stops the mouth should rest, not take up the head's own talk jaw.
  Its clock is the head reading it, so with no head on screen it does not run.
- **`lag` is your call:** `TextMouthSource(lag:)` / `TextMouth(lag:)`, in
  seconds, default 1.5 (`TextMouth.defaultLag`; sized for a chat reply streaming
  at 10+ words a second: the mouth stays within a phrase of the text and closes
  about 1.2 s after `finish()`). It trades closeness for letters: a smaller lag
  follows the text closer and skips more of it; a larger one mouths more and
  trails further (4 is the pacing Kit 9.67 shipped with). It hurries from 3/8 of it.
  It must be finite and above 0 (a precondition).
- **Tokens can split anything:** a word or a two-letter rule. The last letter of
  a chunk waits for the next one.
- **Send what you want mouthed.** It does not strip markdown or code; symbols
  take no time. Filter first.
- **Faces stay yours:** `expression` and `listening` compose with it as with a
  line. It reads no mood from the text. It hands over a mouth and its loudness,
  so the head's own blinks go on. `look:` and `mouth:` on the view are ignored
  while a source is installed, even an idle one (`isSpeaking` is not
  observable), so steer the eyes through the source: `reply.look = SIMD2(x, y)`
  (−1…1, + x to the head's right, + y up) rides in every snapshot, idle or
  speaking; `nil` (the default) is the head's own gaze, glancing about.
- **Reduce Motion** is a line's rule: the mouth still moves, the head's natural
  motion stops. Add no check of your own.
- **A caption that keeps up:** `spoken` counts Unicode scalars, so
  `String(String.UnicodeScalarView(text.unicodeScalars.prefix(reply.spoken)))`.
  It jumps forward over a skip. Nothing in `MinimojiCaptions` follows it.

### Say a line: one call (`MinimojiLinePlayer`)

**Hand the player the audio.** `host.say(audioFile: url, transcript: …)`
makes the head lip-sync to it, emote and caption it, with no line building
and no lip-sync code in your app. The player builds the line on the device
with `SpeechLine.build`, off the main actor (no upload), caches it per file
and plays it. `MinimojiCaptions` shows its words. The line player arrived in
Kit 9.44.0; plain audio comes in 9.46.0 (see
RELEASE_NOTES.md for the tag). The views need iOS 18 / macOS 15.

```swift
import SwiftUI
import MinimojiKit
import MinimojiMetal

@available(iOS 18, macOS 15, *)
struct DashSaysHey: View {
  let head: HeadDocument
  let audio: URL                             // any file AVFoundation reads: m4a, mp3, wav, caf
  @StateObject private var host = MinimojiLinePlayer()   // made once: the view struct is rebuilt, the player is not

  var body: some View {
    VStack {
      Button { host.say(audioFile: audio, transcript: "Hey! I am D.A.S.H.", mood: "happy") } label: {
        MinimojiMetalHeadView(document: head, linePlayer: host, framing: .face)
      }
      .accessibilityLabel("Replay")
      MinimojiCaptions(player: host)
    }
    .task { _ = try? await host.prepare(audioFile: audio, transcript: "Hey! I am D.A.S.H.", mood: "happy") }   // the tap then starts at once
  }
}
```

- **No audio, only words? Say the text** (`MinimojiLive`):
  `SpeechLine.say(text:voice:service:key:)` has Minimoji's `POST /lines/say`
  speak it on its own ElevenLabs voice and returns the line built on that
  audio (the letters timed on it) and the WAV, downloaded to a file:

  ```swift
  let said = try await SpeechLine.say(text: "[happy] Hi, I'm D.A.S.H.!", voice: "dash", service: site, key: "mk_pub_…")
  host.say(said.line, audio: said.audioFile)
  ```

  `voice` is a name from `GET /lines/voices` (`dash`, `person`, `alien`,
  `penguin`, `ghost`…) or a voice id (`effect: "robot"` for D.A.S.H.'s
  sound): on Minimoji's voice only the catalogue's ids, any id with your own
  key. A text past about 60 s of speech (~900 characters) is refused before
  anything is spent; a key has
  5,000 characters a UTC day on Minimoji's voice, a repeat of the same line
  costs none (`said.cached`), past it `.refused(status: 429, …)` with the
  reset. `elevenLabsKey:` speaks on your own ElevenLabs account instead (the
  `ElevenLabs-Key` header, never stored): no character quota, the minute
  limit stays. Audio you process afterwards no longer matches the letters:
  build that clip with `SpeechLine.build(audioFile:text:transcribe: .server(…))`
  (`POST /lines` aligns the text on the final clip).
- **Words, a transcript or neither:** `words:` as
  `[SpeechLine.Word(text:start:end:)]` (your TTS provider's timestamps or
  on-device dictation) give phrase captions and word cues, such as a nod on
  "yes". `transcript:` gives one caption over the voiced part. Samples in
  memory go through `say(pcm:sampleRate:…)` instead, which is not cached.
- **A reply that streams (play it as it arrives):** `let stream = host.stream(mood: "happy")`
  returns a `LineStream`; `stream.append(pcm: piece, sampleRate: 24_000, letters: lettersItTimed)`
  as each piece of audio lands (the first starts the sound, pieces join with
  no gap), `stream.append(pcm: [], sampleRate: 24_000, words: words)` when
  words come after their sound, then `stream.finish()` (the line ends,
  `.ended`, when its sound has played) or `stream.cancel()`. Times are
  seconds from the stream's first sample: offset each sentence's own times
  by the sound before it. The mouth is the one `say(pcm:…)` would build of
  the whole clip, letters sent with their own piece or ahead of it (letters
  that only start mid-stream shape the frames from there on). If pieces stop coming, the mouth rests and the line waits
  `timeout:` seconds (10 by default), then ends `.stopped`. Works with
  `audioSession: .leaveAlone` while a mic records (`.playAndRecord`).
  Captions, cues, `pause()` and `onEnd` behave as for any line.
- **Recorded dialogue with Rhubarb timing.** Decode the recording’s
  `mouthCues` array as `[SpeechLine.MouthCue]` and use
  `let timed = try line.withMouthCues(mouthCues)`. The cues start at zero,
  in seconds, and must cover that take. This preserves captions and acting
  cues. Live speech and generated speech blend mouth shapes automatically.
- **Pass your TTS alignment and the lips land on the letters:** `letters:`
  shapes the mouth from the words instead of guessing from the sound, so the
  lips meet on m, b and p and only there, and a vowel never snaps shut.
  `host.say(audioFile: url, words: words, letters: SpeechLine.letters(characters: a.characters, starts: a.starts, ends: a.ends))`
  takes ElevenLabs' character alignment as it comes;
  `SpeechLine.letters(spreading: words)` spreads word timings (on-device
  dictation) into letters. Without letters the mouth is guessed from the
  audio, as before.
- **Any voice, not only ElevenLabs.** Every provider's timings become
  `[SpeechLine.Word]` (seconds) with a reader, then
  `letters: SpeechLine.letters(spreading: words)`:

  | Provider | What it gives | Reader |
  |---|---|---|
  | ElevenLabs with-timestamps | characters + start/end arrays | `SpeechLine.letters(characters:starts:ends:)`; `SpeechLine.words(characters:starts:ends:)` for the words |
  | ms words you stored | `{ text, startMs, durationMs }` | `SpeechLine.words(ms: [SpeechLine.MsWord])` |
  | Azure Speech | WordBoundary: `text`, `audioOffset` + `duration` in 100 ns ticks | `SpeechLine.words(azure: [SpeechLine.AzureWord])` (punctuation boundaries skipped) |
  | Amazon Polly | speech marks, JSON lines `{ time (ms), type: "word", value }` | `try SpeechLine.words(polly: jsonLines, duration: clipSeconds)` (or `[SpeechLine.PollyMark]`; a cut-off line throws) |
  | Cartesia | `word_timestamps: { words, start, end }` (seconds) | `SpeechLine.words(cartesia: SpeechLine.CartesiaTimestamps(…))` |
  | Dictation, Scribe | words only | `SpeechLine.letters(spreading: words)` |
  | OpenAI TTS, any voice with no timings, a human take | nothing | `SpeechLine.build(audioFile: clip, text: "what it says", transcribe: .server(…))`: the service aligns the text to the audio |

  The readers are the web SDK's, held to the same fixtures. Spread letters
  are an estimate; a provider's characters, or the service's alignment, are
  exact.
- **Clips you already have, in a batch:** `npx minimoji lines ./Voice --texts lines.json --timings`
  sends each clip (`.wav`, or `.mp3`/`.m4a` with ffmpeg) with its text to
  `POST /lines` on your Minimoji key and writes `<name>.json` (a line:
  `SpeechLine(json:)`) beside it; `--timings` adds `<name>.timings.json`
  (`{ transcript, words, letters, alignedTo, loss }`, seconds) for an app that
  keeps its own line format. The text comes from `--text`, `--texts`
  (`{ "<name>": "text" }` or `{ "<name>": { text } }`) or a `<name>.txt`
  beside the clip; a clip with none is transcribed. `--dry-run` sends
  nothing. Each clip is one of the key's 200 lines a day, at most 30 s.
- **A voice note with no transcript** (a recording a person made): build
  the line with what the phone hears in it, then say it. The words give
  phrase captions and word cues:

  ```swift
  import MinimojiLive
  let line = try await SpeechLine.build(audioFile: note, transcribe: .onDevice)
  host.say(line, audio: note)
  ```

  `.onDevice` is Apple's recognizer, on-device only: the audio never leaves
  the phone (private). Add `NSSpeechRecognitionUsageDescription` to the
  app's Info.plist; the person is asked once. It throws
  `TranscriptionError.notAuthorized` on a no and `.unavailable` where the
  language has no on-device model; then use
  `.server(service: siteURL, key: "mk_pub_…")`, Minimoji's `POST /lines` (the
  web SDK's path): the audio is sent to Minimoji and to ElevenLabs for
  transcription and is not stored, at most 30 s, 200 a day per key. The Kit
  reads any file AVFoundation does and sends it as a 16 kHz WAV (the route
  takes WAV only).
  **Know what it says?** `SpeechLine.build(audioFile: clip, text: "Hi, I'm Mini!", transcribe: .server(…))`
  sends the text too: the service force-aligns that script to the audio
  instead of transcribing it, so the lips follow the words as written
  (`transcription(…).alignedTo == "text"`; a high `loss` means text and
  audio disagree). `.onDevice` and `.custom` ignore `text`, and a text with no words outside its `[tags]`, or over 2,000 characters, is transcribed as before.
  `.custom { url in … }` takes your own speech service.
- **Not prepared?** `say` still works. The line starts once it has been
  built (a 10 s clip takes a fraction of a second). `preparing` is true until
  then, and the head stays as it is.
- **A clip that can't be built** (unreadable, empty, over 60 s) never plays
  and never hangs. The say ends `.stopped`, and `lastFailure` (cleared by
  the next say) and `onFailure` give the reason. `EndReason` still has only
  `.ended` and `.stopped`.
- **A prebuilt line** (`SpeechLine(json:)`, the same JSON the website plays)
  is the fast path: `host.say(line, audio: url)`.
- **The head view takes the player** (`linePlayer:`): the mouth on the
  audio's clock, the line's strong mood cues as emotes, quiet ones (k under
  0.35) as a face change only, gestures as cues. The view's own emotes are
  off while it speaks, so the line's cues are the only ones.
- **Never hangs.** No audio, an `AVAudioPlayer` that can't be made or won't
  play, a sound that stops short, or a clock that stalls (1.5 s; 4 s before
  it first moves): the line carries on a silent clock, and the mouth and
  captions still run and end. Audio errors are logged.
- **The newest `say` wins** (a generation token): it cuts the line before
  it, and the old one's callbacks do nothing. `stop()` ends a line;
  `await host.speak(audioFile:…)` (or `speak(line, audio:)`) returns `.ended` or `.stopped`, and
  cancelling its task stops the line. Never stop on `onDisappear`, which
  can fire after the next screen's `onAppear` and cut off its line.
- **Pause and resume**: `host.pause()` holds the line where it is — the
  sound, the mouth (held at that sample), the captions and the face; no cue
  fires and the stall guard sleeps. `host.resume()` carries on from the
  same time (`host.paused` says which). A pause is not an end: `speak`
  keeps waiting. A new `say` or `stop()` clears it. A tap-to-pause:
  `.onTapGesture { host.paused ? host.resume() : host.pause() }`. A tap
  while a plain-audio say still builds does nothing (the line then plays).
- **Audio session `.ambient` by default**: it mixes, respects the silent
  switch, and never ducks or interrupts the person's own audio.
  `MinimojiLinePlayer(audioSession: .leaveAlone)` keeps your session.
- **How big it acts**: `host.say(line, audio: url, acting: .calm, actingTrack: [.init(at: 1.2, acting: .big)])`
  (also on `say(audioFile:)`, `say(pcm:)` and `speak`). `.calm` is smaller
  nods and tilts and no stickers, for a quiet update; `.big` is larger, for a
  launch; the track changes it at a time on the recording. It is that say's
  alone (the next is `.natural`), and the mouth, captions and cues are the
  same at every level. A track alone still needs `acting:` (pass `.natural`).
- **Captions** (`MinimojiCaptions(player:)` observes the player itself):
  phrases by default — at most four words, broken after punctuation, the
  word being said lit and staying lit through the pause after it; the first
  phrase shows before the voice starts and the last stays a second after it
  ends; a new phrase pushes up. `style: .window` is Kit 9.44's sliding window
  (about 7 words / 40 characters), to pin the old look. Reduce Motion shows
  the whole line at once: give a subtitle slot `maxLines: 1` or `height:`
  and a long line shrinks to fit, then truncates. VoiceOver announces each
  line once, and the moving words are hidden from it. They must survive
  large Dynamic Type (shrink a headline beside the head instead).
  `highlight: .pink` draws the word being said in that colour at full
  opacity (the web captions' `data-lit` accent); without it the lit word
  is only the opaque one.
- **Building a line yourself**, offline (to store or send it):
  `try SpeechLine.build(audioFile: url, words: words, letters: letters, mood: "happy")`
  (`MinimojiLive`), with `words` as `[SpeechLine.Word(text:start:end:)]`
  from your TTS provider's timestamps or on-device dictation, and `letters`
  (optional) as above. Without
  words, pass `transcript:` for one caption, or neither. It matches the
  website's builder; a 10 s line takes a fraction of a second. Never derive
  mouth shapes from letters.
- **`mood:` sets the opening face quietly** (no emote burst at the line's
  start). **Audio tags** in the words or transcript (ElevenLabs'
  `[excited]`, `[curious]`, `[whispers]`…) leave the captions and become
  quiet face changes at their word (`SpeechLine.tagMoods`); `[laughs]` plays
  the laugh. Pass the provider's words as they come.

#### Directing the line: your own cues, a look, stage directions

A script can time the head to its words. `SpeechLine.build(…, cues:)` takes
your cues (`SpeechLine.AuthoredCue`), merged with the derived ones; `at` is
`.seconds(3.2)`, `.word(7)` (an index into the timed words, from 0) or
`.text("card", nth: 0)`. The line keeps seconds; a word the line does not
say throws `BuildError.cueWord`.

```swift
let line = try SpeechLine.build(audioFile: url, words: words, letters: letters, cues: [
  .init(at: .word(7), .gesture(.knowingNod)),
  .init(at: .seconds(3.2), .look(.point(x: 0.6, y: -0.2), hold: 2)),
  .init(at: .text("card"), .look(.away)),
])
host.say(line, audio: url)
```

| `AuthoredCue.Kind` / `SpeechCue` | does |
| --- | --- |
| `.mood(_, intensity:)` | a face (under 0.35: quietly, no emote) |
| `.gesture(_)` | one authored track (`HeadGesture`) |
| `.nod` / `.shake` | the face's own nod / shake (`knowing-nod` / `head-shake` on a neutral face) |
| `.brow(up:intensity:)` | a brow accent (shows nothing yet) |
| `.look(_, hold:)` | eyes on `.point(x:y:)` (−1…1, + right / up), `.away` (aside, alternating sides) or `.viewer`, for `hold` s (1.2 by default), then the head's own gaze |

Tags in the words or transcript do the same with no code and leave the
captions: `[nod]` `[shake]` `[brow]` `[brow down]` `[look away]`
`[look back]` `[smile]`. An authored gesture, brow or look within 0.6 s of a
derived one replaces it. `MinimojiLinePlayer` publishes the held look
(`look`) and hands it to the head in its performance snapshot.

**No line at all (a game's NPC, a party host):** `CuePlayer(cues)` plays
`SpeechCue`s (seconds from its start) on a head's `FaceLife` as your clock
crosses them: call `advance(to: elapsed, on: life)` each frame (false once
everything played and a look let go), `stop(on:)` to let go.

### A host that talks (onboarding, tours)

A character that says one line per screen: `MinimojiLinePlayer` plus a
few rules. For a whole onboarding the character presents (a pager, a voiced
line each, steps that wait for the app's own view), see the
`minimoji-presenter` skill's SwiftUI recipe.

- **One line per screen.** Start it on appear after a 250–500 ms lead-in;
  tapping the head replays it. Pick lines at random, never the same one
  twice in a row.
- **Load the host early** (a character bake is about 5 MB). Show
  `MinimojiHeadPoster` until it is ready: it retries a failed load while on
  screen (2 s, doubling to 30 s), and `session: true` keeps the loaded head
  for the session so it is live at once when it comes back.
- Hide off-screen duplicate heads from VoiceOver.
- Under `.face` framing a character like D.A.S.H. reads about 10% larger
  than a person's head in the same frame. Give its poster `character:` so
  the still lands exactly on it.
- **Never break the host.** A missing clip, a line that won't decode, an
  audio error: fall back to the still head or the silent clock (`say(line,
  audio: nil)` still moves the mouth and captions), log it under one
  category, and never block the screen on it. The player already never hangs.
- **Own long-lived things in a reference object made once** (`@StateObject`,
  or your screen's model): the player, a tilt or motion source, the loaded
  head. Not in a SwiftUI view struct, which is rebuilt every update. Decode
  each line's JSON once per process and keep it.
- **Post-processing the provider's audio** (a robot filter, a pitch shift)
  must keep the exact duration: pad or trim back to the raw recording's
  sample count, or every word timing drifts against the mouth and captions.
- **VoiceOver** hears the line once (`MinimojiCaptions` announces it) and
  never the captions word by word. Skipping the audio under VoiceOver, so
  the voice doesn't talk over the screen reader, is an option, not the rule
  (`UIAccessibility.isVoiceOverRunning`).

#### A host on a sign-in screen (before auth)

No key, no network: bundle the character's GLB (its bake, fetched from the
service once at build time and added to your app), its lines and their
audio, and draw it with `MinimojiMetalHeadView`. Nothing here calls
`AvatarService`.

```swift
@MainActor final class SignInHost: ObservableObject {   // made once, owned by the screen
  let player = MinimojiLinePlayer(restingExpression: "happy")
  private(set) var head: HeadDocument?
  private(set) var hello: SpeechLine?
  init() {
    // decoded once; a missing or bad file leaves the screen without a host, never broken
    head = Bundle.main.url(forResource: "agent", withExtension: "glb")
      .flatMap { try? GLB.decodeHead(Data(contentsOf: $0)) }
    hello = Bundle.main.url(forResource: "hello", withExtension: "line.json")
      .flatMap { try? SpeechLine(json: Data(contentsOf: $0)) }
  }
}

@available(iOS 18, macOS 15, *)
struct SignInScreen: View {
  @StateObject private var host = SignInHost()
  var body: some View {
    VStack {
      if let head = host.head {
        MinimojiMetalHeadView(document: head, linePlayer: host.player, framing: .face).frame(height: 200)
        MinimojiCaptions(player: host.player, maxLines: 1)
      }
      // … the sign-in form, never waiting on the host
    }
    .task {
      guard let line = host.hello else { return }
      try? await Task.sleep(for: .milliseconds(350))
      _ = await host.player.speak(line, audio: Bundle.main.url(forResource: "hello", withExtension: "m4a"))   // nil: the silent clock
    }
  }
}
```

```swift
@available(iOS 18, macOS 15, *)
struct OnboardingHost: View {
  let head: HeadDocument
  let line: SpeechLine
  let audio: URL
  @StateObject private var host = MinimojiLinePlayer(restingExpression: "happy")

  var body: some View {
    VStack {
      Button { host.say(line, audio: audio) } label: {
        MinimojiMetalHeadView(document: head, linePlayer: host, framing: .face)
      }
      .accessibilityLabel("Replay")
      MinimojiCaptions(player: host)
    }
    .task {                                    // cancelled with the view; the generation token guards the rest
      try? await Task.sleep(for: .milliseconds(350))
      _ = await host.speak(line, audio: audio)
    }
  }
}
```

## 9. Saving

```swift
// store a KEY against a user, not a document: the same document is always the same key.
// Host-provided backend client (not a MinimojiKit API): your backend authenticates
// the user and calls POST /avatars with its secret key. Never embed that key in iOS.
let saved = try await yourBackend.saveAvatar(doc)           // response includes avatarKey, glb, png, json
```

The response's `avatarKey` is what you store; `renderURL(for:size:)` and
`head(forKey:)` take it.

### Upgrade an old document before you save it

The editor writes v3 documents (`"v": 3`). If your backend refuses a write
below the stored version (a no-downgrade guard), a v1 document coming in, such
as a "replace avatar" pick or `MinimojiEditorView.starter()`, has to be
upgraded first. Never hand-stamp `"v": 3`: v2+ dropped some v1 rules and
redraws a few parts, so a restamped head can change. Upgrade it:

```swift
import MinimojiEditor

// Bunch's case: the user is replacing a v3 head with a v1 starter
let up = MinimojiDocument.upgraded(MinimojiEditorView.starter())
let doc = up.doc                        // "v": 3, draws the head the v1 document drew
// up.effects  the rules whose fallbacks were written in (a beard v1 hid on blonde hair)
// up.changes  parts v3 draws a little differently, see below; usually empty
// up.upgraded false when it came back as given (already v3, or a version this Kit does not know)
try await yourBackend.saveAvatar(doc)   // passes "never below the stored version"
```

- **Same head, written out.** The upgrade writes in whatever the old version
  decided implicitly: each rule fallback it applied (`effects`), the ink of a
  v1 brow on a bald or beanie-covered head (`brow.color: "#100d12"`), and
  v1 freckles under a mole or plaster turned off (v1 never drew them).
  Everything else stays as sparse as it came.
- **`changes`: what cannot stay exact.** v2 redrew freckles (larger, in a
  skin-based colour) and facial hair (its own beard finish). A v1 head with
  either still upgrades and lists `freckles` / `facialHair`; no field asks
  for the old drawing. Show nothing, or let the person see the new head
  before saving.
- A v3 document comes back unchanged (`upgraded == false`); so does an
  unknown version (`"v": 4`). It never throws and never downgrades.
- The web twin is `upgradeAvatar(doc)` in `@minimoji/react`: the same answer
  for the same document (both are tested against one fixture).

### Use my Minimoji: a person's own avatar

A person with a Minimoji account (minimoji.com/me) can bring their avatar
to your app. You never send an email: they pick one on minimoji.com (an
`ASWebAuthenticationSession`, so an existing minimoji.com sign-in is one tap)
and your app gets that pick. The host's three lines:

```swift
import MinimojiService

// 1. show the button (iOS 18; `service.connect(from: window)` is the same flow on 17)
MinimojiConnectButton(service: service) { connected in
  user.minimoji = connected              // 2. store { grantId, avatarKey } against your user
}
// 3. on launch, follow their edits and re-picks; nil means they disconnected your app
user.minimoji = try await service.refresh(user.minimoji!.grantId)
```

- One live grant per app and person: connecting again (another device, or the person reconnecting) replaces the grant, and the old id answers 410 (`refresh` returns nil). Re-read the grant you stored before clearing it; another device may have saved a new one.
- `service.key` is your app's publishable key; its label (set at
  minimoji.com/developers/keys) is the app name the person sees.
- Show the head with `head(forKey: connected.avatarKey)` or
  `renderURL(for:size:)`.
- **A private character as their avatar.** The person can pick one of their
  own private characters for your app at minimoji.com/me. `refresh` then
  answers `connected.character` (`ConnectedCharacter`: `id`, `name`,
  `revision`, `bakeVersion`, `speech`, `sha256`), and `avatarKey` stays their
  Mini avatar. Show the character, and go back to `head(forKey:)` when it is
  nil again (they switched back):
  ```swift
  let head = if let c = connected.character,
    let worn = try await service.characterHead(forGrant: connected.grantId, expected: c.sha256) { worn }
    else { try await service.head(forKey: connected.avatarKey) }
  ```
  The file is private: it comes from the grant with your key, never from a
  public URL, and the Kit keeps it in memory only. Reload when `sha256`
  changes. Nil from `characterHead` means it is no longer worn (switched back,
  archived, deleted). A masked character (`speech == "indicator"`) talks with
  sound arcs on its own. A Kit older than this one keeps showing the Mini
  avatar, and /me tells the person so.
- An avatar your server saved with `POST /avatars`:
  `service.addToLibrary(grantId, avatarKey:)` puts it in their library and
  picks it for your app (`.service` with a 403's words if they said no).

### Their status, beside their head

What a person types or says on the Minimoji app's you screen (or sets with
`minimoji status`) is their avatar's status, and it comes with the grant:
`refresh` answers `connected.status` (`GrantStatus`: `text`, `mood`,
`gesture`, a `HeadGesture` raw value, `setDate`), nil when there is none. The mood was read once, on
the service, when they set it: rest the head in it, never read it again.

```swift
// on foreground, and every 30 s while the status is on screen
user.minimoji = try await service.refresh(user.minimoji!.grantId)

ZStack(alignment: .topTrailing) {
  MinimojiMetalHeadView(document: head, expression: user.minimoji?.status?.mood ?? "neutral").frame(width: 96, height: 96)
  if let status = user.minimoji?.status {
    MinimojiStatusBubble(text: status.text, size: 14)   // 11 in a list, 22 on a hero
      .offset(x: 40, y: -8)                              // the tail leans down-left, at the head
  }
}
```

- `MinimojiStatusBubble(text:size:tail:)` (in `MinimojiKit`) is Bunch's
  bubble: cream, at most two lines, the tail off the bottom-left corner
  (`tail: .trailing` mirrors it, `.none` drops it). Lilita One when your app
  registers it, else a rounded bold system face. `MinimojiStatusBubbleShape`
  is the shape alone, for your own styling.
- Per avatar, not per person: the status is the worn avatar's, so a re-pick
  brings that avatar's line. Up to 140 characters; `setDate` gives "2h ago".
- No push: poll `refresh`. A cleared status is `status == nil`.


A status may carry an optional `voice` (`url`, `durationMs`, `words`, and optional
`letters: {characters, starts, ends}`). Download the clip and play it with the
line player using these timings, without transcription. In Swift use
`try voice.line(audioFile: downloadedURL)`, then `MinimojiLinePlayer.say`;
on the web use `lettersFromAlignment` when building the line. Partner apps
choose their own play control. These clips are public URL media.

## 10. Paperlings: a flat head for each of many agents

**Paperlings** are flat heads, readable at 16 pt, for a chat list, a sidebar or
a header with many agents in it. `MinimojiPaperlingView` is in `MinimojiKit`
itself and runs on iOS 17 and macOS 15: no Metal, nothing to download, and the
same head the web's `<MinimojiPaperling>` draws for the same agent.

```swift
import SwiftUI
import MinimojiKit

struct ChatRow: View {
  struct Agent { var name: String, line: String, state: PaperlingState? }
  let agent: Agent
  var body: some View {
    HStack(spacing: 12) {
      MinimojiPaperlingView(name: agent.name, size: 40, agentState: agent.state, framesPerSecond: 15, ground: Color(uiColor: .systemBackground))
      VStack(alignment: .leading) { Text(agent.name).font(.headline); Text(agent.line).foregroundStyle(.secondary) }
    }
  }
}
```

- **The avatar** is `PaperlingAvatar(dealtTo: name)` (the look the web deals that
  name; a job word picks the job's shape), `PaperlingAvatar(shape: .cat, color: .teal)`,
  or a saved one: `try await service.paperling(forKey: key)`. Store its
  `document` or its key, never a mood, a state or a size. A document from
  another world or a newer version throws a `PaperlingError` that says so.
- **`agentState`** is `.working`, `.needsYou` and the rest of `AgentState`, or
  `.stopped`, the Paperlings' own. Wrap one you have: `PaperlingState(agent.state)`.
- **`rest` is on by default**: say only what the agent is doing. Each new state
  moves once, two seconds at most (`.done` plays a whole emote), and holds a pose
  that still says it; one the head is first shown with is held at once. Do not
  pose it by hand with `look`, `expression` or `cue`. `rest: false` keeps it
  awake: it blinks, breathes, glances about, and a state keeps moving.
- **`interactive: true`** gives one hop for a tap (not while `.asleep`,
  `.errored` or `.stopped`), and leaves the tap to the button or row it is in (iPhone and iPad; on a Mac
  it does nothing). **`selected`** hops once as it becomes true.
- **Cost.** A settled head, one scrolled away and an app in the background ask
  for no frames. `framesPerSecond` (4 to 60) caps the others at the same speed;
  15 is plenty in a list. A talking head draws at 60.
- **Talking**: while a `MinimojiLinePlayer` plays, `performance: player`,
  `expression: player.expression`, `cue: player.cue` and `emotes: false` (the
  player sends its own nods and emotes); or `talking: true` with no voice behind it.
- `detail: .hidden` is no face, `marks: .hidden` no sign, `icon: true` the bare shape.
- **`ground`** is the colour behind the head: it rings the state's sign. A head
  may draw a little outside its box (a hop, a thought): do not clip it.
- It is hidden from VoiceOver unless you pass a `label`.
- `MinimojiMetalHeadView` does not draw a Paperling, and this view draws nothing else.

## 11. Gotchas

- **Never put `current` or locks on a photo request.** A selfie is always a
  new face; the editor sends a photo alone. Calling
  `service.generate(photo:prompt:current:)` with a document by hand takes
  the slow edit ladder.
- **Attach the engine with `baker.attachIf(capabilities: service)`**: it
  attaches on a matching bake version, or if capabilities is silent for 3
  s, and not on a mismatch (section 3).
- **Do not wrap device builds in your own timeout or fallback**: the Kit
  times out (10 s), answers from the server, and breaks after 3 failures;
  `onLocalFailure` is the place to log.
- Secret keys stay on your backend; the app holds only `mk_pub_…`.
- Use the `.convex.site` origin, not `.convex.cloud`.
- Service errors are `AvatarService.Fail` (transport errors such as
  `URLError`, and `CancellationError`, pass through as they are): `.rejected` (a `400`, e.g. no face in the
  photo), `.limited(retryAfterMs: Int, String)` (a `429`), `.service(String)`, `.reply(status:body:)`. One `400` is
  its own type: a no-face photo the service says looks like one of its animals (a cat photo) throws
  `AvatarService.SpeciesSuggested`, `description` the service's message and `character` the selection
  (`{id: "cat"}`) to offer with one button; offer it, never switch for the person. `MinimojiEditorView` does
  this itself when it `offersSpecies`. On an old service `characters()`,
  `head(for: CharacterSelection)` and `save(character:)` throw
  `AvatarService.SpeciesUnsupported`.

## 12. Web twin

The same calls exist for React in `@minimoji/react`: `MinimojiHead` takes
`cue={{ gesture: 'double-take', generation }}` or `{ mood: 'laugh' }` and
`onGestureEnd`, and the engine's `createLiveVisemeTimeline` is what
`LiveVisemes` ports. Integrate the web side with the `minimoji-web` skill.

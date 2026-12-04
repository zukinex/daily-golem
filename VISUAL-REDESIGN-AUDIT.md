# Daily Golem — Visual Redesign Audit + Implementation Plan

**Date:** 4 Dec 2026, ~10:00 WIB
**Status:** AUDIT ONLY — no code changed, no assets generated, nothing pushed.
**Decision required from user before any implementation.**
**Repo:** https://github.com/zukinex/daily-golem (local working tree = redesign code; see §1.5)

---

## TL;DR — the honest verdict

1. **Full pre-rendered 3D sprite sheets do NOT fit before the 5 Dec upload.** Realistic effort is 2–3 days for a careful job, and the first attempt risks looking *worse* than the current SVG because of the frame-consistency problem (§6). The 5 Dec upload should ship the current, tested SVG build.
2. **What CAN fit before 5 Dec:** a cut-down "static hero renders" variant — one high-quality 3D render of the player + one of the golem (+ spike-broken / core-exposed variants, ~6 images total) with the existing CSS motion (lunge, swing, dodge, bob) kept. Moderate visual gain, low consistency risk, ~1 day of work. See option B in §8.
3. **The sprite-sheet path is still viable as a post-upload / post-jam upgrade** — but it must be built from a deterministic 3D pipeline (or from single static renders + code-driven motion), not from per-frame AI images. Per-frame AI generation is the wrong tool for animation frames.
4. **Asset budget:** ~50 animation frames as WebP ≈ 3–4 MB; as PNG ≈ 6–7 MB. Current `dist/client` is 2.3 MB (music.mp3 alone is 721 KB). Sprites would roughly triple the client payload. No published hard cap for Devvit Web uploads was found — the 25 MB figure in old docs is the legacy Blocks media service and does **not** apply to web bundles; the real limits are load time and webview memory (§5).
5. **The combat engine is cleanly isolated and safe to preserve:** all combat math lives in `src/shared/fight.ts` (687 lines, pure functions, 43 unit tests). The visual layer only *reads* fight state and *calls* `applyAttack` / `applyDodge` / `applySmash` / `stepFight`. A renderer swap touches only `src/client/components/*`, `game.tsx` (fight screen only) and `index.css` — never `fight.ts` / `daily.ts`.

---

## 1. Existing visual architecture

### 1.1 Stack and entry points

- Devvit Web (React 19 + Tailwind 4 + Vite 8 + Hono), template `devvit-template-react`.
- `devvit.json`: two entry points — `splash.html` (inline view in the Reddit feed, must stay fast) and `game.html` (expanded view, the game). All heavy assets must live behind `game.html` only (AGENTS.md rule).
- `game.html`: `<div id="root">` + `<script type="module" src="game.tsx">`. Viewport is locked (`maximum-scale=1.0, user-scalable=no`) — mobile play is inside the Reddit webview, no pinch zoom.
- Client bundle today is tiny: `dist/client/game.js` = **37,874 bytes**. `dist/client` total = **2.3 MB**, dominated by `music.mp3` (721 KB) and `snoo.png` (110 KB) plus sourcemaps. Any sprite payload will dominate the bundle.
- Static assets live in `public/` and are copied verbatim to `dist/client/` (precedent: `public/music.mp3` → loaded as relative URL `'music.mp3'` in `useMusic.ts`). Sprite sheets belong in `public/sprites/` using the same pattern — do **not** import them from `src/` (Vite would hash/inline them and complicate the upload).

### 1.2 Where the characters render

| Piece | File | Size on screen | Render method |
|---|---|---|---|
| Golem | `src/client/components/GolemSvg.tsx` (292 lines) | Container 36% of arena width (~161 px on a 448 px arena), `aspect-ratio: 200/215`, `viewBox="0 0 200 215"` | Inline SVG, props-driven |
| Player | `src/client/components/PlayerSvg.tsx` (183 lines) | 56×64 px (`h-16 w-14`), `viewBox="0 0 80 100"` | Inline SVG, props-driven |
| Shardlings | inline SVG in `game.tsx` (~24×24 px diamond) | 32×32 px button (`h-8 w-8`), `animate-bounce` | Inline SVG, colour by `wave` |
| Floats (damage numbers) | DOM `<span>` in `game.tsx` | text | DOM, 900 ms lifetime |
| Arena / bars / buttons | `game.tsx` + Tailwind | — | DOM + CSS |

### 1.3 GolemSvg.tsx — how it works

- **Props** (`GolemSvgProps`): `elementGlow`, `weapon: string | null`, `spikeLeftBroken`, `spikeRightBroken`, `coreExposed`, `visualState: 'idle' | 'telegraph' | 'hit' | 'gone' | 'dead'`.
- **State is compositional, not frame-based.** The SVG is assembled from parts every render: jagged rock polygons (torso/arms/legs/head), 3-layer lava cracks (`LavaCrack`: ember edge + lava body + hot core line), slanted red eyes, lava maw, stone horns, shoulder spikes (`Spike`: intact = 3-facet crystal, broken = short dark stub), gold core (hidden = dark stone plate; exposed = radial-gradient gold disc + glow halo), and a weapon shape.
- **Weapons:** `WeaponShape` draws 11 shape families from the weapon *name* (`Palu`, `Kembar`, `Pedang`/`Gergaji`, `Kapak`, `Tombak`/`Trisula`, `Sabit`, `Rantai`, `Cambuk`, `Perisai`, `Busur`, default club/staff), coloured by element keyword. The daily rotation has **20 distinct weapons** (10 sets × medium/hard, `daily.ts` `WEAPON_SETS`) — but only 11 drawn shapes; several weapons share a shape. Easy tier = `weapon: null` (bare fists).
- **Visual states** are CSS classes on the `<svg>`: `dead` → `opacity-50 grayscale`; `gone` → `opacity-25`; `hit` → `brightness-150`; `telegraph` → red drop-shadow + `animate-pulse`; otherwise a soft black drop-shadow. No per-frame art: state changes are instant prop swaps + CSS filters.
- **Element identity** is NOT in the golem body (eyes are always red since the 3 Dec redesign) — it lives in the arena background gradient, the lobby dot, and the header. A sprite redesign must preserve that: either tint the sprite per element (CSS filter) or bake 5 element variants (5× the art — do not bake; use CSS tint, §4).

### 1.4 PlayerSvg.tsx — how it works

- **Props:** `swingKey` (incremented per attack — remounts sword + trail so the CSS animation restarts), `swinging` (true from the first attack onward), `heavy`.
- **Structure:** one `<g className="player-idle">` (robe, hem trim, sash, boots, hood, face shadow, spiky hair tuft, glowing slanted eyes, arm) + a sword `<g>` with `transform-origin: 58px 54px` (the hand) + a slash-trail `<g>` mounted only while swinging.
- **Animation is CSS, not art:** `sword-swing` / `sword-swing-heavy` rotate the sword group; `slash-trail` fades/rotates a stroked arc; `player-idle` bobs the whole figure; `player-lunge` / `player-lunge-heavy` translate the wrapper toward the golem (0.35 s / 0.45 s); `player-dodging` translates down + scales 0.96 + brightens. All keyframes live in `src/client/index.css` (§1.6).
- **Key insight:** the player is *already* a layered composition (body + sword + trail as separate layers). A sprite swap can keep exactly this layering: body sprite + sword sprite + trail effect, each animated independently.

### 1.5 Fight loop and animation triggers (game.tsx, 943 lines)

- The fight is a **pure state machine** (`stepFight` / `applyAttack` / `applyDodge` / `applySmash` in `fight.ts`) driven by a **100 ms `setInterval`** in `FightScreen`. No physics; positions are arena percents animated with CSS transitions.
- **Animation triggers are already discrete and decoupled from combat:**
  - `attackAnim: { id, heavy } | null` — incremented on *every attack attempt* (even whiffs); drives lunge, sword swing, slash trail, and `hitFlashKey` (only when stamina was sufficient).
  - `visualState` — derived: `dead` (status won/lost) / `gone` (`now < goneUntil`, phase-3 teleport) / `telegraph` / `idle`.
  - `dodging` — `now < dodgeUntil` (1 s window).
  - `coreExposed`, `spikeLeftBroken`, `spikeRightBroken` — derived from spike HP.
  - `phase` — `phaseForHpFraction(bossHp / maxHp)` (1/2/3).
- **Golem movement** is a positioned `<div>`: `left: golemX%`, `top: golemY%`, CSS transition 0.7 s (0.4 s on dash). Phase 3 teleports pick a random waypoint + `goneUntil = now + 350 ms`. Waypoints are date-seeded (`getWaypoints`, 14 points) — identical for every player that day.
- **Hitboxes / click targets (must be preserved exactly):**
  - Golem body: the whole golem container `<div>` is clickable (`onClick={attackBody}`), 36% wide, aspect 200/215, centred on `golemX/golemY` via `translate(-50%, -50%)`.
  - Spike buttons: two invisible `<button>` overlays, `top-[2%] left/right-[8%]`, `h-[32%] w-[26%]`, `rounded-full` — positioned against the **SVG's** spike geometry (spike tips at roughly x≈13%/87%, y≈6–45% of the container). Any new art must put its spikes at the same %-coordinates, or the buttons must be re-measured and re-tested (§7).
  - Shardling buttons: 32×32 px at `sh.x/sh.y` %, `animate-bounce`.
  - Arena clicks also record `x/y` % for float placement (`arenaClickPos`).
- **Lobby / result screens** use no character art (text + bars + leaderboard + history). The redesign scope is the **fight screen only** — plus optionally the lobby boss card (text-only today; a static golem portrait could be reused from the fight sprite's idle frame at zero extra asset cost).
- **Repo state note (observed 4 Dec):** local `git log` HEAD is the template commit `a080d86`; the redesign code (4327093 on GitHub per the 3 Dec push report) exists in the local working tree as *uncommitted modifications* — `git show 4327093` fails locally ("unknown revision"). Before the next push, verify the push helper targets the same tree that is on disk, or the upload may ship stale code. This is a process risk, not a visual one, but it is the single easiest way for the 5 Dec upload to go wrong.

### 1.6 CSS animation inventory (src/client/index.css)

| Keyframe / class | Duration | Trigger |
|---|---|---|
| `player-lunge` (translateY −16 px) | 0.35 s | every click attack |
| `player-lunge-heavy` (−22 px) | 0.45 s | heavy attack |
| `player-idle` (bob −2 px) | 2.4 s infinite | always |
| `sword-swing` (rotate −70° → +40°) | 0.35 s | click attack |
| `sword-swing-heavy` (−85° → +50°) | 0.5 s | heavy attack |
| `slash-trail` (rotate + fade + scale) | 0.35 s | click/heavy attack |
| `golem-hit-flash` (white radial blink) | 0.25 s | landed hit |
| `player-dodging` (translateY +8 px, scale 0.96, brightness 1.6) | 0.12 s transition | dodge window |
| Tailwind `animate-pulse` / `animate-bounce` | — | telegraph banner, stamina warning, shardlings |

All of these are *transform/opacity/filter* animations on wrapper elements — they survive a renderer swap unchanged. Only the *contents* of the wrappers change (SVG → sprite).

---

## 2. Asset requirements — combat event → animation map

Every combat event in `fight.ts` / `game.tsx` and the visual it needs. "New art" means a sprite (or variant) is required; "CSS" means the existing transform/filter layer handles it with no new art.

### 2.1 Player (hooded fantasy warrior — black/silver armor, cyan crystal sword, blue energy)

| # | Combat event | Source | Visual needed | New art? |
|---|---|---|---|---|
| P1 | Idle (fighting, no action) | `player-idle` loop | 4-frame breathing / robe-sway loop, 2.4 s | YES — idle strip |
| P2 | Click attack (10 dmg) | `attackBody` / `attackSpike` | 6-frame swing, 0.35 s + lunge (CSS) + slash trail | YES — swing strip |
| P3 | Heavy attack (25 dmg, 5 s cd) | `heavyAttack` | 8-frame wide swing, 0.5 s + bigger lunge (CSS) | YES — heavy strip |
| P4 | Whiff (stamina < cost, 0 dmg, "STAMINA HABIS" float) | `applyAttack` whiff branch | 3-frame weak/short swing *or* head-shake; must read as "failed", not as a hit | YES — 3 frames (or reuse P2 frames 1–2 + CSS shake) |
| P5 | Dodge (1 s window, 3 s cd) | `applyDodge`, `dodging` | 4-frame crouch/dash-back, 0.12–0.3 s + CSS dash | YES — dodge strip |
| P6 | Hurt (player takes damage, combo resets) | `stepFight` §2/§6 (telegraph resolve, shardling hit) | **No visual exists today** — only a float + notice. Needs 3-frame flinch + red flash | YES — 3 frames (new) |
| P7 | Win (boss HP 0) | status `won` | Victory pose, 4 frames (sword raised) — result screen only, optional | OPTIONAL — 4 frames |
| P8 | Lose (player HP 0 / time up) | status `lost` | Defeat pose, 4 frames (kneel/fall) — result screen only, optional | OPTIONAL — 4 frames |
| P9 | Combo tier-up (x2/x3/x4 every 5 hits) | `comboMultiplierForHits` | No new art: sword/trail glow intensifies with combo (CSS filter/opacity on existing layers) | NO — CSS |

**Player total: 28 frames required (P1–P6), 36 with optional P7–P8.**

### 2.2 Golem (ancient volcanic stone — orange-red eyes, gold core, LARGE PURPLE shoulder spikes, molten cracks)

Note the user's new spec changes the spike colour: **purple** (was light-blue crystal `#22d3ee` in the 3 Dec SVG). The core stays gold. This is a deliberate break from the 3 Dec redesign — flag it in the concept approval step (§8).

| # | Combat event | Source | Visual needed | New art? |
|---|---|---|---|---|
| G1 | Idle (fighting) | `visualState='idle'` | 4-frame breathing / ember-pulse loop | YES — idle strip |
| G2 | Telegraph — slam / dash / lightning / fire / shadow (1.5 s warning) | `telegraph` + `telegraphText` | 3-frame wind-up (rears back, eyes flare, cracks brighten) + red glow (CSS) | YES — 3 frames |
| G3 | Hit taken (flash on landed hit) | `hitFlashKey` | 2-frame flinch *or* keep the existing white radial CSS blink over the sprite (recommended — no new art) | NO — CSS blink |
| G4 | Spike breaks (left or right, 30 HP) | `applyAttack` spike branch; golem leaps back (waypoint+3) | Spike → stub **per side**: needs 2 body variants (left-broken, right-broken) + both-broken. The "leap back" is the existing CSS position transition | YES — variants, see §3.3 |
| G5 | Core exposed (both spikes broken, body dmg 2×) | `coreExposed` | Gold core glowing in chest + halo; implement as a **separate glow layer** (CSS radial glow + core sprite) over the both-broken body — not a full new strip | PARTIAL — 1 core layer |
| G6 | Phase 2 (HP ≤ 2/3): dash attacks | `phaseForHpFraction`, dash telegraph | Same telegraph strip (G2) + faster CSS move (0.4 s); no new art | NO |
| G7 | Phase 3 (HP ≤ 1/3): teleports | `goneUntil` (350 ms), `gone` state | Vanish/reappear: CSS `opacity-25` + a smoke/ash puff (CSS or 2-frame puff sprite) | OPTIONAL — 2 frames |
| G8 | Dead (fight ends, won or lost) | `visualState='dead'` | 3-frame crumble/slump *or* CSS `grayscale + opacity-50` on the idle frame (recommended — no new art) | NO — CSS |
| G9 | Walk between waypoints | `stepFight` §4, CSS 0.7 s transition | The body does not walk-cycle today (it glides). A 4-frame stomp/shuffle would improve it but is optional | OPTIONAL — 4 frames |
| G10 | Weapon in hand (20 weapons, 11 shapes) | `boss.weapon` | **Do not sprite the weapons.** Keep the existing SVG `WeaponShape` as an overlay positioned at the golem's right fist (§4.3). 20 weapon sprites would be 20 more images for a detail most players never inspect | NO — keep SVG overlay |

**Golem total: 9 frames required (G1+G2), +2 optional (G7/G9), + body variants (§3.3), + 1 core layer.**

### 2.3 Shardlings, floats, arena

- **Shardlings:** keep the current SVG diamond (32 px, `animate-bounce`). At that size a 3D sprite adds nothing and costs a decode. No new art.
- **Floats:** DOM text, unchanged.
- **Arena background:** currently a CSS radial gradient + rune ring. A static painted arena backdrop (one 800×600 WebP, ~60–100 KB) is the cheapest big visual win in the whole plan and needs no animation — recommend as part of option B (§8).

---

## 3. Sprite sheet dimensions and frame requirements

### 3.1 Display sizes (the hard constraint — frames must not be bigger than needed)

| Sprite | On-screen size | 2× render target (crisp on hidpi) | Frame box |
|---|---|---|---|
| Golem | ~161 px wide (36% of a 448 px arena) | ~320 px wide | **320×344 px** (200:215 ratio) |
| Player | 56×64 px | ~112×128 px | **128×160 px** (80:100 ratio) |
| Weapon overlay | SVG, vector | — | — (unchanged) |
| Arena backdrop | 448×336 px (arena 4:3) | 896×672 px | **896×672 px**, 1 frame |

Rendering frames larger than 2× display size is pure waste (memory + download + decode). Rendering at 1× looks soft on hidpi phones. **2× is the target.**

### 3.2 Frame counts and sheet layouts

Recommended layout: **one atlas per character**, frames in a grid, uniform frame box, WebP with alpha. Frame order is contractual (documented in the renderer, §4).

**Player atlas** — frame 128×160, grid 8 cols × 5 rows = 40 slots (36 used):
- Row 1: idle ×4 (P1)
- Row 2: swing ×6 (P2)
- Row 3: heavy ×8 (P3)
- Row 4: dodge ×4 (P5) + whiff ×3 (P4) + hurt ×3 (P6, first 3 of row — see note)
- Row 5: victory ×4 (P7) + defeat ×4 (P8)
- Atlas size: 1024×800 px. Estimated WebP: **~350–500 KB**.

**Golem atlas** — frame 320×344, grid 4 cols × 4 rows = 16 slots, but body variants multiply it (§3.3):
- Base (spikes intact): idle ×4 (G1) + telegraph ×3 (G2) + walk ×4 (G9, optional) = 11 frames
- Atlas size for base: 1280×1376 px. Estimated WebP: **~500–700 KB**.

### 3.3 The variant multiplier (the part that usually gets underestimated)

The golem's body changes with the fight: left spike broken, right spike broken, both broken (+ core). If each variant needs its own idle/telegraph frames, the golem art is **3 body variants × 7 frames = 21 frames** (both-broken reuses the base idle with the core layer on top, so it is not a 4th full variant — but the two single-broken variants are unavoidable if spikes are baked into the body render).

Cheaper alternative (recommended): **render the spikes as separate sprites** composited over the body (left spike sprite + right spike sprite, each with intact/broken states). Then the body atlas stays 7–11 frames and spikes are 2 small sprites (~80×120 px each, 2 states = 4 tiny images, ~40 KB total). The spike *click targets* then align to the spike sprites' positions, which the renderer controls exactly. This is the same layering trick the player already uses (body + sword + trail).

**Revised golem art:** body atlas 11 frames (~600 KB WebP) + 2 spike sprites × 2 states (~40 KB) + 1 core glow layer (~30 KB, radial gold disc with alpha) + optional 2-frame teleport puff (~40 KB).

### 3.4 Total asset estimate

| Asset | Format | Estimated size |
|---|---|---|
| Player atlas (36 frames, 1024×800) | WebP alpha | 350–500 KB |
| Golem body atlas (11 frames, 1280×1376) | WebP alpha | 500–700 KB |
| Spike sprites (4) + core layer (1) + puff (2) | WebP alpha | ~110 KB |
| Arena backdrop (1 frame, 896×672) | WebP | 60–100 KB |
| **Total, full sprite plan** | | **~1.0–1.4 MB** |
| **Total, option B (static renders only, §8)** | | **~250–400 KB** |

For comparison: current `dist/client` = 2.3 MB (music 721 KB). Full sprites → client ≈ **3.3–3.7 MB** (~1.5×). PNG instead of WebP would roughly double these numbers (≈ 2.5–3 MB for sprites) — **WebP is mandatory**, with PNG only as a fallback for very old webviews (not needed: WebP is supported in the Reddit Android webview and iOS 14+).

Frame-rate note: the fight drives animation from the 100 ms tick + CSS transitions, not from a `requestAnimationFrame` loop. Sprite playback is therefore *stepped* (CSS `steps()` or JS frame index on the existing 100 ms tick). At 100 ms/frame, a 6-frame swing plays in 600 ms — slower than today's 350 ms CSS swing. The renderer must drive sprite frames on a shorter timer (e.g. 60–80 ms per frame via `setTimeout` chains or `requestAnimationFrame` with a frame clock) to keep the swing snappy. This is a small but real piece of new code (§4.2).

---

## 4. Proposed renderer architecture

### 4.1 Replacement map (what changes, what does not)

| Current | Replacement | File(s) |
|---|---|---|
| `GolemSvg` (inline SVG) | `GolemSprite` — atlas `<div>` with `background-position` stepping + spike/core/weapon overlay layers | new `src/client/components/GolemSprite.tsx`; `GolemSvg.tsx` deleted or kept as fallback |
| `PlayerSvg` (inline SVG) | `PlayerSprite` — atlas `<div>` + sword/trail handling (§4.2) | new `src/client/components/PlayerSprite.tsx` |
| CSS keyframes in `index.css` | Keep all positional keyframes (lunge, dodge, idle bob, hit flash). Replace `sword-swing` / `slash-trail` rotate keyframes with sprite-frame stepping (or keep them for the sword overlay if the sword stays a separate sprite) | `index.css` (edit) |
| `FightScreen` in `game.tsx` | Same structure, same handlers, same hitboxes. Only the two character components swap; the `attackAnim` / `visualState` / `dodging` / `coreExposed` derivations are passed through unchanged | `game.tsx` (fight screen only) |
| `fight.ts`, `daily.ts` | **UNTOUCHED** — zero changes | — |
| Lobby / result screens | Unchanged (optionally reuse golem idle frame as a lobby portrait — free) | — |
| Shardlings, floats, bars, buttons | Unchanged | — |

### 4.2 Sprite component contract

```tsx
// Pseudocode — the actual component is written at implementation time.
type SpriteProps = {
  atlas: string;          // e.g. 'sprites/golem.webp'
  frameW: number; frameH: number; cols: number;
  animation: string;      // key into a frame-range table, e.g. 'idle' | 'swing'
  fps: number;            // frames per second for this animation
  loop: boolean;
  onDone?: () => void;    // for one-shot animations (swing, dodge)
};
```

- **Frame selection is state-driven, exactly like today:** `attackAnim.id` re-triggers the swing strip; `visualState` selects `idle` / `telegraph` / `gone` / `dead`; `dodging` selects the dodge strip; `coreExposed` toggles the core layer; spike props toggle the spike sprites. No new state, no new timers in the combat path.
- **Playback clock:** one-shots (swing 6 frames @ 70 ms ≈ 420 ms; heavy 8 @ 65 ms ≈ 520 ms) are driven by `requestAnimationFrame` with a start timestamp, or by CSS `steps()` on `background-position`. Prefer **JS-driven frame index** (a tiny `useSpriteAnimation` hook): it re-uses the existing `attackAnim.id` remount trick (remount restarts the strip — the same pattern `PlayerSvg` already uses with `key={swordKey}`), and it keeps frame timing independent of the 100 ms fight tick.
- **Lunge / dodge / bob stay as CSS transforms on the wrapper div** — they are positional, not sprite content. The slash trail becomes either (a) 3 frames of the swing strip with a painted trail baked in, or (b) the existing SVG arc kept as an overlay (it reads well and costs nothing). Recommend (b) for the first implementation — one less thing to generate.
- **Element tint:** apply a CSS `filter: hue-rotate() / saturate()` on the golem sprite wrapper per `boss.element` (fire/ice/lightning/earth/crystal), matching today's arena-gradient cue. Do **not** bake 5 element variants.
- **Phase 3 magenta:** the Decentraland original turned magenta in the final phase; today there is no phase visual. Cheap version: a CSS `filter: hue-rotate(-40deg) saturate(1.4)` on the sprite when `phase === 3`. Zero new art.
- **Hit flash:** keep the existing white radial `<div className="golem-hit-flash">` overlay — it works over any art.
- **Fallback:** if a sprite fails to load (`onError` on the `<img>` / background), render the current SVG component. This guarantees the game is never a blank arena if an asset 404s. Keep `GolemSvg.tsx` / `PlayerSvg.tsx` in the tree as the fallback until the sprite path is proven live.

### 4.3 Weapons — keep the SVG overlay (deliberate)

The golem's weapon is drawn by `WeaponShape` (11 shapes for 20 named weapons) as an SVG overlay at the right fist. Spriting 20 weapons is ~20 more images for a detail most players never inspect, and the weapon changes every 3 days — a sprite-per-weapon pipeline would need a render per weapon. **Keep the SVG weapon overlay positioned over the sprite's fist.** The overlay's anchor must be re-measured against the new sprite (fist at ≈ x 76%, y 70% of the golem container in the current SVG — verify against the sprite in §7).

### 4.4 Asset pipeline (how sheets get made)

1. **Base renders:** one high-quality 3D-style render per character per *pose family* (not per frame) from the image model, on transparent background, at the §3.1 frame size ×2 (golem 640×688, player 256×320) for downscale headroom.
2. **Frame derivation (no per-frame generation):** intermediate frames are produced by *transforming* the base renders in code — translate/rotate/scale/skew via canvas or CSS (e.g. swing = base pose rotated −70°→+40° around the hand pivot, exactly like today's `sword-swing` keyframes). This is the only way to guarantee zero morphing without a real 3D rig.
3. **Sheet assembly:** a build script (Node, `sharp` or `canvas`) packs frames into the atlases and emits a JSON frame map (`{ animation: { row, frames, fps } }`). The script lives in `tools/` and runs before `npm run deploy`; atlases are committed to `public/sprites/`.
4. **What the image model is NOT used for:** generating frame 2, 3, 4… of an animation as separate images. See §6 — that is where the plan fails if attempted.

---

## 5. Asset loading and performance strategy (incl. Android)

### 5.1 Loading

- Sprites load **lazily on fight start**, not on splash: the lobby must stay light (AGENTS.md). Preload the two atlases when the user taps "Lawan Golem Hari Ini" (during the `startFight` transition, ~200–400 ms of budget before the first frame matters — the fight's first boss attack lands at +3.5 s, so there is real slack).
- Use `<link rel="preload" as="image">` injected on fight start, or `new Image()` preloading in `useGame`. Show the SVG fallback until `onLoad` fires — never a blank arena.
- **Do not block the fight on asset load:** combat is driven by `fight.ts` state, not by art. If sprites are still loading when the first attack happens, the fallback SVG shows and the sprite swaps in when ready. This is a hard requirement, not a nicety.

### 5.2 Runtime performance (mid-range Android)

- **Decode cost:** a 1280×1376 WebP atlas decodes to ~7 MB RGBA (1280×1376×4). Two atlases + spikes + backdrop ≈ **~15 MB decoded** — acceptable in a webview, but only if atlases are decoded once and reused (CSS `background-image` on one element per character; do not create one `<img>` per frame).
- **Per-frame cost:** sprite playback is a `background-position` change — a compositor-only paint, no layout. This is *cheaper* at runtime than today's inline SVG (which re-renders ~40 polygon nodes per state change). The swap is a runtime win, not a cost.
- **Memory ceiling:** keep total decoded sprite memory under ~20 MB (the §3.4 budget does). Never hold more than 2 atlases decoded; the lobby portrait reuses the fight atlas.
- **Network:** +1.0–1.4 MB over the current 2.3 MB client. On a mid-range Android phone on 4G (~5–10 Mbps real-world), that is +1–2 s before first fight frame *if* not preloaded — hence lazy preload on fight start (§5.1) and WebP-only (§3.4). On Wi‑Fi it is negligible.
- **iOS:** WebP alpha is supported iOS 14+. The Reddit iOS webview is WKWebView — fine. No iOS-specific work expected.

### 5.3 Devvit upload

- `npm run deploy` runs `test:types && lint && devvit upload`. The upload ships `dist/client` (2.3 MB today, ~3.5 MB with sprites). No published hard size cap for Devvit Web client bundles was found in the official docs during this audit (the 25 MB figure in older docs is the legacy Blocks **media service**, not web bundles) — treat the cap as *unverified* and confirm empirically with a test upload of the sprite build. The practical risks are upload time on the user's PC and first-load time in the feed webview, not a documented rejection threshold.
- Keep `public/sprites/` out of the splash bundle: splash and game are separate entry points, so splash stays fast automatically — but verify `dist/client/default.js` does not grow (it should not; sprites are referenced by URL, not imported).

---

## 6. Integration risks — honest evaluation

### 6.1 RISK 1 (HIGH): frame-to-frame consistency of AI-generated sprites

**This is the biggest risk in the plan, and it is not a small one.** Image models generate each image independently. Even with an identical prompt, the same seed, and a reference image, the character's armor plates, face, sword shape, spike angles and proportions *drift* between frames. In a 6-frame swing played at ~70 ms/frame, drift reads as morphing, shimmer, or a "melting" character — visibly worse than the current clean (if simple) SVG. The user was already dissatisfied with the SVG; a morphing sprite would read as a *downgrade* in motion even if individual frames look better as stills.

- **Severity:** HIGH. It affects every animation, every frame, and it is visible in the first second of play.
- **Mitigations, in order of reliability:**
  1. **Don't generate per-frame images at all** (§4.4): one base render per pose family + code-driven transforms (rotate/translate/scale around pivots). Zero morphing by construction — the same pixels move. This is the recommended approach and it is what the current CSS animation system already does with SVG.
  2. **Single-image grid sheets:** generate the whole strip as one image ("8-frame sprite sheet, 4×2 grid, same character, transparent background"). Within-image consistency is better than across-image consistency, but still not guaranteed; and a grid forces small frames (a 1024 px sheet / 4 cols = 256 px per frame — below the §3.1 2× target for the golem). Only viable for the player (128 px frames).
  3. **Reference-image / img2img passes:** generate frame 1, then use it as the reference for frames 2–8 with small deltas. Reduces drift but does not eliminate it; each pass is a new generation call (slow) and still needs manual review per frame.
  4. **Real 3D pipeline (Blender + rigged model + rendered frames):** deterministic, pixel-consistent, genuinely 3D. **Not feasible here:** no Blender in the VM, no 3D modeller on the team, the user cannot model, and rigging + rendering 50+ frames is days of skilled work, not hours.
- **Residual risk after mitigation (1):** the *base renders themselves* can still miss the brief (wrong armor, wrong proportions, purple spikes that read as pink) — but that is a one-image review loop, cheap to iterate, and the user approves stills before any animation work. This is the correct order: **approve stills → animate with code → never generate motion frames.**

### 6.2 RISK 2 (MEDIUM): hitbox / art mismatch

The spike buttons are positioned against the SVG's spike geometry (§1.5). If the sprite's spikes sit even 5% lower or wider, players tap the visible spike and hit the arena instead (or vice versa). **Mitigation:** the sprite layout contract — spikes must be drawn with tips at x≈13%/87%, y≈6–45% of the golem container — is part of the art brief, and §7 includes a screenshot-overlay test (buttons outlined over the sprite) before upload. The spike-as-separate-sprite approach (§3.3) makes this *exact*, because the renderer places the spike sprites and the buttons at the same coordinates.

### 6.3 RISK 3 (MEDIUM): schedule — the 5 Dec upload

See §8. The full plan does not fit. The cut-down option B fits only if the user approves the stills fast (one review round, no rework loop).

### 6.4 RISK 4 (LOW–MEDIUM): webview decode / memory on low-end Android

Covered in §5.2. Mitigated by WebP, 2× sizing (not 4×), lazy load, and the SVG fallback. Residual: very old Android webviews (< Android 8) may decode WebP slowly — the fallback covers it (show SVG until `onLoad`, and if `onError`, stay on SVG).

### 6.5 RISK 5 (LOW): element / phase tinting via CSS filters

`hue-rotate` on a detailed sprite can shift the *whole* palette (including the gold core and purple spikes) in ways that look wrong. Mitigation: apply the tint to a *separate* element-glow layer (arena background + a coloured radial glow behind the sprite), not to the sprite itself; keep the sprite's own colours fixed. Phase-3 magenta: apply only a subtle `saturate(1.2)` rather than a hue rotation.

### 6.6 The cheaper alternative, evaluated honestly: improve the SVG

| What SVG can do | What SVG cannot do |
|---|---|
| More detail: layered shading, gradients, texture hatching, glow filters, richer silhouettes — the 3 Dec redesign proved the team can iterate SVG fast (one evening, 43/43 tests green) | True 3D depth, perspective, volumetric lighting, detailed armor / rock surface texture |
| Zero asset cost, zero load time, zero decode, infinite crispness at any size | The "flat vector" look the user is already dissatisfied with — more detail helps, but it will never read as "3D fantasy RPG" |
| Pixel-perfect hitbox alignment (art and buttons are the same coordinate system) | Soft shadows / ambient occlusion / subsurface glow without heavy filter chains (which cost runtime on low-end phones) |
| Instant iteration: edit → build → playtest in minutes | Each new detail is hand-drawn code — diminishing returns after ~2 more passes |

**Verdict:** improving the SVG is the *safe* path and can close maybe 30–40% of the perceived quality gap (richer shading, a painted arena backdrop, better glow). It cannot close the gap to "high-quality 3D" — that needs rendered art. The two are not mutually exclusive: **option B (§8) is SVG improvements + static 3D renders**, which is the best quality-per-risk ratio available before the deadline.

---

## 7. Regression testing plan

Nothing ships unless every line below passes. The combat engine is untouched, so most of this is proving the *renderer swap* changed nothing else.

### 7.1 Automated (must be green before any upload)

- `npm run test:unit` — all 43 tests (`fight.test.ts`, `daily.test.ts`) green. These cover damage, combo, stamina, spikes, core 2×, phases, surprise triggers, waypoints, XP, leaderboard merge, history parsing. A renderer change must not touch these files; the tests prove it.
- `npm run test:types` (`tsc --build`) and `npm run lint` — clean (both are gates inside `npm run deploy`).
- `npm run build` (`vite build`) — clean; confirm `dist/client` contains `sprites/*` and that `default.js` (splash) did not grow.

### 7.2 Hitbox / layout verification (the highest-risk manual check)

- Screenshot the fight screen at a fixed date seed (use the playtest build) **before and after** the swap, at the same arena size. Overlay the spike-button rectangles on the sprite: spike tips must sit inside the buttons (top 2%, 32% tall, 26% wide at 8% from each side).
- Click test on the live playtest: tap each spike (both sides), the golem body, a shardling, and empty arena — confirm the correct `applyAttack` target fires (damage numbers / spike HP in the HUD change as expected).
- Confirm the golem container is still 36% wide, aspect 200/215, and the player is still bottom-centre (56×64 px) — layout regressions break the arena composition even if combat is fine.

### 7.3 Combat-number verification (prove nothing changed)

- Playtest a full fight on each tier (easy 4 Dec is live now; medium/hard via the daily rotation or the test bypass): confirm click = 10 dmg, heavy = 25, combo ×1→×4 every 5 hits, spike HP 30 each, core 2× after both break, stamina 10/25 with 5/s regen, whiff at 0 stamina, dodge 3 s cd / 1 s window, heavy 5 s cd, shardling +5 HP, 5-min timer, phases at 2/3 and 1/3 HP.
- Confirm `ALLOW_REPLAY_FOR_TESTING` is **false** before the 5 Dec upload (it is `true` today in `src/server/routes/api.ts:62` — flipping it is a separate, mandatory step, and the daily lock must be verified live: fight once, reload, confirm the result screen is locked and "Main Lagi" is gone).

### 7.4 Platform / device checks

- Live playtest on the user's PC (Chrome, dev server) + a mid-range Android phone via the Reddit app webview: first-load time, sprite decode (no blank arena — fallback SVG must appear if a sprite is slow), memory (no tab crash after 3 consecutive fights), music toggle, share sheet, leaderboard refresh after submit, history entry appearing.
- Verify the video (6 Dec) is recorded from the *final* uploaded build, not the dev server.

### 7.5 Rollback plan

- Keep `GolemSvg.tsx` / `PlayerSvg.tsx` in the tree as the `onError` fallback (§4.2). If the sprite build fails any §7.2–§7.4 check on 5 Dec, the upload ships with the SVG renderer (one-line revert: swap the component imports back) — the combat engine and all other work are unaffected.

---

## 8. Timeline — what fits before the 5 Dec upload

Today is **4 Dec ~10:00 WIB**. Upload is **5 Dec** (`npm run deploy`, never `launch`). Video + README **6 Dec**. Devpost submit **8 Dec** evening. Deadline **9 Dec 09:00 WIB**.

| Option | What it is | Effort | Fits 5 Dec? | Quality gain |
|---|---|---|---|---|
| **A — Ship the current SVG build** | No visual change. Upload the tested 4327093 build (43/43 green, playtested live 3 Dec). Flip `ALLOW_REPLAY_FOR_TESTING` to false, upload, verify. | ~1 h | **Yes — the safe default** | None (user is dissatisfied, but the game is correct and shippable) |
| **B — Static hero renders + SVG polish (RECOMMENDED)** | 1 high-quality 3D render of the player (idle pose) + 1 of the golem (idle, spikes intact) + 2 small variants (one spike broken per side, core-exposed glow layer) + 1 painted arena backdrop. Keep *all* existing CSS motion (lunge, swing, dodge, bob, hit flash, slash trail). Add SVG shading/glow polish on top. No per-frame generation, no animation strips. | ~1 day (generate stills → user approves → wire as layered sprites → hitbox check → tests → playtest → push) | **Yes, if stills are approved in one round** (no rework loop) | Moderate — the characters read as "3D rendered" in stills; motion stays CSS-driven, so it will not feel like a 3D game in motion, but it will look materially better than flat SVG |
| **C — Full sprite sheets (this plan as written)** | ~50 frames across 2 atlases + variants + renderer + frame clock + hitbox re-measure + full regression. | 2–3 days careful work | **No** — would slip the upload to 6–7 Dec, collide with the video (6 Dec, which must show the final look) and the 8 Dec submit | High *if* the consistency problem is solved — but §6.1 says per-frame AI generation likely makes motion look worse, not better |

### Recommendation

1. **Approve option B now** (or option A if the user prefers zero risk): generate the 5–6 stills, review them once, wire them in as layered sprites with the existing CSS motion.
2. **Do not start option C before the 5 Dec upload.** Revisit it after the jam (judging 9–16 Dec) as a post-jam polish — or for a future game, where a real 3D pipeline (or a rigged model) can be set up properly.
3. **Regardless of option, the 5 Dec upload checklist is:** `ALLOW_REPLAY_FOR_TESTING = false` → full test suite green → live playtest on the user's PC (easy boss) → `npm run deploy` → verify the uploaded build in the playtest subreddit → record the uploaded version.
4. **Concept approval needed before any art work:** the new spec changes the golem's spikes from light-blue crystal to **large purple crystal**, and the player from "anime-style robe" to "black/silver armor, heroic proportions". The user should approve one still of each character before the wiring work starts — otherwise the team risks building the wrong look twice (which is exactly what happened on 3 Dec).

---

## Appendix — file inventory (read for this audit)

| File | Lines | Role in the redesign |
|---|---|---|
| `src/client/components/GolemSvg.tsx` | 292 | Golem art (replaced by `GolemSprite.tsx`) |
| `src/client/components/PlayerSvg.tsx` | 183 | Player art (replaced by `PlayerSprite.tsx`) |
| `src/client/game.tsx` | 943 | Fight screen, hitboxes, animation triggers (swap components only) |
| `src/client/index.css` | ~130 | Animation keyframes (keep positional, replace swing/trail if needed) |
| `src/client/hooks/useGame.ts`, `useMusic.ts` | — | Init/submit, music (`public/music.mp3`) |
| `src/shared/fight.ts` | 687 | **DO NOT TOUCH** — combat math, 43 tests |
| `src/shared/daily.ts` | 456 | **DO NOT TOUCH** — boss seed, 10 weapon sets, XP, leaderboard |
| `src/server/routes/api.ts` | — | `ALLOW_REPLAY_FOR_TESTING = true` (line 62 — flip before upload) |
| `devvit.json` | — | Entrypoints: `splash.html` (inline), `game.html` (game) |
| `public/music.mp3` (721 KB), `public/snoo.png` (110 KB) | — | Precedent: static assets in `public/` → `dist/client/` |
| `dist/client/game.js` (37,874 B), `dist/client` total 2.3 MB | — | Current bundle baseline |
| `~/workspace/reddit-game-of-the-day/PLAN.md` | — | Original plan (2D SVG decision, 1–2 Dec) |
| `~/workspace/imagine_media/media-generation-daily-golem-hooded-fighter-con-*.webp`, `media-generation-daily-golem-scary-golem-concep-*.webp` | — | Approved 3 Dec concept stills (reference for the new renders) |

// Daily Golem — Option B golem renderer: a static 3D sprite with the
// SVG kept as fallback. The sprite only replaces the art; all combat
// state, hitboxes and animation triggers live in game.tsx and are
// unchanged.
//
// The 4 golem states share one crop box (448x717), so the body never
// moves when the state swaps — the <img> always fills the same box
// with object-contain. Weapons with a transparent cutout (A3
// prototype, 6 Dec 2026: Crystal Sword only) are layered over the
// base sprite in EVERY state, so the weapon stays pixel-identical
// when a spike breaks or the core is exposed. The other 11 weapons
// keep the full-body render (intact) + SVG overlay (broken states);
// the SVG overlay sits at the same fist anchor as the SVG (x 76%,
// y 70%).

import { useEffect, useState } from 'react';
import { GolemSvg, WeaponShape } from './GolemSvg';
import type { GolemSvgProps, GolemVisualState } from './GolemSvg';
import {
  ARM_LEFT_SHOULDER_PIVOT,
  ARM_SHOULDER_PIVOT,
  SPRITE_URLS,
  golemArmLeftUrlForState,
  golemArmUrlForState,
  golemBodyNoLeftArmUrlForState,
  golemBodyUrlForState,
  golemCutout2ForWeapon,
  golemCutoutForWeapon,
  golemGrip2ForWeapon,
  golemGripForWeapon,
  golemSpriteForWeapon,
  golemStaticGripForWeapon,
  isRightSideAnchor,
  usesArmLayer,
  usesLeftArmLayer,
  type GolemArmState,
} from './spriteAssets';
import { geometryForWeapon } from '../../shared/daily';

export type GolemSpriteProps = GolemSvgProps & {
  /** Boss-attack animation id (FightScreen bossSwing.id): increments
   * on every BOSS attack (a new telegraph starts). The weapon swing
   * groups are keyed on it so the swing restarts on each boss attack
   * and spans the 1.5s telegraph. 0 = no boss attack yet. The
   * player's attacks do NOT drive this — the player has its own
   * lunge / sword swing (PlayerSprite), so the two attacks read
   * differently (8 Dec 2026, v13). */
  swingKey?: number;
  /** True when the triggering boss attack was a surprise move
   * (lightning / fire / shadow telegraph) — bigger arc. */
  swingHeavy?: boolean;
};

/**
 * Option B scale-up (4 Dec 2026): the sprite renders ~108px wide in its
 * 161px container (tall 448x717 portrait in a 200/215 box); the user
 * wants ~150-160px. A uniform scale is capped at 1.10 by the fixed spike
 * targets: the two large spikes span 49.9px vertically vs the 55.5px
 * target height, so 1.11 already fills the targets exactly (measured
 * from the sprite: left spike image x 0-18% y 9-31%, right spike image
 * x 75.9-92.9% y 2.2-24.8%). translate recentres the scaled spikes in
 * their targets (tx -4.0px, ty -0.43px at the 448px arena reference).
 * Applied to the visual elements only (img + weapon wrapper); the
 * container, hitboxes, waypoints and combat are untouched.
 */
const GOLEM_SPRITE_TRANSFORM = 'translate(-2.48%, -0.25%) scale(1.1)';
const GOLEM_SPRITE_TRANSFORM_ORIGIN = '0 0';

/**
 * Cutout geometry is per-weapon (WEAPON_CUTOUT_GEOMETRY in
 * shared/daily.ts) — anchor, rendered heights, and grip fractions
 * measured from each weapon's own assets. The Crystal Sword values
 * (anchor 18%/70%, cutout 53%, grip 84.6%) are the first entry; the
 * other 11 weapons add theirs as they are wired (7 Dec 2026
 * rollout). See daily.ts for the Revision B/C/D/E history of the
 * Crystal Sword numbers. The cutout is the weapon in its NATIVE
 * pose from the approved full-body render — it is NOT rotated in
 * CSS; the pose is baked into the image. The grip <img> is rendered
 * AFTER the cutout <img>, so the hand is IN FRONT of the handle
 * and the blade — never behind the sword.
 */


const spriteForState = (props: GolemSvgProps): string => {
  if (props.coreExposed) return SPRITE_URLS.golemCoreExposed;
  if (props.spikeLeftBroken) return SPRITE_URLS.golemSpikeLeftBroken;
  if (props.spikeRightBroken) return SPRITE_URLS.golemSpikeRightBroken;
  // Intact + a cutout exists (Crystal Sword, A3 prototype): the cutout
  // layer sits over the base sprite in EVERY state, so the intact
  // state uses the base sprite too — never the full-body weapon
  // render. Weapons without a cutout keep the full-body render.
  if (golemCutoutForWeapon(props.weapon) !== undefined)
    return SPRITE_URLS.golemIntact;
  return golemSpriteForWeapon(props.weapon) ?? SPRITE_URLS.golemIntact;
};

/** True when the src is one of the 12 weapon full-body renders — the
 * weapon is baked into the image, so the SVG weapon overlay must NOT
 * be drawn on top of it (it would double the weapon). */
const isWeaponSprite = (src: string): boolean =>
  src.startsWith('sprites/golem-weapon-');

/** Arm-layer state key for the current golem state (same priority as
 * spriteForState: core exposed > spike broken > intact). */
const stateKeyFor = (props: GolemSvgProps): GolemArmState => {
  if (props.coreExposed) return 'coreExposed';
  if (props.spikeLeftBroken) return 'spikeLeftBroken';
  if (props.spikeRightBroken) return 'spikeRightBroken';
  return 'intact';
};

/** Visual-state treatment, mirroring the classes GolemSvg applies to
 * its <svg> (dead / gone / hit / telegraph / idle). */
const stateClass = (visualState: GolemVisualState): string => {
  switch (visualState) {
    case 'dead':
      return 'opacity-50 grayscale';
    case 'gone':
      return 'opacity-25';
    case 'hit':
      return 'brightness-150';
    case 'telegraph':
      return 'drop-shadow-[0_0_18px_rgba(239,68,68,0.9)] animate-pulse';
    default:
      return 'drop-shadow-[0_0_10px_rgba(0,0,0,0.45)]';
  }
};

export const GolemSprite = (props: GolemSpriteProps) => {
  const [loadedSrcs, setLoadedSrcs] = useState<ReadonlySet<string>>(new Set());
  const [failedSrcs, setFailedSrcs] = useState<ReadonlySet<string>>(new Set());
  // Separate arm layer (11 Dec 2026 pilot, Crystal Sword only): the
  // body is the base sprite WITHOUT the right arm, and the arm is its
  // own layer pivoting at the shoulder — so the fist never twists
  // away from the forearm mid-swing (the v9/v10 grip failure, where
  // the weapon rotated around the grip while the forearm stayed
  // baked into the static base sprite). The arm + sword rotate
  // together around the shoulder, like a Minecraft Iron Golem.
  const useArm = usesArmLayer(props.weapon);
  // LEFT arm layer (v15, 8 Dec 2026): Spiked Chain and Crystal
  // Scythe are left-hand, so the hand that holds the weapon must be
  // the one that moves — they ride the LEFT arm layer (mirror of the
  // right arm) instead of the right arm. The right arm stays baked
  // into the body (static) for these weapons.
  const useLeftArm = usesLeftArmLayer(props.weapon);
  const useRightArm = useArm && !useLeftArm;
  const stateKey = stateKeyFor(props);
  // Arm layer failed for good: fall back to the v10 rendering (base
  // sprite + cutout, swing around the grip) so the golem still has
  // an arm instead of a missing limb.
  const armFailed =
    useRightArm && failedSrcs.has(golemArmUrlForState(stateKey));
  const effectiveUseArm = useRightArm && !armFailed;
  // LEFT arm layer failed for good: same fallback (v10 grip swing on
  // the base sprite). The right arm is NOT used as a fallback — it is
  // baked into the left-arm body, so a failed left arm still renders
  // the base sprite with the weapon static in the left fist.
  const leftArmFailed =
    useLeftArm && failedSrcs.has(golemArmLeftUrlForState(stateKey));
  const effectiveUseLeftArm = useLeftArm && !leftArmFailed;
  // Base img: the body layer (no right arm) for right-arm weapons,
  // the body layer (no left arm) for left-arm weapons, the normal
  // base sprite otherwise.
  const src = effectiveUseLeftArm
    ? golemBodyNoLeftArmUrlForState(stateKey)
    : effectiveUseArm
      ? golemBodyUrlForState(stateKey)
      : spriteForState(props);
  // Arm layer img (right-arm weapons only): the right arm + fist for
  // this state.
  const armSrc = effectiveUseArm
    ? golemArmUrlForState(stateKey)
    : undefined;
  // LEFT arm layer img (left-arm weapons only): the left arm + fist
  // for this state.
  const leftArmSrc = effectiveUseLeftArm
    ? golemArmLeftUrlForState(stateKey)
    : undefined;
  // Src actually on screen. A state change (spike break / core expose)
  // keeps the PREVIOUS sprite visible until the new one has loaded, so
  // the SVG fallback (the old character) never flashes mid-fight. The
  // SVG only ever shows when a sprite has failed for good — never
  // while loading (5 Dec 2026: it showed for seconds at game start
  // on a slow connection). Sprites are preloaded from the lobby and
  // the splash, so the first sprite is normally cached already.
  const [shownSrc, setShownSrc] = useState<string | null>(null);
  // Arm layer on screen (same keep-previous-until-loaded pattern as
  // the base, so a state change never shows a missing arm mid-fight).
  const [shownArmSrc, setShownArmSrc] = useState<string | null>(null);
  // LEFT arm layer on screen (same pattern).
  const [shownLeftArmSrc, setShownLeftArmSrc] = useState<string | null>(null);

  useEffect(() => {
    if (failedSrcs.has(src) || loadedSrcs.has(src)) return;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      setLoadedSrcs((prev) => new Set(prev).add(src));
      setShownSrc(src);
    };
    img.onerror = () => {
      if (cancelled) return;
      setFailedSrcs((prev) => new Set(prev).add(src));
    };
    img.src = src;
    return () => {
      cancelled = true;
    };
  }, [src, loadedSrcs, failedSrcs]);

  // Arm layer loading (arm weapons only).
  useEffect(() => {
    if (armSrc === undefined) return;
    if (failedSrcs.has(armSrc) || loadedSrcs.has(armSrc)) return;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      setLoadedSrcs((prev) => new Set(prev).add(armSrc));
      setShownArmSrc(armSrc);
    };
    img.onerror = () => {
      if (cancelled) return;
      setFailedSrcs((prev) => new Set(prev).add(armSrc));
    };
    img.src = armSrc;
    return () => {
      cancelled = true;
    };
  }, [armSrc, loadedSrcs, failedSrcs]);

  // LEFT arm layer loading (left-arm weapons only).
  useEffect(() => {
    if (leftArmSrc === undefined) return;
    if (failedSrcs.has(leftArmSrc) || loadedSrcs.has(leftArmSrc)) return;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      setLoadedSrcs((prev) => new Set(prev).add(leftArmSrc));
      setShownLeftArmSrc(leftArmSrc);
    };
    img.onerror = () => {
      if (cancelled) return;
      setFailedSrcs((prev) => new Set(prev).add(leftArmSrc));
    };
    img.src = leftArmSrc;
    return () => {
      cancelled = true;
    };
  }, [leftArmSrc, loadedSrcs, failedSrcs]);

  const failed = failedSrcs.has(src);
  // Transparent cutout for this weapon, if it has one (A3: Crystal
  // Sword + the 11-weapon rollout, 7 Dec 2026). A cutout weapon
  // never shows the old SVG weapon — not in the overlay, and not in
  // the fallback either.
  const cutoutUrl = golemCutoutForWeapon(props.weapon);
  // Foreground grip layer for this weapon, if it has one (Revision C:
  // Crystal Sword + rollout) — the gripping hand + handle, layered
  // above the cutout blade. A weapon with a cutout but no grip layer
  // (Spiked Shield) keeps the Revision B look (blade only).
  const gripUrl = golemGripForWeapon(props.weapon);
  // Static grip layer for a two-handed weapon (8 Dec 2026, v14:
  // Stone Mace only) — the LEFT fist, which belongs to the static
  // left forearm and must NOT rotate with the arm group. Rendered
  // outside every rotating group below, at the same anchor as the
  // primary grip, so it stays glued to the left forearm through the
  // whole swing. Undefined for one-handed weapons.
  const staticGripUrl = golemStaticGripForWeapon(props.weapon);
  // Second cutout/grip pair (Twin Crystal Swords: left-hand sword).
  const cutoutUrl2 = golemCutout2ForWeapon(props.weapon);
  const gripUrl2 = golemGrip2ForWeapon(props.weapon);
  // Per-weapon cutout geometry (anchor, heights, grip fractions),
  // measured from the weapon's own assets (WEAPON_CUTOUT_GEOMETRY
  // in shared/daily.ts). Defaults to the Crystal Sword geometry.
  const geo = geometryForWeapon(props.weapon);

  // Weapon swing (8 Dec 2026, v13): boss-attack id from FightScreen.
  // The swing groups below are keyed on it so the swing restarts on
  // every BOSS attack (a new telegraph) and spans the 1.5s telegraph;
  // the class picks the basic or heavy arc. The class is only applied
  // after the first boss attack (swingKey > 0). Player clicks do NOT
  // trigger this — the golem's weapon only moves when the golem
  // itself attacks.
  const swingKey = props.swingKey ?? 0;
  const swingClass =
    swingKey > 0
      ? props.swingHeavy
        ? 'golem-weapon-swing-boss-heavy'
        : 'golem-weapon-swing-boss'
      : undefined;

  // Image failed for good: stay on the SVG for this state. Other states
  // still try their own sprite. A cutout weapon falls back to bare
  // fists (weapon={null}) — the old flat SVG weapon must never appear
  // for it. Weapons without a cutout keep the previous fallback.
  if (failed) {
    return cutoutUrl !== undefined ? (
      <GolemSvg {...props} weapon={null} />
    ) : (
      <GolemSvg {...props} />
    );
  }

  // The src on screen: the new sprite once it is loaded, else the
  // previous sprite (never the SVG mid-fight, never blank after the
  // first paint). Derived during render so no effect sets state
  // synchronously.
  const displaySrc = loadedSrcs.has(src) ? src : shownSrc;
  // Arm layer on screen (same pattern as the base).
  const displayArmSrc =
    armSrc !== undefined
      ? loadedSrcs.has(armSrc)
        ? armSrc
        : shownArmSrc
      : null;
  // LEFT arm layer on screen (same pattern as the base).
  const displayLeftArmSrc =
    leftArmSrc !== undefined
      ? loadedSrcs.has(leftArmSrc)
        ? leftArmSrc
        : shownLeftArmSrc
      : null;

  // Arm swing (11 Dec 2026 pilot): the arm + sword rotate together
  // around the SHOULDER (ARM_SHOULDER_PIVOT), so the fist never
  // twists away from the forearm. Same trigger as the v10 weapon
  // swing (boss-attack id + heavy flag); only the pivot and the arc
  // differ (smaller angles — the arm is longer than the blade, so
  // the fist travels farther per degree). Boss timing (v13): the
  // swing spans the 1.5s telegraph.
  const armSwingClass =
    swingKey > 0
      ? props.swingHeavy
        ? 'golem-arm-swing-boss-heavy'
        : 'golem-arm-swing-boss'
      : undefined;

  // LEFT arm swing (v15): same trigger and 1.5s telegraph timing as
  // the right arm swing, but the arc is mirrored — the left arm
  // winds up CLOCKWISE (+70°/+85°) across the chest and slams back
  // counter-clockwise (-45°/-60°), so the left fist (which holds the
  // weapon) travels across the body instead of away from it.
  const leftArmSwingClass =
    swingKey > 0
      ? props.swingHeavy
        ? 'golem-arm-left-swing-boss-heavy'
        : 'golem-arm-left-swing-boss'
      : undefined;

  // Cutout + grip layers for one weapon pair, as a reusable fragment.
  // The pair is rendered inside the arm swing group when it rides the
  // right arm, and static (outside the group) when it is a left-hand
  // pair — the imgs are identical either way, only the parent differs.
  // The grip <img> is rendered AFTER the cutout <img>, so the hand is
  // IN FRONT of the handle and the blade — never behind the sword.
  const primaryPair = (
    <>
      <img
        src={cutoutUrl}
        alt=""
        draggable={false}
        className="pointer-events-none absolute"
        style={{
          left: geo.primary.anchorLeft,
          top: geo.primary.anchorTop,
          height: geo.primary.cutoutHeight,
          width: 'auto',
          transform: `translate(-${geo.primary.cutoutGripX}, -${geo.primary.cutoutGripY})`,
          transformOrigin: `${geo.primary.cutoutGripX} ${geo.primary.cutoutGripY}`,
        }}
        aria-hidden="true"
      />
      {gripUrl !== undefined &&
        geo.primary.gripHeight !== null &&
        geo.primary.gripGripX !== null &&
        geo.primary.gripGripY !== null && (
          <img
            src={gripUrl}
            alt=""
            draggable={false}
            className="pointer-events-none absolute"
            style={{
              left: geo.primary.anchorLeft,
              top: geo.primary.anchorTop,
              height: geo.primary.gripHeight,
              width: 'auto',
              transform: `translate(-${geo.primary.gripGripX}, -${geo.primary.gripGripY})`,
              transformOrigin: `${geo.primary.gripGripX} ${geo.primary.gripGripY}`,
            }}
            aria-hidden="true"
          />
        )}
    </>
  );
  // Second pair (Twin Crystal Swords: left-hand sword). Null when the
  // weapon has only one pair.
  const secondPair =
    cutoutUrl2 !== undefined && geo.second !== undefined ? (
      <>
        <img
          src={cutoutUrl2}
          alt=""
          draggable={false}
          className="pointer-events-none absolute"
          style={{
            left: geo.second.anchorLeft,
            top: geo.second.anchorTop,
            height: geo.second.cutoutHeight,
            width: 'auto',
            transform: `translate(-${geo.second.cutoutGripX}, -${geo.second.cutoutGripY})`,
            transformOrigin: `${geo.second.cutoutGripX} ${geo.second.cutoutGripY}`,
          }}
          aria-hidden="true"
        />
        {gripUrl2 !== undefined &&
          geo.second.gripHeight !== null &&
          geo.second.gripGripX !== null &&
          geo.second.gripGripY !== null && (
            <img
              src={gripUrl2}
              alt=""
              draggable={false}
              className="pointer-events-none absolute"
              style={{
                left: geo.second.anchorLeft,
                top: geo.second.anchorTop,
                height: geo.second.gripHeight,
                width: 'auto',
                transform: `translate(-${geo.second.gripGripX}, -${geo.second.gripGripY})`,
                transformOrigin: `${geo.second.gripGripX} ${geo.second.gripGripY}`,
              }}
              aria-hidden="true"
            />
          )}
      </>
    ) : null;
  // Which pairs ride the RIGHT arm group (right-hand, anchor < 50%
  // left) and which sit static in the left fist (left-hand, anchor >
  // 50% left). A left-hand pair cannot orbit the right shoulder
  // pivot — it stays gripped in the static left fist and the right
  // arm swings empty (a punch) on boss attacks. This only applies in
  // the right-arm branch: Spiked Chain and Crystal Scythe are
  // left-hand too but ride the LEFT arm group instead (v15), so the
  // only left-hand pair that sits static here is Twin's second
  // sword. Left-hand pairs: Spiked Chain (74%), Crystal Scythe
  // (82%), Twin second pair (82%).
  const primaryInArm = isRightSideAnchor(geo.primary.anchorLeft);
  const secondInArm =
    geo.second !== undefined && isRightSideAnchor(geo.second.anchorLeft);

  return (
    <div className="relative h-full w-full">
      {/* While the first sprite is still loading, render nothing —
        the old SVG character must NOT show at game start (5 Dec 2026
        phone playtest: it showed for seconds on 4G while the sprite
        downloaded). Sprites are preloaded from the lobby/splash, so
        this gap is brief; on permanent failure the early return above
        shows the SVG instead. */}
      {displaySrc !== null && (
        <img
          src={displaySrc}
          alt="Golem"
          draggable={false}
          style={{
            transform: GOLEM_SPRITE_TRANSFORM,
            transformOrigin: GOLEM_SPRITE_TRANSFORM_ORIGIN,
          }}
          className={`pointer-events-none absolute inset-0 h-full w-full object-contain ${stateClass(props.visualState)} ${
            // Core exposed: the dark rock body loses its bright purple
            // spikes, so it reads as a shadow against the dark arena.
            // A small brightness lift keeps it readable in that state.
            props.coreExposed ? 'brightness-125' : ''
          }`}
        />
      )}
      {/* Weapon overlay — the wrapper carries the same sprite
       * transform so the weapon stays gripped on the fist after the
       * scale-up (the fist moves with the img).
       *
       * Cutout weapons (A3: Crystal Sword + the 11-weapon rollout,
       * 7 Dec 2026): the transparent cutout <img> sits over the base
       * sprite in EVERY state — intact, spike broken, and core
       * exposed — so the weapon is pixel-identical across states.
       * The cutout is the weapon in its native pose from the
       * approved full-body render, so NO rotation is applied — the
       * pose is baked into the image. The grip lands on the anchor
       * from WEAPON_CUTOUT_GEOMETRY (Crystal Sword: the golem's
       * RIGHT fist at (18%, 70%) of the container). The full-body
       * weapon render and the SVG overlay are never used for a
       * cutout weapon, so the old flat weapon can never appear
       * for it. Twin Crystal Swords renders a second pair at the
       * left fist (see below). */}
      {props.weapon && displaySrc !== null && cutoutUrl !== undefined && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            transform: GOLEM_SPRITE_TRANSFORM,
            transformOrigin: GOLEM_SPRITE_TRANSFORM_ORIGIN,
          }}
          aria-hidden="true"
        >
          {effectiveUseLeftArm ? (
            <>
              {/* LEFT arm swing group (v15, 8 Dec 2026): the left arm +
               * weapon rotate together around the LEFT SHOULDER
               * (transform-origin = ARM_LEFT_SHOULDER_PIVOT), so the
               * fist never twists away from the forearm — the arm,
               * the fist and the weapon move as one rigid limb, like
               * a Minecraft Iron Golem. The left arm img fills the
               * container (same transform as the base sprite, so it
               * aligns with the body at rest); the left-hand cutout
               * + grip sit at the fist anchor, as before, so they
               * travel with the fist. Keyed on the boss-attack id so
               * the swing restarts on every boss attack; the
               * keyframes start and end at rotate(0), so the rest
               * pose is unchanged. The right arm is baked into the
               * body (static) for these weapons — it never swings.
               * Only Spiked Chain and Crystal Scythe reach this
               * branch; both have a left-hand primary pair and no
               * second pair. */}
              <div
                key={`leftarm-${swingKey}`}
                className={leftArmSwingClass}
                style={{
                  position: 'absolute',
                  inset: 0,
                  transformOrigin: `${ARM_LEFT_SHOULDER_PIVOT.left} ${ARM_LEFT_SHOULDER_PIVOT.top}`,
                }}
                aria-hidden="true"
              >
                {displayLeftArmSrc !== null && (
                  <img
                    src={displayLeftArmSrc}
                    alt=""
                    draggable={false}
                    className="pointer-events-none absolute inset-0 h-full w-full object-contain"
                    aria-hidden="true"
                  />
                )}
                {primaryPair}
              </div>
            </>
          ) : effectiveUseArm ? (
            <>
              {/* Arm-layer swing group (11 Dec 2026 pilot): the arm +
               * sword rotate together around the SHOULDER
               * (transform-origin = ARM_SHOULDER_PIVOT), so the fist
               * never twists away from the forearm — the arm, the
               * fist and the sword move as one rigid limb, like a
               * Minecraft Iron Golem. The arm img fills the container
               * (same transform as the base sprite, so it aligns with
               * the body at rest); a right-hand cutout + grip sit at
               * the fist anchor, as before, so they travel with the
               * fist. Keyed on the boss-attack id so the swing
               * restarts on every boss attack; the keyframes start
               * and end at rotate(0), so the rest pose is unchanged.
               * A left-hand pair does NOT ride here — it sits static
               * in the left fist below, and the right arm swings empty
               * (a punch) on boss attacks. Only Twin Crystal Swords'
               * second sword can reach this branch as a left-hand
               * pair (Spiked Chain and Crystal Scythe ride the LEFT
               * arm instead, v15). */}
              <div
                key={`arm-${swingKey}`}
                className={armSwingClass}
                style={{
                  position: 'absolute',
                  inset: 0,
                  transformOrigin: `${ARM_SHOULDER_PIVOT.left} ${ARM_SHOULDER_PIVOT.top}`,
                }}
                aria-hidden="true"
              >
                {displayArmSrc !== null && (
                  <img
                    src={displayArmSrc}
                    alt=""
                    draggable={false}
                    className="pointer-events-none absolute inset-0 h-full w-full object-contain"
                    aria-hidden="true"
                  />
                )}
                {primaryInArm && primaryPair}
                {secondInArm && secondPair}
              </div>
              {/* Left-hand pairs sit static in the left fist (outside
               * the arm group) — they cannot orbit the right shoulder
               * pivot. The grip stays on the fist because nothing
               * rotates. */}
              {!primaryInArm && primaryPair}
              {!secondInArm && secondPair}
            </>
          ) : (
            <>
              {/* Weapon swing group (8 Dec 2026, v13): the cutout + grip
               * rotate together around the GRIP (transform-origin = the
               * anchor, i.e. the fist the weapon is gripped in). This is
               * the FALLBACK when the arm layer failed to load — the
               * boss-attack trigger and 1.5s telegraph timing match the
               * arm swing, so the fallback reads the same way. The
               * keyframes start and end at rotate(0), so the rest pose
               * is unchanged. The two groups have distinct keys (w1/w2)
               * so React never sees duplicate sibling keys. */}
              <div
                key={`w1-${swingKey}`}
                className={swingClass}
                style={{
                  position: 'absolute',
                  inset: 0,
                  transformOrigin: `${geo.primary.anchorLeft} ${geo.primary.anchorTop}`,
                }}
                aria-hidden="true"
              >
                {primaryPair}
              </div>
              {/* Second swing group (Twin Crystal Swords: left-hand sword).
               * Same pattern as the primary pair, at its own anchor (the
               * base sprite's left fist) — it rotates around ITS OWN grip,
               * not the primary one, so the two swords swing in sync
               * without orbiting each other. */}
              {cutoutUrl2 !== undefined && geo.second !== undefined && (
                <div
                  key={`w2-${swingKey}`}
                  className={swingClass}
                  style={{
                    position: 'absolute',
                    inset: 0,
                    transformOrigin: `${geo.second.anchorLeft} ${geo.second.anchorTop}`,
                  }}
                  aria-hidden="true"
                >
                  {secondPair}
                </div>
              )}
            </>
          )}
          {/* Static grip (8 Dec 2026, v14: Stone Mace only) — the LEFT
           * fist of a two-handed grip. Rendered OUTSIDE every rotating
           * group above (arm group and fallback swing groups), at the
           * same anchor/size/transform as the primary grip, so it never
           * rotates and stays glued to the static left forearm through
           * the whole swing. Rendered after the groups so it sits above
           * the cutout handle, like the primary grip does. At rest it
           * composites with the (right-fist-only) primary grip to
           * exactly the original two-handed grip. */}
          {staticGripUrl !== undefined &&
            geo.primary.gripHeight !== null &&
            geo.primary.gripGripX !== null &&
            geo.primary.gripGripY !== null && (
              <img
                src={staticGripUrl}
                alt=""
                draggable={false}
                className="pointer-events-none absolute"
                style={{
                  left: geo.primary.anchorLeft,
                  top: geo.primary.anchorTop,
                  height: geo.primary.gripHeight,
                  width: 'auto',
                  transform: `translate(-${geo.primary.gripGripX}, -${geo.primary.gripGripY})`,
                  transformOrigin: `${geo.primary.gripGripX} ${geo.primary.gripGripY}`,
                }}
                aria-hidden="true"
              />
            )}
        </div>
      )}
      {props.weapon &&
        displaySrc !== null &&
        cutoutUrl === undefined &&
        !isWeaponSprite(displaySrc) && (
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              transform: GOLEM_SPRITE_TRANSFORM,
              transformOrigin: GOLEM_SPRITE_TRANSFORM_ORIGIN,
            }}
            aria-hidden="true"
          >
            <svg
              viewBox="-40 -100 80 100"
              className="pointer-events-none absolute"
              style={{
                left: '76%',
                top: '70%',
                width: '40%',
                aspectRatio: '80 / 100',
                transform: 'translate(-50%, -100%)',
              }}
              aria-hidden="true"
            >
              <g transform="rotate(-28)">
                <WeaponShape weapon={props.weapon} />
              </g>
            </svg>
          </div>
        )}
    </div>
  );
};

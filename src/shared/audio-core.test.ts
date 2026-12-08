import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  clampVolume,
  shouldPlayTap,
  parseStoredVolumes,
  tapPlaybackRate,
  shouldInterruptVoice,
  shouldDropVoiceForBuffering,
  shouldClearVoiceOnPlayError,
  sfxPoolDecision,
  VOICE_PRIORITIES,
  SFX_PRIORITIES,
  DEFAULT_VOLUMES,
  TAP_MIN_INTERVAL_MS,
} from './audio-core.ts';

describe('clampVolume', () => {
  it('keeps in-range values and clamps out-of-range ones', () => {
    assert.equal(clampVolume(0), 0);
    assert.equal(clampVolume(1), 1);
    assert.equal(clampVolume(0.5), 0.5);
    assert.equal(clampVolume(-0.5), 0);
    assert.equal(clampVolume(1.5), 1);
    assert.equal(clampVolume(Number.NaN), 0);
    assert.equal(clampVolume(Number.POSITIVE_INFINITY), 0);
  });
});

describe('shouldPlayTap', () => {
  it('plays the first tap and any tap after the minimum interval', () => {
    assert.equal(shouldPlayTap(0, 1000), true);
    assert.equal(shouldPlayTap(1000, 1000 + TAP_MIN_INTERVAL_MS), true);
    assert.equal(shouldPlayTap(1000, 1000 + TAP_MIN_INTERVAL_MS + 1), true);
  });

  it('blocks a tap inside the minimum interval (overlap / duplicate guard)', () => {
    assert.equal(shouldPlayTap(1000, 1000), false);
    assert.equal(shouldPlayTap(1000, 1000 + TAP_MIN_INTERVAL_MS - 1), false);
    assert.equal(shouldPlayTap(1000, 1059), false);
  });

  it('never blocks forever when the clock moves backwards', () => {
    assert.equal(shouldPlayTap(2000, 1000), true);
  });
});

describe('tapPlaybackRate', () => {
  it('stays within ±3% of 1.0', () => {
    assert.equal(tapPlaybackRate(() => 0), 0.97);
    assert.equal(tapPlaybackRate(() => 1), 1.03);
    assert.equal(tapPlaybackRate(() => 0.5), 1.0);
  });
});

describe('shouldDropVoiceForBuffering', () => {
  it('drops an equal-priority line when the current line is still buffering', () => {
    // VO01 prepareBattle (6) buffering, VO02 golemAwakens (6) fires:
    // the new line must wait instead of aborting the pending load.
    assert.equal(shouldDropVoiceForBuffering(6, true, 6), true);
    // A combo callout must not cut off a buffering armor-shattered line.
    assert.equal(shouldDropVoiceForBuffering(5, true, 6), true);
  });

  it('drops a lower-priority line when the current line is still buffering', () => {
    assert.equal(shouldDropVoiceForBuffering(3, true, 6), true); // golem-defeated buffering, double-hit waits
    assert.equal(shouldDropVoiceForBuffering(1, true, 6), true); // victory buffering, double-hit waits
  });

  it('allows a strictly more important line to interrupt a buffering line', () => {
    assert.equal(shouldDropVoiceForBuffering(6, true, 1), false); // victory cuts in over prepareBattle
    assert.equal(shouldDropVoiceForBuffering(6, true, 3), false); // golem-defeated cuts in over a combo line
    assert.equal(shouldDropVoiceForBuffering(5, true, 4), false); // core-exposed cuts in over armor-shattered
  });

  it('never drops when nothing is buffering', () => {
    assert.equal(shouldDropVoiceForBuffering(6, false, 6), false);
    assert.equal(shouldDropVoiceForBuffering(1, false, 6), false);
    assert.equal(shouldDropVoiceForBuffering(null, false, 6), false);
  });

  it('never drops when no line owns the channel yet', () => {
    assert.equal(shouldDropVoiceForBuffering(null, true, 6), false);
    assert.equal(shouldDropVoiceForBuffering(null, true, 1), false);
  });
});

describe('shouldInterruptVoice', () => {
  it('plays when nothing is sounding', () => {
    assert.equal(shouldInterruptVoice(null, false, 6), true);
    assert.equal(shouldInterruptVoice(3, false, 6), true);
  });

  it('a lower-priority line never interrupts a more important one', () => {
    assert.equal(shouldInterruptVoice(1, true, 6), false); // victory playing, double-hit waits
    assert.equal(shouldInterruptVoice(3, true, 6), false); // golem-defeated playing
    assert.equal(shouldInterruptVoice(4, true, 6), false); // core-exposed playing
  });

  it('higher (or equal) priority interrupts', () => {
    assert.equal(shouldInterruptVoice(6, true, 1), true); // victory interrupts double-hit
    assert.equal(shouldInterruptVoice(6, true, 6), true); // triple-hit supersedes double-hit
    assert.equal(shouldInterruptVoice(3, true, 1), true); // victory interrupts golem-defeated
  });
});

// Voice play-error ownership (6 Dec 2026 AbortError regression).
// Simulates the VO11 golem-defeated -> VO10 victory interruption at
// the decision level: VO11 starts (generation 1, priority 3, music
// ducked), VO10 interrupts it (generation 2, priority 1), VO11's
// play() promise rejects with AbortError. The stale promise must not
// clear VO10's priority or ducking; only a genuine failure of the
// current line may clean up.
describe('shouldClearVoiceOnPlayError', () => {
  const abortError = Object.assign(new Error('The play() request was interrupted'), {
    name: 'AbortError',
  });
  const notAllowedError = Object.assign(new Error('play() failed'), {
    name: 'NotAllowedError',
  });

  it('a stale AbortError never clears the channel', () => {
    // VO11 (generation 1) interrupted by VO10 (generation 2).
    assert.equal(shouldClearVoiceOnPlayError(abortError, 1, 2), false);
  });

  it('a stale real error never clears the channel either', () => {
    // Even a genuine failure of the old line must not touch the new
    // line's state — the newer generation owns the channel.
    assert.equal(shouldClearVoiceOnPlayError(notAllowedError, 1, 2), false);
  });

  it('a current AbortError never clears the channel', () => {
    // An AbortError is an interruption, not a failure, even if no
    // newer line has started yet.
    assert.equal(shouldClearVoiceOnPlayError(abortError, 2, 2), false);
  });

  it('a genuine failure of the current line clears the channel', () => {
    assert.equal(shouldClearVoiceOnPlayError(notAllowedError, 2, 2), true);
    // A bare rejection (no error object) of the current line also clears.
    assert.equal(shouldClearVoiceOnPlayError(null, 2, 2), true);
    assert.equal(shouldClearVoiceOnPlayError(undefined, 2, 2), true);
  });

  it('the full VO11 -> VO10 sequence keeps VO10 owning the channel', () => {
    // VO11 starts: generation 1, priority 3 (ducking on).
    let currentPriority: number | null = VOICE_PRIORITIES.golemDefeated;
    let ducked = true;
    let currentGeneration = 1;
    assert.equal(currentPriority, VOICE_PRIORITIES.golemDefeated);
    assert.equal(ducked, true);
    assert.equal(currentGeneration, 1);
    // VO10 interrupts: generation 2, priority 1 (ducking stays on).
    currentPriority = VOICE_PRIORITIES.victory;
    currentGeneration = 2;
    // VO11's play() rejects with AbortError (stale generation 1).
    if (shouldClearVoiceOnPlayError(abortError, 1, currentGeneration)) {
      currentPriority = null;
      ducked = false;
    }
    assert.equal(currentPriority, VOICE_PRIORITIES.victory); // still VO10's priority
    assert.equal(ducked, true); // ducking stays on during VO10
    // A low-priority combo line cannot interrupt VO10 afterwards.
    assert.equal(shouldInterruptVoice(currentPriority, true, 6), false);
    // VO10 ends naturally: the channel clears (ended path).
    currentPriority = null;
    ducked = false;
    assert.equal(currentPriority, null);
    assert.equal(ducked, false);
  });

  it('a real failure of the current line lets the next line start cleanly', () => {
    // VO10 (generation 2) fails genuinely: the channel clears, so a
    // later line is not blocked by a stale priority.
    assert.equal(shouldClearVoiceOnPlayError(notAllowedError, 2, 2), true);
    assert.equal(shouldInterruptVoice(null, false, 6), true);
  });
});

describe('sfxPoolDecision', () => {
  it('plays while a slot is free', () => {
    assert.deepEqual(sfxPoolDecision([], 7, 4), { action: 'play' });
    assert.deepEqual(sfxPoolDecision([7, 7, 7], 7, 4), { action: 'play' });
  });

  it('skips when the pool is full and the new sound does not outrank the worst', () => {
    assert.deepEqual(sfxPoolDecision([5, 5, 5, 5], 7, 4), { action: 'skip' });
    assert.deepEqual(sfxPoolDecision([2, 5, 5, 5], 7, 4), { action: 'skip' });
  });

  it('steals the lowest-priority slot when the new sound outranks it', () => {
    assert.deepEqual(sfxPoolDecision([5, 5, 5, 5], 2, 4), {
      action: 'steal',
      stealPriority: 5,
    });
    assert.deepEqual(sfxPoolDecision([7, 7, 7, 7], 5, 4), {
      action: 'steal',
      stealPriority: 7,
    });
  });
});

describe('priorities', () => {
  it('victory outranks golem-defeated outranks combo lines; tap is lowest', () => {
    assert.equal(VOICE_PRIORITIES.victory, 1);
    assert.equal(VOICE_PRIORITIES.youHaveFallen, 1);
    assert.equal(VOICE_PRIORITIES.golemDefeated, 3);
    assert.equal(VOICE_PRIORITIES.doubleHit, 6);
    assert.equal(VOICE_PRIORITIES.tripleHit, 6);
    assert.equal(SFX_PRIORITIES.coreExplosion, 2);
    assert.equal(SFX_PRIORITIES.crystalBreaking, 4);
    assert.equal(SFX_PRIORITIES.tap, 7);
  });
});

describe('parseStoredVolumes', () => {
  it('returns defaults when nothing is stored', () => {
    assert.deepEqual(parseStoredVolumes(null), DEFAULT_VOLUMES);
  });

  it('returns stored values when they are valid', () => {
    assert.deepEqual(
      parseStoredVolumes(JSON.stringify({ music: 0.1, sfx: 0.5, voice: 1 })),
      { music: 0.1, sfx: 0.5, voice: 1 }
    );
  });

  it('falls back per channel on corrupt, partial, or out-of-range values', () => {
    assert.deepEqual(parseStoredVolumes('not json'), DEFAULT_VOLUMES);
    assert.deepEqual(parseStoredVolumes(JSON.stringify([1, 2, 3])), DEFAULT_VOLUMES);
    assert.deepEqual(parseStoredVolumes(JSON.stringify({ music: 2 })), {
      ...DEFAULT_VOLUMES,
      music: 1,
    });
    assert.deepEqual(parseStoredVolumes(JSON.stringify({ sfx: 'loud' })), DEFAULT_VOLUMES);
    assert.deepEqual(parseStoredVolumes(JSON.stringify({ voice: -1 })), {
      ...DEFAULT_VOLUMES,
      voice: 0,
    });
  });
});

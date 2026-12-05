import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  clampVolume,
  shouldPlayTap,
  parseStoredVolumes,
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

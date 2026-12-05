// Daily Golem — independent volume controls (Music / SFX / Voice).
// Compact header dropdown: the button matches the Music toggle style,
// the panel overlays the content below so the one-viewport fight
// layout is untouched. Volumes live in the shared audio manager
// (src/client/audio.ts) and persist in localStorage.

import { useState, useSyncExternalStore } from 'react';
import {
  getVolumes,
  setVolume,
  subscribeVolumes,
} from '../audio';
import type { AudioChannel } from '../audio';

const CHANNELS: { channel: AudioChannel; label: string }[] = [
  { channel: 'music', label: 'Music' },
  { channel: 'sfx', label: 'SFX' },
  { channel: 'voice', label: 'Voice' },
];

export const AudioControls = () => {
  const volumes = useSyncExternalStore(subscribeVolumes, getVolumes);
  const [open, setOpen] = useState(false);

  return (
    <div className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-label="Audio volume controls"
        onClick={() => setOpen((o) => !o)}
        className="cursor-pointer rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-white transition-colors hover:bg-white/20"
      >
        Audio
      </button>
      {open && (
        <>
          {/* Backdrop: tap anywhere outside to close. */}
          <button
            type="button"
            aria-label="Close audio controls"
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-40 cursor-default"
          />
          <div className="absolute right-0 z-50 mt-2 w-56 rounded-xl bg-stone-800 p-3 shadow-xl">
            {CHANNELS.map(({ channel, label }) => (
              <label
                key={channel}
                className="mb-2 flex items-center gap-2 text-xs font-bold text-white last:mb-0"
              >
                <span className="w-11 shrink-0">{label}</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(volumes[channel] * 100)}
                  onChange={(e) =>
                    setVolume(channel, Number(e.target.value) / 100)
                  }
                  className="min-w-0 flex-1 cursor-pointer accent-amber-400"
                />
                <span className="w-9 shrink-0 text-right text-gray-300">
                  {Math.round(volumes[channel] * 100)}%
                </span>
              </label>
            ))}
          </div>
        </>
      )}
    </div>
  );
};

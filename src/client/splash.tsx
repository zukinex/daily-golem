import './index.css';

import { context, requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import {
  GOLEM_SPRITE_URLS,
  SPRITE_URLS,
  preloadSprites,
} from './components/spriteAssets';

export const Splash = () => {
  // Warm the sprite cache while the player reads the splash, so the
  // golem art is ready the moment the game expands (5 Dec 2026: the
  // old SVG character showed for seconds at game start on a slow
  // connection because preloading only started at fight mount).
  useEffect(() => {
    preloadSprites([
      ...GOLEM_SPRITE_URLS,
      SPRITE_URLS.playerIdle,
      SPRITE_URLS.arenaBg,
    ]);
  }, []);
  return (
    <div className="flex relative flex-col justify-center items-center min-h-screen gap-4 bg-stone-900">
      <div className="flex flex-col items-center gap-2 px-4">
        <h1 className="text-3xl font-bold text-center text-white">Daily Golem</h1>
        <p className="text-base text-center text-gray-300">
          A new boss every day, the same for all players.
          <br />
          Beat it before the 5 minutes run out, {context.username ?? 'player'}!
        </p>
        <p className="text-sm text-center text-amber-300">
          Click the golem to attack · break 2 spikes · open the golden core
        </p>
      </div>
      <div className="flex items-center justify-center mt-5">
        <button
          className="flex items-center justify-center bg-[#d93900] text-white w-auto h-12 rounded-full cursor-pointer transition-colors px-6 text-lg font-bold hover:bg-[#c23300]"
          onClick={(e) => requestExpandedMode(e.nativeEvent, 'game')}
        >
          Tap to Play
        </button>
      </div>
      <footer className="absolute bottom-4 left-1/2 -translate-x-1/2 text-[0.8em] text-gray-500 text-center px-4">
        2D port of Crystal Golem · 1 fight per day · daily streak &amp; leaderboard
      </footer>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);

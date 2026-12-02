import './index.css';

import { context, requestExpandedMode } from '@devvit/web/client';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

export const Splash = () => {
  return (
    <div className="flex relative flex-col justify-center items-center min-h-screen gap-4 bg-stone-900">
      <div className="flex flex-col items-center gap-2 px-4">
        <h1 className="text-3xl font-bold text-center text-white">Daily Golem</h1>
        <p className="text-base text-center text-gray-300">
          Satu boss baru tiap hari, sama untuk semua pemain.
          <br />
          Kalahkan dia sebelum 5 menit habis, {context.username ?? 'pemain'}!
        </p>
        <p className="text-sm text-center text-amber-300">
          Klik golem untuk menyerang · pecahkan 2 spike · buka core emas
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
        Port 2D dari Crystal Golem · 1 fight per hari · streak &amp; leaderboard harian
      </footer>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);

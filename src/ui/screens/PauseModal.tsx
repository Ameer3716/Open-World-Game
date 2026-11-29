import React from 'react';
import { Play, RotateCcw, SlidersHorizontal, LogOut } from 'lucide-react';
import type { GameSnapshot } from '../../game/ui-bridge/UIBridge';

interface PauseModalProps {
  snapshot: GameSnapshot;
  onResume: () => void;
  onOpenSettings: () => void;
  onResetPosition: () => void;
  onReturnToTitle: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  snapshot,
  onResume,
  onOpenSettings,
  onResetPosition,
  onReturnToTitle,
}) => {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/65 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="pause-title"
        className="w-full max-w-sm rounded-lg bg-neutral-950 border border-white/15 p-6 shadow-2xl"
      >
        <h2 id="pause-title" className="font-display text-3xl font-bold tracking-wide text-white mb-1">
          PAUSED
        </h2>
        <p className="text-xs text-stone-400 mb-5">
          Solis Coast · {snapshot.backend === 'webgpu' ? 'WebGPU' : 'WebGL 2'} · {snapshot.quality.toUpperCase()}
        </p>

        <div className="grid grid-cols-2 gap-2.5 mb-5">
          <div className="rounded bg-neutral-900 border border-white/10 p-3">
            <div className="text-[11px] text-stone-400">Frame Rate</div>
            <div className="font-mono-tabular text-lg font-semibold text-white">{snapshot.fps} FPS</div>
          </div>
          <div className="rounded bg-neutral-900 border border-white/10 p-3">
            <div className="text-[11px] text-stone-400">Draw Calls</div>
            <div className="font-mono-tabular text-lg font-semibold text-white">{snapshot.drawCalls}</div>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-md bg-amber-500 hover:bg-amber-400 text-neutral-950 font-semibold text-sm transition-colors cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Resume</span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-md bg-neutral-900 hover:bg-neutral-800 border border-white/12 text-stone-200 font-medium text-sm transition-colors cursor-pointer"
          >
            <SlidersHorizontal className="w-4 h-4 text-amber-400" />
            <span>Graphics &amp; Asset Settings</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onResetPosition();
              onResume();
            }}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-md bg-neutral-900 hover:bg-neutral-800 border border-white/12 text-stone-200 font-medium text-sm transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reset Position</span>
          </button>

          <button
            type="button"
            onClick={onReturnToTitle}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-md bg-transparent hover:bg-white/5 border border-white/10 text-stone-300 font-medium text-sm transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Return to Title</span>
          </button>
        </div>
      </div>
    </div>
  );
};

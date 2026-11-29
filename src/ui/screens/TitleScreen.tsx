import React from 'react';
import { SlidersHorizontal, Play } from 'lucide-react';
import type { QualityLevel } from '../../game/config/config';
import type { GameSnapshot } from '../../game/ui-bridge/UIBridge';

interface TitleScreenProps {
  snapshot: GameSnapshot;
  onStart: () => void;
  onOpenSettings: () => void;
  onSelectQuality: (q: QualityLevel) => void;
}

const QUALITY_OPTIONS: Array<{ id: QualityLevel; label: string }> = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
];

export const TitleScreen: React.FC<TitleScreenProps> = ({
  snapshot,
  onStart,
  onOpenSettings,
  onSelectQuality,
}) => {
  return (
    <div
      className="fixed inset-0 z-20 flex flex-col justify-between p-6 md:p-12 pointer-events-none"
      style={{
        background:
          'linear-gradient(90deg, rgba(8,11,16,0.72) 0%, rgba(8,11,16,0.34) 38%, rgba(8,11,16,0.0) 64%)',
      }}
    >
      {/* Top bar: subtle renderer capability & quality switcher */}
      <div className="flex items-center justify-between pointer-events-auto">
        <div className="text-xs tracking-wider uppercase text-stone-300 font-medium">
          <span>Open-World City</span>
          <span className="mx-2 text-stone-500">·</span>
          <span className="font-mono-tabular text-amber-300">
            {snapshot.backend === 'webgpu' ? 'WebGPU' : 'WebGL 2'}
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenSettings}
          className="flex items-center gap-2 px-3.5 py-2 rounded-md bg-neutral-900/90 border border-white/15 text-xs font-medium text-stone-200 hover:bg-neutral-800 transition-colors cursor-pointer"
          aria-label="Open graphics settings"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-amber-400" />
          <span>Settings</span>
        </button>
      </div>

      {/* Main left-anchored title lockup over negative space */}
      <div className="max-w-lg my-auto pointer-events-auto">
        <svg
          viewBox="0 0 420 118"
          className="w-72 md:w-96 h-auto mb-5"
          role="img"
          aria-label="Solis Coast"
        >
          <rect x="0" y="10" width="46" height="4" fill="#F59E0B" />
          <text
            x="0"
            y="62"
            fill="#F8FAFC"
            fontFamily="'Barlow Condensed', sans-serif"
            fontWeight="700"
            fontSize="60"
            letterSpacing="3"
          >
            SOLIS COAST
          </text>
          <text
            x="2"
            y="92"
            fill="#CBD5E1"
            fontFamily="'Plus Jakarta Sans', sans-serif"
            fontWeight="500"
            fontSize="14"
            letterSpacing="4"
          >
            OPEN-WORLD BAYFRONT METROPOLIS
          </text>
        </svg>

        {/* Quality segmented control */}
        <div className="mb-6">
          <div className="text-xs text-stone-400 mb-2">Graphics Preset</div>
          <div className="inline-flex items-center gap-1 p-1 rounded-md bg-neutral-950/90 border border-white/12">
            {QUALITY_OPTIONS.map((opt) => {
              const active = snapshot.quality === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onSelectQuality(opt.id)}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded transition-colors cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-amber-500 text-neutral-950'
                      : 'text-stone-300 hover:text-white hover:bg-white/5'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Primary CTA */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="inline-flex items-center gap-2.5 px-7 py-3.5 rounded-md bg-amber-500 hover:bg-amber-400 text-neutral-950 font-semibold text-sm tracking-wide transition-colors cursor-pointer whitespace-nowrap"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Explore City</span>
          </button>
        </div>
      </div>

      {/* Flat borderless bottom control hint */}
      <div className="text-xs text-stone-300/90 tracking-wide">
        WASD Move · F Enter Vehicle · Shift Run · Space Jump · Drag Mouse Orbit · Esc Pause
      </div>
    </div>
  );
};

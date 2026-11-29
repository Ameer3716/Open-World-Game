import React from 'react';
import { X } from 'lucide-react';
import {
  QUALITY_PRESETS,
  TIME_OF_DAY_PRESETS,
  WEATHER_PRESETS,
  type QualityLevel,
  type TimeOfDayPreset,
  type WeatherPreset,
} from '../../game/config/config';
import type { GameSnapshot } from '../../game/ui-bridge/UIBridge';

interface SettingsModalProps {
  snapshot: GameSnapshot;
  onClose: () => void;
  onSelectQuality: (q: QualityLevel) => void;
  onSelectTimeOfDay: (t: TimeOfDayPreset) => void;
  onSelectWeather: (w: WeatherPreset) => void;
  onToggleAdaptive: (enabled: boolean) => void;
}

const QUALITIES: QualityLevel[] = ['low', 'medium', 'high'];
const TIMES_OF_DAY: TimeOfDayPreset[] = ['golden', 'noon', 'night'];
const WEATHERS: WeatherPreset[] = ['clear', 'rain'];

export const SettingsModal: React.FC<SettingsModalProps> = ({
  snapshot,
  onClose,
  onSelectQuality,
  onSelectTimeOfDay,
  onSelectWeather,
  onToggleAdaptive,
}) => {
  const activePreset = QUALITY_PRESETS[snapshot.quality];

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/72 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        className="w-full max-w-lg max-h-[88vh] overflow-y-auto rounded-lg bg-neutral-950 border border-white/15 p-6 shadow-2xl"
      >
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 id="settings-title" className="font-display text-2xl font-bold tracking-wide text-white">
              ENGINE &amp; GRAPHICS SETTINGS
            </h2>
            <p className="text-xs text-stone-400">
              Backend: {snapshot.backend === 'webgpu' ? 'WebGPU' : 'WebGL 2'} · GPU: {snapshot.gpuVendor}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-md bg-neutral-900 border border-white/10 text-stone-300 hover:text-white cursor-pointer"
            aria-label="Close settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Quality Preset Selector */}
        <div className="mb-5">
          <div className="text-xs font-medium text-stone-300 mb-2">Quality Preset</div>
          <div className="grid grid-cols-3 gap-2">
            {QUALITIES.map((q) => {
              const selected = snapshot.quality === q;
              const preset = QUALITY_PRESETS[q];
              return (
                <button
                  key={q}
                  type="button"
                  onClick={() => onSelectQuality(q)}
                  className={`py-2.5 px-3 rounded-md border text-left transition-colors cursor-pointer ${
                    selected
                      ? 'bg-amber-500 border-amber-400 text-neutral-950'
                      : 'bg-neutral-900 border-white/10 text-stone-200 hover:bg-neutral-800'
                  }`}
                >
                  <div className="text-sm font-semibold">{preset.label}</div>
                  <div className={`text-[11px] font-mono-tabular ${selected ? 'text-neutral-900' : 'text-stone-400'}`}>
                    {preset.shadowsEnabled ? `${preset.shadowMapSize}px shadows` : 'Shadows off'}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Time of Day & Weather */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5">
          <div>
            <div className="text-xs font-medium text-stone-300 mb-2">Time of Day</div>
            <div className="grid grid-cols-3 gap-1.5">
              {TIMES_OF_DAY.map((t) => {
                const selected = snapshot.timeOfDay === t;
                const cfg = TIME_OF_DAY_PRESETS[t];
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => onSelectTimeOfDay(t)}
                    className={`py-2 px-2 rounded-md border text-center text-xs font-semibold transition-colors cursor-pointer ${
                      selected
                        ? 'bg-amber-500 border-amber-400 text-neutral-950'
                        : 'bg-neutral-900 border-white/10 text-stone-200 hover:bg-neutral-800'
                    }`}
                  >
                    {cfg.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-stone-300 mb-2">Weather</div>
            <div className="grid grid-cols-2 gap-1.5">
              {WEATHERS.map((w) => {
                const selected = snapshot.weather === w;
                const cfg = WEATHER_PRESETS[w];
                return (
                  <button
                    key={w}
                    type="button"
                    onClick={() => onSelectWeather(w)}
                    className={`py-2 px-2 rounded-md border text-center text-xs font-semibold transition-colors cursor-pointer ${
                      selected
                        ? 'bg-amber-500 border-amber-400 text-neutral-950'
                        : 'bg-neutral-900 border-white/10 text-stone-200 hover:bg-neutral-800'
                    }`}
                  >
                    {cfg.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Adaptive Resolution Toggle */}
        <div className="flex items-center justify-between py-3 px-3.5 rounded-md bg-neutral-900 border border-white/10 mb-5">
          <div>
            <div className="text-sm font-medium text-white">Adaptive Resolution Scaling</div>
            <div className="text-xs text-stone-400">
              Current scale: <span className="font-mono-tabular text-stone-200">{Math.round(snapshot.resolutionScale * 100)}%</span> · Pixel ratio cap 1.5x
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={snapshot.adaptiveResolution}
            onClick={() => onToggleAdaptive(!snapshot.adaptiveResolution)}
            className={`px-3.5 py-1.5 rounded text-xs font-semibold transition-colors cursor-pointer ${
              snapshot.adaptiveResolution
                ? 'bg-amber-500 text-neutral-950'
                : 'bg-neutral-800 text-stone-300 border border-white/10'
            }`}
          >
            {snapshot.adaptiveResolution ? 'Enabled' : 'Disabled'}
          </button>
        </div>

        {/* Active Budget Summary */}
        <div className="grid grid-cols-3 gap-2.5 mb-5 text-xs">
          <div className="p-3 rounded bg-neutral-900 border border-white/10">
            <div className="text-stone-400">Draw Distance</div>
            <div className="font-mono-tabular text-sm font-semibold text-white">{activePreset.drawDistance} m</div>
          </div>
          <div className="p-3 rounded bg-neutral-900 border border-white/10">
            <div className="text-stone-400">Anisotropy</div>
            <div className="font-mono-tabular text-sm font-semibold text-white">{activePreset.textureMaxAnisotropy}x</div>
          </div>
          <div className="p-3 rounded bg-neutral-900 border border-white/10">
            <div className="text-stone-400">Triangles</div>
            <div className="font-mono-tabular text-sm font-semibold text-white">{snapshot.triangles.toLocaleString()}</div>
          </div>
        </div>

        {/* Asset Pipeline Status */}
        <div>
          <div className="flex items-center justify-between text-xs font-medium text-stone-300 mb-2">
            <span>Asset Pipeline Manifest Status</span>
            <span className="font-mono-tabular text-stone-400">
              {snapshot.fallbackAssetCount} procedural fallback(s)
            </span>
          </div>
          <div className="rounded-md bg-neutral-900 border border-white/10 divide-y divide-white/8">
            {snapshot.assetRecords.map((rec) => (
              <div key={rec.id} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                <div className="min-w-0">
                  <div className="font-medium text-stone-200 truncate">{rec.id}</div>
                  <div className="font-mono-tabular text-[11px] text-stone-500 truncate">{rec.path}</div>
                </div>
                <span
                  className={`shrink-0 font-mono-tabular text-[11px] font-medium ${
                    rec.status === 'loaded' ? 'text-emerald-400' : 'text-amber-400'
                  }`}
                >
                  {rec.status === 'loaded' ? 'Loaded' : 'Fallback'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

import React, { useMemo } from 'react';
import { Car, Compass, Pause, RotateCcw, SlidersHorizontal } from 'lucide-react';
import { GAME_CONFIG, type QualityLevel } from '../../game/config/config';
import type { GameSnapshot } from '../../game/ui-bridge/UIBridge';
import { generateBlockPlan, worldToChunkCoords } from '../../game/world/cityLayoutMath';

interface FoundationHudProps {
  snapshot: GameSnapshot;
  onPause: () => void;
  onOpenSettings: () => void;
  onResetCamera: () => void;
  onSelectQuality: (q: QualityLevel) => void;
  onToggleVehicle: () => void;
}

const QUALITY_LEVELS: Array<{ id: QualityLevel; short: string }> = [
  { id: 'low', short: 'Low' },
  { id: 'medium', short: 'Med' },
  { id: 'high', short: 'High' },
];

export const FoundationHud: React.FC<FoundationHudProps> = ({
  snapshot,
  onPause,
  onOpenSettings,
  onResetCamera,
  onSelectQuality,
  onToggleVehicle,
}) => {
  const resPercent = Math.round(snapshot.resolutionScale * 100);
  const { cx, cz } = worldToChunkCoords(snapshot.playerX, snapshot.playerZ);

  // Project surrounding 3x3 city blocks for the corner radar minimap
  const minimapBlocks = useMemo(() => {
    const blocks = [];
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        blocks.push(generateBlockPlan(cx + dx, cz + dz));
      }
    }
    return blocks;
  }, [cx, cz]);

  const mapRadiusMeters = 180;
  const viewHalf = 56;
  const toMapScale = viewHalf / mapRadiusMeters;
  const headingDeg = ((Math.PI - snapshot.cameraYaw) * 180) / Math.PI;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-4 md:p-5">
      {/* Top perimeter corners */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-left engine telemetry & quick quality switch */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-3 px-3.5 py-2 rounded-md bg-neutral-950/88 border border-white/12 text-xs text-stone-200">
          <div className="flex items-center gap-2">
            <span className="text-stone-400">Backend</span>
            <span className="font-mono-tabular font-semibold text-amber-400">
              {snapshot.backend === 'webgpu' ? 'WebGPU' : 'WebGL 2'}
            </span>
          </div>

          <span className="text-stone-600" aria-hidden="true">|</span>

          <div className="flex items-center gap-2 font-mono-tabular">
            <span className="font-semibold text-white">{snapshot.fps} FPS</span>
            <span className="text-stone-400">{snapshot.frameTimeMs.toFixed(1)} ms</span>
          </div>

          <span className="text-stone-600" aria-hidden="true">|</span>

          <div className="hidden sm:flex items-center gap-2 font-mono-tabular text-stone-300">
            <span>Scale {resPercent}%</span>
            <span className="text-stone-600">·</span>
            <span>{snapshot.drawCalls} calls</span>
            <span className="text-stone-600">·</span>
            <span>{snapshot.activeChunks} blk</span>
          </div>

          <div className="flex items-center gap-1 pl-1 border-l border-white/10">
            {QUALITY_LEVELS.map((q) => {
              const active = snapshot.quality === q.id;
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSelectQuality(q.id);
                  }}
                  className={`px-2 py-1 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-amber-500 text-neutral-950'
                      : 'text-stone-300 hover:text-white hover:bg-white/10'
                  }`}
                  aria-label={`Set quality ${q.id}`}
                >
                  {q.short}
                </button>
              );
            })}
          </div>
        </div>

        {/* Top-right compact utility buttons */}
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onResetCamera();
            }}
            className="p-2.5 rounded-md bg-neutral-950/88 border border-white/12 text-stone-200 hover:bg-neutral-900 hover:text-white transition-colors cursor-pointer"
            aria-label="Reset camera and player"
            title="Reset Position"
          >
            <RotateCcw className="w-4 h-4" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenSettings();
            }}
            className="p-2.5 rounded-md bg-neutral-950/88 border border-white/12 text-stone-200 hover:bg-neutral-900 hover:text-white transition-colors cursor-pointer"
            aria-label="Open settings"
            title="Settings"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            className="flex items-center gap-1.5 px-3 py-2 rounded-md bg-neutral-950/88 border border-white/12 text-xs font-semibold text-stone-200 hover:bg-neutral-900 hover:text-white transition-colors cursor-pointer"
            aria-label="Pause simulation"
          >
            <Pause className="w-3.5 h-3.5" />
            <span>Pause</span>
          </button>
        </div>
      </div>

      {/* Bottom perimeter strip */}
      <div className="flex items-end justify-between gap-4">
        {/* Bottom-left compact city radar + district & speed + vehicle interaction */}
        <div className="flex items-end gap-3">
          <div className="p-1.5 rounded-md bg-neutral-950/90 border border-white/15 shadow-lg">
            <svg
              viewBox={`${-viewHalf} ${-viewHalf} ${viewHalf * 2} ${viewHalf * 2}`}
              className="w-24 h-24 md:w-28 md:h-28 block rounded-sm bg-neutral-900"
              aria-label="City radar minimap"
            >
              {minimapBlocks.map((block) => {
                const bx = (block.centerX - snapshot.playerX) * toMapScale;
                const bz = (block.centerZ - snapshot.playerZ) * toMapScale;
                const halfIsland =
                  ((GAME_CONFIG.world.blockSizeMeters - GAME_CONFIG.world.roadWidthMeters) * 0.5) * toMapScale;
                return (
                  <g key={block.key}>
                    <rect
                      x={bx - halfIsland}
                      y={bz - halfIsland}
                      width={halfIsland * 2}
                      height={halfIsland * 2}
                      rx={1.5}
                      fill={block.isWater ? '#0f4c63' : block.isPark ? '#28452a' : '#262930'}
                    />
                    {block.buildings.map((b) => {
                      const rx = (b.centerX - b.width * 0.5 - snapshot.playerX) * toMapScale;
                      const rz = (b.centerZ - b.depth * 0.5 - snapshot.playerZ) * toMapScale;
                      const fill =
                        b.category === 'hospital'
                          ? '#b91c1c'
                          : b.category === 'police'
                            ? '#2563eb'
                            : b.category === 'skyscraper'
                              ? '#64748b'
                              : '#475569';
                      return (
                        <rect
                          key={b.id}
                          x={rx}
                          y={rz}
                          width={b.width * toMapScale}
                          height={b.depth * toMapScale}
                          fill={fill}
                        />
                      );
                    })}
                  </g>
                );
              })}

              {/* Live nearby & traffic vehicle markers */}
              {snapshot.vehicleMarkers.map((vm) => {
                const vx = (vm.x - snapshot.playerX) * toMapScale;
                const vz = (vm.z - snapshot.playerZ) * toMapScale;
                if (Math.abs(vx) > viewHalf || Math.abs(vz) > viewHalf) return null;
                return (
                  <circle
                    key={vm.id}
                    cx={vx}
                    cy={vz}
                    r={vm.isActive ? 2.6 : 1.7}
                    fill={vm.isActive ? '#F59E0B' : vm.isPolice ? '#60A5FA' : '#E2E8F0'}
                  />
                );
              })}

              {/* Player directional arrow at radar center */}
              <g transform={`rotate(${headingDeg})`}>
                <polygon points="0,-6 4.5,5 0,2.5 -4.5,5" fill="#F59E0B" stroke="#09090B" strokeWidth="1" />
              </g>
            </svg>
          </div>

          <div className="flex flex-col gap-2">
            {snapshot.nearbyVehicleName && !snapshot.isDriving && (
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleVehicle();
                }}
                className="pointer-events-auto flex items-center gap-2 px-3 py-1.5 rounded-md bg-amber-500 hover:bg-amber-400 text-neutral-950 text-xs font-semibold shadow-md transition-colors cursor-pointer"
                data-testid="enter-vehicle-prompt"
              >
                <Car className="w-3.5 h-3.5" />
                <span>[F] Enter {snapshot.nearbyVehicleName}</span>
              </button>
            )}

            {snapshot.isDriving && (
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleVehicle();
                }}
                className="pointer-events-auto flex items-center gap-2 px-3 py-1.5 rounded-md bg-neutral-950/92 border border-amber-500/40 text-amber-400 hover:bg-neutral-900 text-xs font-semibold transition-colors cursor-pointer"
                data-testid="exit-vehicle-prompt"
              >
                <Car className="w-3.5 h-3.5" />
                <span>{snapshot.activeVehicleName} · [F] Exit</span>
              </button>
            )}

            <div className="px-3.5 py-2 rounded-md bg-neutral-950/90 border border-white/12">
              <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-amber-400 font-semibold">
                <Compass className="w-3 h-3" />
                <span data-testid="district-name">{snapshot.districtName}</span>
              </div>
              <div className="flex items-baseline gap-3 mt-0.5">
                {snapshot.isDriving ? (
                  <div className="font-mono-tabular text-lg font-semibold text-white leading-tight">
                    {snapshot.vehicleSpeedKmh}{' '}
                    <span className="text-xs font-normal text-stone-400">km/h</span>
                  </div>
                ) : (
                  <div className="font-mono-tabular text-lg font-semibold text-white leading-tight">
                    {Math.round(snapshot.playerSpeed)}{' '}
                    <span className="text-xs font-normal text-stone-400">m/s</span>
                  </div>
                )}
                <div className="font-mono-tabular text-[11px] text-stone-400">
                  X {snapshot.playerX} · Z {snapshot.playerZ}
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="hidden md:block text-xs text-stone-200/85 bg-neutral-950/75 px-3 py-1.5 rounded border border-white/10">
          {snapshot.isDriving
            ? 'W/S Drive · A/D Steer · Space Handbrake · F Exit · Esc Pause'
            : 'WASD Move · Shift Run · F Enter Vehicle · Space Jump · Esc Pause'}
        </div>
      </div>
    </div>
  );
};

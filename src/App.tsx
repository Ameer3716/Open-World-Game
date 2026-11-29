import { useEffect, useRef, useState } from 'react';
import {
  GAME_CONFIG,
  type QualityLevel,
  type TimeOfDayPreset,
  type WeatherPreset,
} from './game/config/config';
import { GameEngine } from './game/core/GameEngine';
import type { GameSnapshot } from './game/ui-bridge/UIBridge';
import { TitleScreen } from './ui/screens/TitleScreen';
import { FoundationHud } from './ui/hud/FoundationHud';
import { PauseModal } from './ui/screens/PauseModal';
import { SettingsModal } from './ui/components/SettingsModal';

const INITIAL_SNAPSHOT: GameSnapshot = {
  gameState: 'title',
  backend: 'webgl2',
  isSoftwareGl: false,
  gpuVendor: 'Initializing...',
  quality: GAME_CONFIG.rendering.defaultQuality,
  timeOfDay: GAME_CONFIG.rendering.defaultTimeOfDay,
  weather: GAME_CONFIG.rendering.defaultWeather,
  adaptiveResolution: GAME_CONFIG.performance.adaptiveResolutionDefault,
  resolutionScale: 1.0,
  fps: 60,
  frameTimeMs: 16.7,
  drawCalls: 0,
  triangles: 0,
  memoryMb: null,
  pausedByVisibility: false,
  contextLost: false,
  playerSpeed: 0,
  isDriving: false,
  activeVehicleName: null,
  nearbyVehicleName: null,
  vehicleSpeedKmh: 0,
  vehicleMarkers: [],
  district: 'downtown',
  districtName: 'Downtown Core',
  activeChunks: 0,
  playerX: GAME_CONFIG.player.spawnPosition.x,
  playerZ: GAME_CONFIG.player.spawnPosition.z,
  cameraYaw: GAME_CONFIG.player.spawnYaw,
  assetRecords: [],
  fallbackAssetCount: 0,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [snapshot, setSnapshot] = useState<GameSnapshot>(INITIAL_SNAPSHOT);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [initError, setInitError] = useState<string | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';

    const engine = new GameEngine(container, autostart);
    engineRef.current = engine;
    (window as unknown as { __solisEngine?: GameEngine }).__solisEngine = engine;

    const unsubscribe = engine.uiBridge.subscribe((next) => {
      setSnapshot(next);
    });

    engine.initialize().catch((err) => {
      console.error('[App] Failed to initialize GameEngine:', err);
      setInitError(err instanceof Error ? err.message : 'Renderer initialization failed');
    });

    return () => {
      unsubscribe();
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStart = () => {
    engineRef.current?.setGameState('playing');
  };

  const handlePause = () => {
    engineRef.current?.setGameState('paused');
  };

  const handleResume = () => {
    setSettingsOpen(false);
    engineRef.current?.setGameState('playing');
  };

  const handleReturnToTitle = () => {
    setSettingsOpen(false);
    engineRef.current?.resetCameraAndPlayer();
    engineRef.current?.setGameState('title');
  };

  const handleSelectQuality = (q: QualityLevel) => {
    engineRef.current?.setQuality(q);
  };

  const handleSelectTimeOfDay = (t: TimeOfDayPreset) => {
    engineRef.current?.setTimeOfDay(t);
  };

  const handleSelectWeather = (w: WeatherPreset) => {
    engineRef.current?.setWeather(w);
  };

  const handleToggleAdaptive = (enabled: boolean) => {
    engineRef.current?.setAdaptiveResolution(enabled);
  };

  const handleResetCamera = () => {
    engineRef.current?.resetCameraAndPlayer();
  };

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-neutral-950">
      {/* Isolated 3D canvas mount container */}
      <div
        ref={mountRef}
        className="absolute inset-0 w-full h-full"
        aria-label="Solis Coast 3D Viewport"
      />

      {initError && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-950 p-6">
          <div className="max-w-md rounded-lg border border-red-500/30 bg-neutral-900 p-6 text-sm text-stone-200">
            <h1 className="font-display text-2xl font-bold text-white mb-2">Renderer Unavailable</h1>
            <p className="text-stone-400">{initError}</p>
          </div>
        </div>
      )}

      {snapshot.contextLost && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-6">
          <div className="rounded-lg border border-amber-500/30 bg-neutral-900 px-6 py-4 text-sm text-stone-200">
            Graphics context interrupted. Restoring renderer...
          </div>
        </div>
      )}

      {snapshot.gameState === 'title' && (
        <TitleScreen
          snapshot={snapshot}
          onStart={handleStart}
          onOpenSettings={() => setSettingsOpen(true)}
          onSelectQuality={handleSelectQuality}
        />
      )}

      {snapshot.gameState === 'playing' && (
        <FoundationHud
          snapshot={snapshot}
          onPause={handlePause}
          onOpenSettings={() => setSettingsOpen(true)}
          onResetCamera={handleResetCamera}
          onSelectQuality={handleSelectQuality}
          onToggleVehicle={() => engineRef.current?.toggleEnterExitVehicle()}
        />
      )}

      {snapshot.gameState === 'paused' && !settingsOpen && (
        <PauseModal
          snapshot={snapshot}
          onResume={handleResume}
          onOpenSettings={() => setSettingsOpen(true)}
          onResetPosition={handleResetCamera}
          onReturnToTitle={handleReturnToTitle}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          snapshot={snapshot}
          onClose={() => setSettingsOpen(false)}
          onSelectQuality={handleSelectQuality}
          onSelectTimeOfDay={handleSelectTimeOfDay}
          onSelectWeather={handleSelectWeather}
          onToggleAdaptive={handleToggleAdaptive}
        />
      )}
    </main>
  );
}

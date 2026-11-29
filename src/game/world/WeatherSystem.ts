import * as THREE from 'three';

const RAIN_COUNT = 650;
const RAIN_BOX_WIDTH = 46;
const RAIN_BOX_HEIGHT = 24;
const _dummy = new THREE.Object3D();

interface RainDrop {
  ox: number;
  y: number;
  oz: number;
  speed: number;
}

export class WeatherSystem {
  public readonly root = new THREE.Group();
  private rainMesh: THREE.InstancedMesh;
  private drops: RainDrop[] = [];
  private active = false;
  private disposables: Array<{ dispose: () => void }> = [];

  constructor() {
    this.root.name = 'CoastalWeatherSystem';
    const streakGeo = new THREE.BoxGeometry(0.018, 0.72, 0.018);
    const streakMat = new THREE.MeshBasicMaterial({
      color: 0xcbe0f5,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.rainMesh = new THREE.InstancedMesh(streakGeo, streakMat, RAIN_COUNT);
    this.rainMesh.frustumCulled = false;
    this.rainMesh.visible = false;
    this.root.add(this.rainMesh);
    this.disposables.push(streakGeo, streakMat);

    for (let i = 0; i < RAIN_COUNT; i++) {
      // Deterministic pseudo-random spread around player/camera
      const h1 = ((i * 7919) % 1000) / 1000;
      const h2 = ((i * 6271) % 1000) / 1000;
      const h3 = ((i * 3571) % 1000) / 1000;
      this.drops.push({
        ox: (h1 - 0.5) * RAIN_BOX_WIDTH,
        y: h2 * RAIN_BOX_HEIGHT,
        oz: (h3 - 0.5) * RAIN_BOX_WIDTH,
        speed: 22 + (i % 7) * 1.8,
      });
    }
  }

  public setRainEnabled(enabled: boolean): void {
    this.active = enabled;
    this.rainMesh.visible = enabled;
  }

  public update(dt: number, anchorX: number, anchorZ: number): void {
    if (!this.active) return;

    for (let i = 0; i < RAIN_COUNT; i++) {
      const drop = this.drops[i];
      drop.y -= drop.speed * dt;
      if (drop.y < 0) {
        drop.y += RAIN_BOX_HEIGHT;
      }
      _dummy.position.set(anchorX + drop.ox, drop.y, anchorZ + drop.oz);
      _dummy.rotation.set(0.05, 0, 0.08);
      _dummy.updateMatrix();
      this.rainMesh.setMatrixAt(i, _dummy.matrix);
    }
    this.rainMesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables = [];
  }
}

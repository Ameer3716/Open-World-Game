import * as THREE from 'three';
import { GAME_CONFIG, QUALITY_PRESETS, type QualityLevel } from '../config/config';
import type { AssetManager } from '../assets/AssetManager';

export class StageZeroWorld {
  public readonly root = new THREE.Group();
  private disposables: Array<{ dispose: () => void }> = [];
  private instancedMeshes: THREE.InstancedMesh[] = [];
  private qualityPropsGroup = new THREE.Group();

  public async build(assetManager: AssetManager): Promise<void> {
    this.root.name = 'StageZeroFoundationWorld';

    const roadLen = GAME_CONFIG.world.boulevardLengthMeters;
    const roadW = GAME_CONFIG.world.roadWidthMeters;
    const walkW = GAME_CONFIG.world.sidewalkWidthMeters;

    const [asphaltSet, concreteSet] = await Promise.all([
      assetManager.loadPbrTextureSet('road_asphalt_albedo', 'asphalt', 1, 7),
      assetManager.loadPbrTextureSet('sidewalk_concrete_albedo', 'concrete', 2, 16),
    ]);

    const stuccoBump = assetManager.getStuccoBumpTexture();

    // 1. Extended coastal sand/ground & Atlantic ocean plane so world never floats in a void
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0xd5c4a1,
      roughness: 0.92,
      metalness: 0.0,
    });
    const farGroundGeo = new THREE.PlaneGeometry(520, 520);
    const farGround = new THREE.Mesh(farGroundGeo, groundMat);
    farGround.rotation.x = -Math.PI / 2;
    farGround.position.set(-140, -0.06, 0);
    farGround.receiveShadow = true;
    this.root.add(farGround);
    this.disposables.push(groundMat, farGroundGeo);

    const oceanMat = new THREE.MeshPhysicalMaterial({
      color: 0x105b73,
      roughness: 0.14,
      metalness: 0.14,
      clearcoat: 0.9,
      clearcoatRoughness: 0.1,
    });
    const oceanGeo = new THREE.PlaneGeometry(520, 520);
    const ocean = new THREE.Mesh(oceanGeo, oceanMat);
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.set(185, -0.45, 0);
    this.root.add(ocean);
    this.disposables.push(oceanMat, oceanGeo);

    // 2. Asphalt boulevard road bed (y = 0)
    const asphaltMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: asphaltSet.map,
      roughnessMap: asphaltSet.roughnessMap,
      bumpMap: asphaltSet.bumpMap,
      bumpScale: 0.025,
      roughness: 0.88,
      metalness: 0.04,
    });
    const roadGeo = new THREE.PlaneGeometry(roadW, roadLen);
    const roadMesh = new THREE.Mesh(roadGeo, asphaltMat);
    roadMesh.rotation.x = -Math.PI / 2;
    roadMesh.position.set(0, 0, 0);
    roadMesh.receiveShadow = true;
    this.root.add(roadMesh);
    this.disposables.push(asphaltMat, roadGeo);

    // Pedestrian crosswalk stripes across boulevard at z = -4 and z = 18
    const stripeMat = new THREE.MeshStandardMaterial({
      color: 0xe6e8ec,
      roughness: 0.78,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const stripeGeo = new THREE.PlaneGeometry(0.55, 2.6);
    const crosswalks = new THREE.InstancedMesh(stripeGeo, stripeMat, 16);
    const dummy = new THREE.Object3D();
    let cwIdx = 0;
    for (const cz of [-4, 18]) {
      for (let s = 0; s < 8; s++) {
        dummy.position.set(-3.8 + s * 1.08, 0.02, cz);
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        crosswalks.setMatrixAt(cwIdx++, dummy.matrix);
      }
    }
    crosswalks.computeBoundingSphere();
    this.root.add(crosswalks);
    this.disposables.push(stripeMat, stripeGeo);

    // 3. Elevated sidewalks & granite curbs (y = 0.04, top surface y = 0.12 to avoid Z-fighting)
    const sidewalkMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: concreteSet.map,
      roughnessMap: concreteSet.roughnessMap,
      bumpMap: concreteSet.bumpMap,
      bumpScale: 0.02,
      roughness: 0.86,
      metalness: 0.02,
    });
    const sidewalkGeo = new THREE.BoxGeometry(walkW, 0.16, roadLen);

    const westWalk = new THREE.Mesh(sidewalkGeo, sidewalkMat);
    westWalk.position.set(-(roadW / 2 + walkW / 2), 0.04, 0);
    westWalk.receiveShadow = true;
    this.root.add(westWalk);

    const eastWalk = new THREE.Mesh(sidewalkGeo, sidewalkMat);
    eastWalk.position.set(roadW / 2 + walkW / 2, 0.04, 0);
    eastWalk.receiveShadow = true;
    this.root.add(eastWalk);
    this.disposables.push(sidewalkMat, sidewalkGeo);

    // Coastal seawall promenade railing on east oceanfront
    this.buildSeawallPromenade(roadW / 2 + walkW + 0.3, roadLen);

    // 4. Composite multi-part modern coastal architectural facades on west side
    this.buildCoastalFacade(-14.2, -14, 10, 14, 17, 0xd8cbb8, 0x1e4c61, stuccoBump);
    this.buildCoastalFacade(-14.6, 8, 11, 19, 19, 0xcfd6dc, 0x22465a, stuccoBump);
    this.buildCoastalFacade(-14.4, -32, 9.5, 11, 13.5, 0xdfd0be, 0x264c5f, stuccoBump);
    this.buildCoastalFacade(-14.4, 29, 9.5, 13, 14, 0xcac3b8, 0x1d4052, stuccoBump);

    // 5. Instanced streetlamps and realistic multi-frond royal palm trees
    this.root.add(this.qualityPropsGroup);
    await this.buildInstancedStreetProps(assetManager, roadW, roadLen);
  }

  private buildSeawallPromenade(xPos: number, length: number): void {
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xb2aa9d, roughness: 0.86, metalness: 0.05 });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x2e343b, roughness: 0.32, metalness: 0.85 });

    const wallGeo = new THREE.BoxGeometry(0.65, 0.9, length);
    const wall = new THREE.Mesh(wallGeo, wallMat);
    wall.position.set(xPos, 0.25, 0);
    wall.castShadow = true;
    wall.receiveShadow = true;
    this.root.add(wall);

    const topRailGeo = new THREE.CylinderGeometry(0.045, 0.045, length, 10);
    const topRail = new THREE.Mesh(topRailGeo, railMat);
    topRail.rotation.x = Math.PI / 2;
    topRail.position.set(xPos, 0.92, 0);
    this.root.add(topRail);

    const postGeo = new THREE.BoxGeometry(0.08, 0.34, 0.08);
    const count = 17;
    const posts = new THREE.InstancedMesh(postGeo, railMat, count);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const z = -length * 0.45 + (i / (count - 1)) * (length * 0.9);
      dummy.position.set(xPos, 0.78, z);
      dummy.updateMatrix();
      posts.setMatrixAt(i, dummy.matrix);
    }
    posts.computeBoundingSphere();
    this.root.add(posts);

    this.disposables.push(wallMat, railMat, wallGeo, topRailGeo, postGeo);
  }

  private buildCoastalFacade(
    x: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    wallHex: number,
    glassHex: number,
    bumpMap: THREE.Texture,
  ): void {
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const wallMat = new THREE.MeshStandardMaterial({
      color: wallHex,
      bumpMap,
      bumpScale: 0.025,
      roughness: 0.84,
      metalness: 0.04,
    });
    const bronzeTrimMat = new THREE.MeshStandardMaterial({
      color: 0x25282e,
      roughness: 0.34,
      metalness: 0.82,
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: glassHex,
      roughness: 0.08,
      metalness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.4,
    });
    const warmWindowMat = new THREE.MeshStandardMaterial({
      color: 0xffd7a1,
      emissive: 0xffa74f,
      emissiveIntensity: 0.65,
      roughness: 0.25,
    });

    // Primary building mass
    const bodyGeo = new THREE.BoxGeometry(width, height, depth);
    const body = new THREE.Mesh(bodyGeo, wallMat);
    body.position.set(0, height / 2, 0);
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    // Rooftop dark architectural parapet cap
    const roofCapGeo = new THREE.BoxGeometry(width + 0.4, 0.5, depth + 0.4);
    const roofCap = new THREE.Mesh(roofCapGeo, bronzeTrimMat);
    roofCap.position.set(0, height + 0.25, 0);
    roofCap.castShadow = true;
    group.add(roofCap);

    // Ground storefront canopy awning
    const awningGeo = new THREE.BoxGeometry(2.2, 0.2, depth * 0.88);
    const awning = new THREE.Mesh(awningGeo, bronzeTrimMat);
    awning.position.set(width / 2 + 1.0, 3.6, 0);
    awning.castShadow = true;
    group.add(awning);

    // Recessed glass curtain-wall bay
    const glassBayGeo = new THREE.BoxGeometry(0.18, height * 0.72, depth * 0.78);
    const glassBay = new THREE.Mesh(glassBayGeo, glassMat);
    glassBay.position.set(width / 2 + 0.05, height * 0.52, 0);
    group.add(glassBay);

    // Vertical structural mullions framing the glass facade
    const mullionGeo = new THREE.BoxGeometry(0.28, height * 0.76, 0.22);
    const bayCols = 4;
    for (let c = 0; c <= bayCols; c++) {
      const mz = -depth * 0.39 + (c / bayCols) * (depth * 0.78);
      const mullion = new THREE.Mesh(mullionGeo, bronzeTrimMat);
      mullion.position.set(width / 2 + 0.14, height * 0.52, mz);
      mullion.castShadow = true;
      group.add(mullion);
    }

    // Horizontal architectural balcony slabs + glass guard rails
    const slabCount = Math.max(2, Math.floor(height / 4.2));
    const slabGeo = new THREE.BoxGeometry(0.95, 0.24, depth * 0.82);
    const railGeo = new THREE.BoxGeometry(0.08, 0.65, depth * 0.8);
    for (let i = 1; i < slabCount; i++) {
      const yLevel = i * 4.0;
      const slab = new THREE.Mesh(slabGeo, wallMat);
      slab.position.set(width / 2 + 0.44, yLevel, 0);
      slab.castShadow = true;
      group.add(slab);

      const rail = new THREE.Mesh(railGeo, glassMat);
      rail.position.set(width / 2 + 0.86, yLevel + 0.42, 0);
      group.add(rail);
    }

    // Storefront warm interior glow strip under awning
    const stripGeo = new THREE.BoxGeometry(0.14, 0.2, depth * 0.82);
    const strip = new THREE.Mesh(stripGeo, warmWindowMat);
    strip.position.set(width / 2 + 2.02, 3.55, 0);
    group.add(strip);

    // Rooftop HVAC unit
    const hvacGeo = new THREE.BoxGeometry(2.2, 1.1, 2.8);
    const hvac = new THREE.Mesh(hvacGeo, bronzeTrimMat);
    hvac.position.set(-0.8, height + 1.0, -depth * 0.18);
    hvac.castShadow = true;
    group.add(hvac);

    this.root.add(group);
    this.disposables.push(
      wallMat,
      bronzeTrimMat,
      glassMat,
      warmWindowMat,
      bodyGeo,
      roofCapGeo,
      awningGeo,
      glassBayGeo,
      mullionGeo,
      slabGeo,
      railGeo,
      stripGeo,
      hvacGeo,
    );
  }

  private createPalmFrondGeometry(): THREE.BufferGeometry {
    // Arched tapered leaf blade built from curved extruded/bent ribbon geometry
    const geo = new THREE.PlaneGeometry(0.58, 2.8, 2, 7);
    geo.translate(0, 1.4, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const t = y / 2.8;
      // Taper width toward tip and arch downward gracefully
      const taper = Math.sin(Math.min(1, t * 0.95) * Math.PI) * 1.15 + 0.12;
      pos.setX(i, x * taper);
      const archZ = Math.pow(t, 1.75) * 1.15;
      const archY = Math.sin(t * Math.PI * 0.65) * 1.65 - Math.pow(t, 2.2) * 0.9;
      pos.setY(i, archY);
      pos.setZ(i, archZ);
    }
    geo.computeVertexNormals();
    return geo;
  }

  private async buildInstancedStreetProps(
    assetManager: AssetManager,
    roadW: number,
    roadLen: number,
  ): Promise<void> {
    // Exercise Stage 0 AssetManager model fallback for palm_royal
    await assetManager.loadModel('palm_royal', () => new THREE.Group());

    // Instanced streetlights along both sidewalks
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x2a3038, roughness: 0.34, metalness: 0.85 });
    const lampMat = new THREE.MeshStandardMaterial({
      color: 0xfff3db,
      emissive: 0xffc67c,
      emissiveIntensity: 0.95,
      roughness: 0.2,
    });

    const poleGeo = new THREE.CylinderGeometry(0.08, 0.12, 5.4, 8);
    const armGeo = new THREE.BoxGeometry(1.3, 0.1, 0.1);
    const bulbGeo = new THREE.BoxGeometry(0.45, 0.12, 0.24);

    const lampPositions: Array<{ x: number; z: number; dir: number }> = [];
    for (let z = -28; z <= 28; z += 14) {
      lampPositions.push({ x: -(roadW / 2 + 0.8), z, dir: 1 });
      lampPositions.push({ x: roadW / 2 + 0.8, z, dir: -1 });
    }

    const poles = new THREE.InstancedMesh(poleGeo, poleMat, lampPositions.length);
    const arms = new THREE.InstancedMesh(armGeo, poleMat, lampPositions.length);
    const bulbs = new THREE.InstancedMesh(bulbGeo, lampMat, lampPositions.length);
    poles.castShadow = true;

    const dummy = new THREE.Object3D();
    lampPositions.forEach((p, idx) => {
      dummy.position.set(p.x, 2.75, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poles.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(p.x + p.dir * 0.6, 5.4, p.z);
      dummy.updateMatrix();
      arms.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(p.x + p.dir * 1.15, 5.32, p.z);
      dummy.updateMatrix();
      bulbs.setMatrixAt(idx, dummy.matrix);
    });

    poles.computeBoundingSphere();
    arms.computeBoundingSphere();
    bulbs.computeBoundingSphere();

    this.qualityPropsGroup.add(poles, arms, bulbs);
    this.instancedMeshes.push(poles, arms, bulbs);
    this.disposables.push(poleMat, lampMat, poleGeo, armGeo, bulbGeo);

    // Instanced realistic arched-frond royal palm trees along the coastal promenade
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x766454, roughness: 0.9 });
    const crownShaftMat = new THREE.MeshStandardMaterial({ color: 0x3b6a35, roughness: 0.65 });
    const frondMat = new THREE.MeshStandardMaterial({
      color: 0x2f6b33,
      roughness: 0.62,
      metalness: 0.04,
      side: THREE.DoubleSide,
    });

    const trunkGeo = new THREE.CylinderGeometry(0.14, 0.25, 5.8, 10);
    const shaftGeo = new THREE.CylinderGeometry(0.16, 0.14, 0.95, 10);
    const frondGeo = this.createPalmFrondGeometry();

    const palmCoords: Array<{ x: number; z: number; scale: number; leanX: number }> = [];
    for (let z = -roadLen * 0.38; z <= roadLen * 0.38; z += 11) {
      palmCoords.push({
        x: roadW / 2 + 2.8,
        z,
        scale: 0.94 + ((Math.abs(z) * 13) % 7) * 0.025,
        leanX: ((Math.abs(z) % 5) - 2) * 0.025,
      });
    }

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, palmCoords.length);
    const shafts = new THREE.InstancedMesh(shaftGeo, crownShaftMat, palmCoords.length);
    const frondsPerPalm = 10;
    const fronds = new THREE.InstancedMesh(frondGeo, frondMat, palmCoords.length * frondsPerPalm);
    trunks.castShadow = true;
    fronds.castShadow = true;

    const tintColor = new THREE.Color();
    let frondIdx = 0;

    palmCoords.forEach((palm, idx) => {
      const topY = 5.8 * palm.scale;
      dummy.position.set(palm.x, topY * 0.5, palm.z);
      dummy.rotation.set(0, idx * 0.9, 0);
      dummy.scale.set(palm.scale, palm.scale, palm.scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(palm.x, topY + 0.35 * palm.scale, palm.z);
      dummy.rotation.set(0, idx * 0.9, 0);
      dummy.updateMatrix();
      shafts.setMatrixAt(idx, dummy.matrix);

      const crownOriginX = palm.x;
      const crownOriginY = topY + 0.72 * palm.scale;

      for (let f = 0; f < frondsPerPalm; f++) {
        const tier = f < 5 ? 0 : 1;
        const yaw = (f / 5) * Math.PI * 2 + tier * 0.55 + idx * 0.7;
        const pitch = tier === 0 ? 0.12 : 0.48;
        dummy.position.set(crownOriginX, crownOriginY, palm.z);
        dummy.rotation.set(pitch, yaw, 0, 'YXZ');
        const fScale = palm.scale * (tier === 0 ? 0.95 : 1.12);
        dummy.scale.set(fScale, fScale, fScale);
        dummy.updateMatrix();
        fronds.setMatrixAt(frondIdx, dummy.matrix);

        tintColor.setHSL(0.3 + (f % 3) * 0.02, 0.42, 0.3 + (tier * 0.05));
        fronds.setColorAt(frondIdx, tintColor);
        frondIdx++;
      }
    });

    trunks.computeBoundingSphere();
    shafts.computeBoundingSphere();
    fronds.computeBoundingSphere();

    this.qualityPropsGroup.add(trunks, shafts, fronds);
    this.instancedMeshes.push(trunks, shafts, fronds);
    this.disposables.push(trunkMat, crownShaftMat, frondMat, trunkGeo, shaftGeo, frondGeo);
  }

  public applyQuality(quality: QualityLevel, isSoftwareGl: boolean): void {
    const preset = QUALITY_PRESETS[quality];
    for (const mesh of this.instancedMeshes) {
      mesh.castShadow = !isSoftwareGl && preset.shadowsEnabled;
    }
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables = [];
    this.instancedMeshes = [];
  }
}

import * as THREE from 'three';
import { GAME_CONFIG } from '../config/config';
import type { AssetManager } from '../assets/AssetManager';
import { resolveCircleRectCollisions, type RectCollider } from '../world/cityLayoutMath';

export interface CharacterInputState {
  forward: number; // -1..1
  strafe: number; // -1..1
  sprint: boolean;
  jumpPressed: boolean;
  cameraYaw: number;
}

export class BaselineCharacter {
  public readonly root = new THREE.Group();
  private visualRig = new THREE.Group();
  private mixer: THREE.AnimationMixer | null = null;
  private isProceduralFallback = true;

  // Articulated procedural limbs for fallback idle/walk/run/jump
  private torsoPivot = new THREE.Group();
  private headPivot = new THREE.Group();
  private leftArmPivot = new THREE.Group();
  private rightArmPivot = new THREE.Group();
  private leftLegPivot = new THREE.Group();
  private rightLegPivot = new THREE.Group();
  private contactShadow!: THREE.Mesh;

  private velocity = new THREE.Vector3();
  private verticalVelocity = 0;
  private grounded = true;
  private gaitPhase = 0;
  private idleTime = 0;
  private yaw = GAME_CONFIG.player.spawnYaw;
  private disposables: Array<{ dispose: () => void }> = [];

  public async initialize(assetManager: AssetManager): Promise<void> {
    this.root.name = 'BaselinePlayer';
    this.root.position.set(
      GAME_CONFIG.player.spawnPosition.x,
      GAME_CONFIG.player.spawnPosition.y,
      GAME_CONFIG.player.spawnPosition.z,
    );

    const loaded = await assetManager.loadModel('player_base', () => this.buildProceduralHumanRig());
    this.isProceduralFallback = loaded.isFallback;

    if (!loaded.isFallback) {
      this.visualRig = loaded.group;
      this.visualRig.traverse((child) => {
        if ((child as THREE.Mesh).isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
        }
      });
      if (loaded.animations.length > 0) {
        this.mixer = assetManager.createMixer(this.visualRig);
        const idleClip = loaded.animations[0];
        this.mixer.clipAction(idleClip).play();
      }
    } else {
      this.visualRig = loaded.group;
    }

    this.root.add(this.visualRig);

    // Grounded contact shadow disc beneath feet
    const shadowTex = assetManager.getContactShadowTexture();
    const shadowGeo = new THREE.CircleGeometry(0.55, 24);
    const shadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    this.contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.y = 0.025;
    this.root.add(this.contactShadow);
    this.disposables.push(shadowGeo, shadowMat);
  }

  private buildProceduralHumanRig(): THREE.Group {
    const rig = new THREE.Group();

    const skinMat = new THREE.MeshStandardMaterial({ color: 0xc58e6d, roughness: 0.62, metalness: 0.02 });
    const jacketMat = new THREE.MeshStandardMaterial({ color: 0x1e2c3a, roughness: 0.72, metalness: 0.06 });
    const teeMat = new THREE.MeshStandardMaterial({ color: 0xe6e4de, roughness: 0.82, metalness: 0.0 });
    const jeansMat = new THREE.MeshStandardMaterial({ color: 0x26313d, roughness: 0.85, metalness: 0.03 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0xedeff2, roughness: 0.45, metalness: 0.05 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x1e1916, roughness: 0.78, metalness: 0.05 });
    const glassesMat = new THREE.MeshPhysicalMaterial({ color: 0x0d1014, roughness: 0.1, metalness: 0.4, clearcoat: 1.0 });

    this.disposables.push(skinMat, jacketMat, teeMat, jeansMat, shoeMat, hairMat, glassesMat);

    // Pelvis (center at ~0.92m)
    const pelvisGeo = new THREE.BoxGeometry(0.32, 0.16, 0.2);
    const pelvis = new THREE.Mesh(pelvisGeo, jeansMat);
    pelvis.position.set(0, 0.92, 0);
    pelvis.castShadow = true;
    rig.add(pelvis);

    // Torso pivot
    this.torsoPivot.position.set(0, 0.98, 0);
    rig.add(this.torsoPivot);

    const chestGeo = new THREE.BoxGeometry(0.36, 0.44, 0.21);
    const chest = new THREE.Mesh(chestGeo, jacketMat);
    chest.position.set(0, 0.22, 0);
    chest.castShadow = true;
    this.torsoPivot.add(chest);

    const teeGeo = new THREE.BoxGeometry(0.15, 0.36, 0.04);
    const tee = new THREE.Mesh(teeGeo, teeMat);
    tee.position.set(0, 0.21, 0.105);
    this.torsoPivot.add(tee);

    // Head pivot
    this.headPivot.position.set(0, 0.47, 0);
    this.torsoPivot.add(this.headPivot);

    const neckGeo = new THREE.CylinderGeometry(0.055, 0.065, 0.09, 10);
    const neck = new THREE.Mesh(neckGeo, skinMat);
    neck.position.set(0, 0.04, 0);
    this.headPivot.add(neck);

    const headGeo = new THREE.SphereGeometry(0.115, 16, 14);
    const head = new THREE.Mesh(headGeo, skinMat);
    head.scale.set(0.92, 1.08, 0.96);
    head.position.set(0, 0.17, 0);
    head.castShadow = true;
    this.headPivot.add(head);

    const hairGeo = new THREE.SphereGeometry(0.12, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.56);
    const hair = new THREE.Mesh(hairGeo, hairMat);
    hair.position.set(0, 0.185, -0.01);
    this.headPivot.add(hair);

    const shadesGeo = new THREE.BoxGeometry(0.16, 0.042, 0.05);
    const shades = new THREE.Mesh(shadesGeo, glassesMat);
    shades.position.set(0, 0.18, 0.095);
    this.headPivot.add(shades);

    // Arms with rounded shoulder caps
    const shoulderGeo = new THREE.SphereGeometry(0.062, 10, 8);
    const upperArmGeo = new THREE.CylinderGeometry(0.052, 0.044, 0.3, 10);
    const forearmGeo = new THREE.CylinderGeometry(0.042, 0.036, 0.28, 10);
    const handGeo = new THREE.SphereGeometry(0.04, 10, 8);

    const buildArm = (pivot: THREE.Group, xOffset: number) => {
      pivot.position.set(xOffset, 0.4, 0);
      const shoulder = new THREE.Mesh(shoulderGeo, jacketMat);
      shoulder.castShadow = true;
      const upper = new THREE.Mesh(upperArmGeo, jacketMat);
      upper.position.set(0, -0.15, 0);
      upper.castShadow = true;
      const lower = new THREE.Mesh(forearmGeo, skinMat);
      lower.position.set(0, -0.42, 0);
      lower.castShadow = true;
      const hand = new THREE.Mesh(handGeo, skinMat);
      hand.position.set(0, -0.57, 0);
      pivot.add(shoulder, upper, lower, hand);
      this.torsoPivot.add(pivot);
    };
    buildArm(this.leftArmPivot, -0.22);
    buildArm(this.rightArmPivot, 0.22);

    // Legs
    const thighGeo = new THREE.CylinderGeometry(0.072, 0.058, 0.44, 10);
    const calfGeo = new THREE.CylinderGeometry(0.056, 0.044, 0.42, 10);
    const shoeGeo = new THREE.BoxGeometry(0.1, 0.085, 0.24);

    const buildLeg = (pivot: THREE.Group, xOffset: number) => {
      pivot.position.set(xOffset, 0.86, 0);
      const thigh = new THREE.Mesh(thighGeo, jeansMat);
      thigh.position.set(0, -0.22, 0);
      thigh.castShadow = true;
      const calf = new THREE.Mesh(calfGeo, jeansMat);
      calf.position.set(0, -0.62, 0);
      calf.castShadow = true;
      const shoe = new THREE.Mesh(shoeGeo, shoeMat);
      shoe.position.set(0, -0.82, 0.045);
      shoe.castShadow = true;
      pivot.add(thigh, calf, shoe);
      rig.add(pivot);
    };
    buildLeg(this.leftLegPivot, -0.1);
    buildLeg(this.rightLegPivot, 0.1);

    this.disposables.push(
      pelvisGeo,
      chestGeo,
      teeGeo,
      neckGeo,
      headGeo,
      hairGeo,
      shadesGeo,
      shoulderGeo,
      upperArmGeo,
      forearmGeo,
      handGeo,
      thighGeo,
      calfGeo,
      shoeGeo,
    );

    return rig;
  }

  public updateFixed(
    dt: number,
    input: CharacterInputState,
    colliders: readonly RectCollider[] = [],
    floorY = 0,
  ): void {
    this.idleTime += dt;

    const moveMag = Math.min(1, Math.hypot(input.forward, input.strafe));
    const maxSpeed = input.sprint ? GAME_CONFIG.player.runSpeed : GAME_CONFIG.player.walkSpeed;

    if (moveMag > 0.01) {
      const targetAngle = Math.atan2(input.strafe, input.forward) + input.cameraYaw;
      const moveX = Math.sin(targetAngle) * moveMag * maxSpeed;
      const moveZ = Math.cos(targetAngle) * moveMag * maxSpeed;
      this.velocity.x = THREE.MathUtils.damp(this.velocity.x, moveX, 12, dt);
      this.velocity.z = THREE.MathUtils.damp(this.velocity.z, moveZ, 12, dt);

      // Smooth yaw alignment
      let angleDiff = targetAngle - this.yaw;
      while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
      this.yaw += angleDiff * (1 - Math.exp(-10 * dt));
    } else {
      this.velocity.x = THREE.MathUtils.damp(this.velocity.x, 0, 14, dt);
      this.velocity.z = THREE.MathUtils.damp(this.velocity.z, 0, 14, dt);
    }

    if (input.jumpPressed && this.grounded) {
      this.verticalVelocity = GAME_CONFIG.player.jumpVelocity;
      this.grounded = false;
    }

    if (!this.grounded) {
      this.verticalVelocity -= GAME_CONFIG.player.gravity * dt;
    }

    const nextX = this.root.position.x + this.velocity.x * dt;
    const nextZ = this.root.position.z + this.velocity.z * dt;
    const resolved =
      colliders.length > 0
        ? resolveCircleRectCollisions(nextX, nextZ, GAME_CONFIG.player.collisionRadius, colliders)
        : { x: nextX, z: nextZ, collided: false };

    this.root.position.x = resolved.x;
    this.root.position.z = resolved.z;
    this.root.position.y += this.verticalVelocity * dt;

    if (this.root.position.y <= floorY) {
      this.root.position.y = floorY;
      this.verticalVelocity = 0;
      this.grounded = true;
    }

    // Clamp to city landmass & oceanfront seawall bounds
    const maxEastX = Math.min(
      GAME_CONFIG.player.boundsHalfWidth,
      GAME_CONFIG.world.oceanCoastlineX - 2.2,
    );
    this.root.position.x = THREE.MathUtils.clamp(
      this.root.position.x,
      -GAME_CONFIG.player.boundsHalfWidth,
      maxEastX,
    );
    this.root.position.z = THREE.MathUtils.clamp(
      this.root.position.z,
      -GAME_CONFIG.player.boundsHalfLength,
      GAME_CONFIG.player.boundsHalfLength,
    );

    this.visualRig.rotation.y = this.yaw;

    // Contact shadow stays pinned to floor directly underneath
    if (this.contactShadow) {
      const heightAboveFloor = Math.max(0, this.root.position.y - floorY);
      this.contactShadow.position.y = floorY - this.root.position.y + 0.025;
      const scale = Math.max(0.55, 1 - heightAboveFloor * 0.25);
      this.contactShadow.scale.setScalar(scale);
      (this.contactShadow.material as THREE.MeshBasicMaterial).opacity = Math.max(0.18, 0.65 - heightAboveFloor * 0.2);
    }

    // Articulated gait animation when using procedural fallback
    if (this.isProceduralFallback) {
      const horizSpeed = Math.hypot(this.velocity.x, this.velocity.z);
      if (!this.grounded) {
        this.leftLegPivot.rotation.x = -0.35;
        this.rightLegPivot.rotation.x = 0.25;
        this.leftArmPivot.rotation.x = -0.45;
        this.rightArmPivot.rotation.x = 0.35;
      } else if (horizSpeed > 0.15) {
        this.gaitPhase += horizSpeed * dt * 2.1;
        const swing = Math.sin(this.gaitPhase) * Math.min(0.68, horizSpeed * 0.15);
        this.leftLegPivot.rotation.x = swing;
        this.rightLegPivot.rotation.x = -swing;
        this.leftArmPivot.rotation.x = -swing * 0.78;
        this.rightArmPivot.rotation.x = swing * 0.78;
        this.torsoPivot.position.y = 0.98 + Math.abs(Math.sin(this.gaitPhase)) * 0.035;
        this.torsoPivot.rotation.x = Math.min(0.14, horizSpeed * 0.025);
      } else {
        const breathe = Math.sin(this.idleTime * 2.1);
        this.leftLegPivot.rotation.x = THREE.MathUtils.damp(this.leftLegPivot.rotation.x, 0, 12, dt);
        this.rightLegPivot.rotation.x = THREE.MathUtils.damp(this.rightLegPivot.rotation.x, 0, 12, dt);
        this.leftArmPivot.rotation.x = THREE.MathUtils.damp(this.leftArmPivot.rotation.x, breathe * 0.025, 10, dt);
        this.rightArmPivot.rotation.x = THREE.MathUtils.damp(this.rightArmPivot.rotation.x, -breathe * 0.025, 10, dt);
        this.torsoPivot.position.y = 0.98 + breathe * 0.008;
        this.torsoPivot.rotation.x = THREE.MathUtils.damp(this.torsoPivot.rotation.x, 0, 12, dt);
      }
    }
  }

  public getHorizontalSpeed(): number {
    return Math.hypot(this.velocity.x, this.velocity.z);
  }

  public resetToSpawn(): void {
    this.root.position.set(
      GAME_CONFIG.player.spawnPosition.x,
      GAME_CONFIG.player.spawnPosition.y,
      GAME_CONFIG.player.spawnPosition.z,
    );
    this.velocity.set(0, 0, 0);
    this.verticalVelocity = 0;
    this.grounded = true;
    this.yaw = GAME_CONFIG.player.spawnYaw;
  }

  public dispose(): void {
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables = [];
  }
}

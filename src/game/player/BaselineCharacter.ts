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

    const clothBump = assetManager.getStuccoBumpTexture();
    const loaded = await assetManager.loadModel('player_base', () => this.buildProceduralHumanRig(clothBump));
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

  private buildProceduralHumanRig(clothBump: THREE.Texture): THREE.Group {
    const rig = new THREE.Group();

    const skinMat = new THREE.MeshStandardMaterial({ color: 0xc58e6d, roughness: 0.58, metalness: 0.02 });
    const jacketMat = new THREE.MeshStandardMaterial({
      color: 0x1b2938,
      bumpMap: clothBump,
      bumpScale: 0.012,
      roughness: 0.68,
      metalness: 0.08,
    });
    const teeMat = new THREE.MeshStandardMaterial({
      color: 0xebe9e2,
      bumpMap: clothBump,
      bumpScale: 0.008,
      roughness: 0.82,
      metalness: 0.0,
    });
    const jeansMat = new THREE.MeshStandardMaterial({
      color: 0x222d3a,
      bumpMap: clothBump,
      bumpScale: 0.014,
      roughness: 0.84,
      metalness: 0.03,
    });
    const leatherMat = new THREE.MeshStandardMaterial({ color: 0x181514, roughness: 0.45, metalness: 0.15 });
    const buckleMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.22, metalness: 0.88 });
    const shoeUpperMat = new THREE.MeshStandardMaterial({ color: 0x262b33, roughness: 0.52, metalness: 0.08 });
    const shoeSoleMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.64, metalness: 0.02 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x1d1714, roughness: 0.72, metalness: 0.06 });
    const glassesMat = new THREE.MeshPhysicalMaterial({ color: 0x0d1014, roughness: 0.08, metalness: 0.45, clearcoat: 1.0 });

    this.disposables.push(
      skinMat,
      jacketMat,
      teeMat,
      jeansMat,
      leatherMat,
      buckleMat,
      shoeUpperMat,
      shoeSoleMat,
      hairMat,
      glassesMat,
    );

    // Sculpted waist/pelvis cylinder + belt & buckle
    const pelvisGeo = new THREE.CylinderGeometry(0.148, 0.155, 0.17, 14);
    pelvisGeo.scale(1.12, 1.0, 0.72);
    const pelvis = new THREE.Mesh(pelvisGeo, jeansMat);
    pelvis.position.set(0, 0.91, 0);
    pelvis.castShadow = true;
    rig.add(pelvis);

    const beltGeo = new THREE.CylinderGeometry(0.154, 0.156, 0.042, 14);
    beltGeo.scale(1.13, 1.0, 0.74);
    const belt = new THREE.Mesh(beltGeo, leatherMat);
    belt.position.set(0, 0.985, 0);
    rig.add(belt);

    const buckleGeo = new THREE.BoxGeometry(0.055, 0.046, 0.025);
    const buckle = new THREE.Mesh(buckleGeo, buckleMat);
    buckle.position.set(0, 0.985, 0.114);
    rig.add(buckle);

    // Torso pivot with extruded beveled jacket silhouette + collar & tee V-neck
    this.torsoPivot.position.set(0, 0.99, 0);
    rig.add(this.torsoPivot);

    const torsoShape = new THREE.Shape();
    torsoShape.moveTo(-0.145, 0.0);
    torsoShape.lineTo(0.145, 0.0);
    torsoShape.lineTo(0.195, 0.36);
    torsoShape.lineTo(0.14, 0.44);
    torsoShape.lineTo(-0.14, 0.44);
    torsoShape.lineTo(-0.195, 0.36);
    torsoShape.closePath();

    const chestGeo = new THREE.ExtrudeGeometry(torsoShape, {
      depth: 0.15,
      bevelEnabled: true,
      bevelThickness: 0.032,
      bevelSize: 0.022,
      bevelSegments: 2,
    });
    chestGeo.translate(0, 0, -0.075);
    const chest = new THREE.Mesh(chestGeo, jacketMat);
    chest.castShadow = true;
    this.torsoPivot.add(chest);

    const collarGeo = new THREE.TorusGeometry(0.088, 0.024, 8, 16, Math.PI * 1.4);
    collarGeo.rotateX(Math.PI / 2);
    collarGeo.rotateZ(Math.PI * 0.8);
    const collar = new THREE.Mesh(collarGeo, jacketMat);
    collar.position.set(0, 0.44, -0.01);
    this.torsoPivot.add(collar);

    const teeGeo = new THREE.CylinderGeometry(0.068, 0.058, 0.36, 10);
    teeGeo.scale(1.1, 1.0, 0.45);
    const tee = new THREE.Mesh(teeGeo, teeMat);
    tee.position.set(0, 0.24, 0.072);
    this.torsoPivot.add(tee);

    // Head pivot with sculpted cranium, jawline, hair sweep & rimmed sunglasses
    this.headPivot.position.set(0, 0.47, 0);
    this.torsoPivot.add(this.headPivot);

    const neckGeo = new THREE.CylinderGeometry(0.052, 0.062, 0.095, 12);
    const neck = new THREE.Mesh(neckGeo, skinMat);
    neck.position.set(0, 0.04, 0);
    this.headPivot.add(neck);

    const headGeo = new THREE.SphereGeometry(0.112, 18, 14);
    headGeo.scale(0.9, 1.08, 0.96);
    const head = new THREE.Mesh(headGeo, skinMat);
    head.position.set(0, 0.17, 0);
    head.castShadow = true;
    this.headPivot.add(head);

    const hairGeo = new THREE.SphereGeometry(0.118, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58);
    hairGeo.scale(0.94, 1.06, 1.02);
    const hair = new THREE.Mesh(hairGeo, hairMat);
    hair.position.set(0, 0.184, -0.012);
    hair.rotation.x = -0.18;
    this.headPivot.add(hair);

    const lensGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.02, 10);
    lensGeo.rotateX(Math.PI / 2);
    const lensL = new THREE.Mesh(lensGeo, glassesMat);
    lensL.scale.set(1.25, 0.85, 1.0);
    lensL.position.set(-0.042, 0.182, 0.098);
    const lensR = new THREE.Mesh(lensGeo, glassesMat);
    lensR.scale.set(1.25, 0.85, 1.0);
    lensR.position.set(0.042, 0.182, 0.098);
    const bridgeGeo = new THREE.BoxGeometry(0.16, 0.012, 0.018);
    const bridge = new THREE.Mesh(bridgeGeo, leatherMat);
    bridge.position.set(0, 0.19, 0.102);
    this.headPivot.add(lensL, lensR, bridge);

    // Sculpted arms with rounded shoulder joints & rolled cuffs
    const shoulderGeo = new THREE.SphereGeometry(0.064, 12, 10);
    const upperArmGeo = new THREE.CylinderGeometry(0.056, 0.046, 0.3, 12);
    const cuffGeo = new THREE.CylinderGeometry(0.048, 0.046, 0.04, 12);
    const forearmGeo = new THREE.CylinderGeometry(0.042, 0.035, 0.27, 12);
    const handGeo = new THREE.SphereGeometry(0.038, 10, 8);

    const buildArm = (pivot: THREE.Group, xOffset: number) => {
      pivot.position.set(xOffset, 0.39, 0);
      const shoulder = new THREE.Mesh(shoulderGeo, jacketMat);
      shoulder.castShadow = true;
      const upper = new THREE.Mesh(upperArmGeo, jacketMat);
      upper.position.set(0, -0.15, 0);
      upper.castShadow = true;
      const cuff = new THREE.Mesh(cuffGeo, jacketMat);
      cuff.position.set(0, -0.29, 0);
      const lower = new THREE.Mesh(forearmGeo, skinMat);
      lower.position.set(0, -0.42, 0);
      lower.castShadow = true;
      const hand = new THREE.Mesh(handGeo, skinMat);
      hand.scale.set(0.85, 1.15, 0.72);
      hand.position.set(0, -0.57, 0);
      pivot.add(shoulder, upper, cuff, lower, hand);
      this.torsoPivot.add(pivot);
    };
    buildArm(this.leftArmPivot, -0.22);
    buildArm(this.rightArmPivot, 0.22);

    // Tapered legs & multi-part sneakers (rubber midsole + dark upper + rounded toe)
    const thighGeo = new THREE.CylinderGeometry(0.076, 0.06, 0.44, 12);
    const calfGeo = new THREE.CylinderGeometry(0.058, 0.044, 0.42, 12);
    const shoeUpperGeo = new THREE.CapsuleGeometry(0.048, 0.12, 4, 8);
    shoeUpperGeo.rotateX(Math.PI / 2);
    const shoeSoleGeo = new THREE.BoxGeometry(0.102, 0.032, 0.235);

    const buildLeg = (pivot: THREE.Group, xOffset: number) => {
      pivot.position.set(xOffset, 0.86, 0);
      const thigh = new THREE.Mesh(thighGeo, jeansMat);
      thigh.position.set(0, -0.22, 0);
      thigh.castShadow = true;
      const calf = new THREE.Mesh(calfGeo, jeansMat);
      calf.position.set(0, -0.62, 0);
      calf.castShadow = true;
      const upper = new THREE.Mesh(shoeUpperGeo, shoeUpperMat);
      upper.position.set(0, -0.8, 0.038);
      upper.castShadow = true;
      const sole = new THREE.Mesh(shoeSoleGeo, shoeSoleMat);
      sole.position.set(0, -0.842, 0.042);
      sole.castShadow = true;
      pivot.add(thigh, calf, upper, sole);
      rig.add(pivot);
    };
    buildLeg(this.leftLegPivot, -0.1);
    buildLeg(this.rightLegPivot, 0.1);

    this.disposables.push(
      pelvisGeo,
      beltGeo,
      buckleGeo,
      chestGeo,
      collarGeo,
      teeGeo,
      neckGeo,
      headGeo,
      hairGeo,
      lensGeo,
      bridgeGeo,
      shoulderGeo,
      upperArmGeo,
      cuffGeo,
      forearmGeo,
      handGeo,
      thighGeo,
      calfGeo,
      shoeUpperGeo,
      shoeSoleGeo,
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

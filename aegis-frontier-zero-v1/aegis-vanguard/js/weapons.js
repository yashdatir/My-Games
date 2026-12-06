import * as THREE from 'three';

export const WEAPON_SPECS = {
  1: {
    id: 1,
    name: 'VX-7 PULSE RIFLE',
    shortName: 'Pulse Rifle',
    magSize: 30,
    fireRateMs: 115,
    reloadMs: 1200,
    damage: 24,
    speed: 2.8,
    pellets: 1,
    spread: 0.015,
    color: '#38bdf8',
    boltRadius: 0.14,
    splashRadius: 0,
    life: 65,
    zoomFov: 52
  },
  2: {
    id: 2,
    name: 'SG-12 SCATTERGUN',
    shortName: 'Scattergun',
    magSize: 8,
    fireRateMs: 580,
    reloadMs: 1450,
    damage: 18, // x 8 pellets = 144 max close-range burst!
    speed: 2.3,
    pellets: 8,
    spread: 0.11,
    color: '#fbbf24',
    boltRadius: 0.11,
    splashRadius: 0,
    life: 26,
    zoomFov: 58
  },
  3: {
    id: 3,
    name: 'SR-90 RAIL SNIPER',
    shortName: 'Rail Sniper',
    magSize: 5,
    fireRateMs: 780,
    reloadMs: 1650,
    damage: 110,
    speed: 5.2,
    pellets: 1,
    spread: 0.001,
    color: '#a855f7',
    boltRadius: 0.18,
    splashRadius: 0,
    life: 95,
    zoomFov: 24 // 2.4x Right-Click Scope Zoom!
  },
  4: {
    id: 4,
    name: 'PL-4 PLASMA LAUNCHER',
    shortName: 'Plasma AOE',
    magSize: 4,
    fireRateMs: 720,
    reloadMs: 1750,
    damage: 85,
    speed: 1.65,
    pellets: 1,
    spread: 0.01,
    color: '#f97316',
    boltRadius: 0.36,
    splashRadius: 9.5, // Area-of-Effect blast radius!
    life: 85,
    zoomFov: 54
  }
};

export class WeaponSystem {
  constructor(scene, audio, getTerrainHeight) {
    this.scene = scene;
    this.audio = audio;
    this.getTerrainHeight = getTerrainHeight;

    this.currentSlot = 1;
    this.ammo = { 1: 30, 2: 8, 3: 5, 4: 4 };
    this.lastFireTime = 0;
    this.isReloading = false;
    this.reloadEndTime = 0;

    this.projectiles = [];
    this.particles = [];
  }

  getSpec() {
    return WEAPON_SPECS[this.currentSlot];
  }

  getCurrentAmmo() {
    return this.ammo[this.currentSlot];
  }

  switchWeapon(slot) {
    if (!WEAPON_SPECS[slot] || slot === this.currentSlot) return false;
    this.currentSlot = slot;
    this.isReloading = false; // Cancel reload if swapping weapons
    return true;
  }

  triggerReload() {
    const spec = this.getSpec();
    if (this.isReloading || this.ammo[this.currentSlot] >= spec.magSize) return false;
    this.isReloading = true;
    this.reloadEndTime = performance.now() + spec.reloadMs;
    this.audio.playReload();
    return true;
  }

  tryFire(originPos, aimDir) {
    const now = performance.now();
    const spec = this.getSpec();

    if (this.isReloading) return false;
    if (this.ammo[this.currentSlot] <= 0) {
      this.triggerReload();
      return false;
    }
    if (now - this.lastFireTime < spec.fireRateMs) return false;

    this.lastFireTime = now;
    this.ammo[this.currentSlot]--;
    this.audio.playWeaponFire(this.currentSlot);

    const boltGeo = new THREE.SphereGeometry(spec.boltRadius, 6, 6);
    const boltMat = new THREE.MeshBasicMaterial({ color: spec.color });

    for (let p = 0; p < spec.pellets; p++) {
      const dir = aimDir.clone();
      dir.x += (Math.random() - 0.5) * spec.spread;
      dir.y += (Math.random() - 0.5) * spec.spread;
      dir.z += (Math.random() - 0.5) * spec.spread;
      dir.normalize();

      const mesh = new THREE.Mesh(boltGeo, boltMat);
      mesh.position.copy(originPos);
      this.scene.add(mesh);

      this.projectiles.push({
        mesh,
        velocity: dir.multiplyScalar(spec.speed),
        damage: spec.damage,
        splashRadius: spec.splashRadius,
        color: spec.color,
        life: spec.life
      });
    }

    if (this.ammo[this.currentSlot] === 0) {
      this.triggerReload();
    }

    return true;
  }

  spawnImpactBurst(pos, colorHex, count = 10, scale = 0.25) {
    const geo = new THREE.BoxGeometry(scale, scale, scale);
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.position.copy(pos);
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 0.75,
          Math.random() * 0.55 + 0.1,
          (Math.random() - 0.5) * 0.75
        ),
        life: 24 + Math.floor(Math.random() * 12)
      });
    }
  }

  update(botManager, onBotHit, onBotKilled) {
    const now = performance.now();
    if (this.isReloading && now >= this.reloadEndTime) {
      this.ammo[this.currentSlot] = this.getSpec().magSize;
      this.isReloading = false;
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.mesh.position.add(pt.vel);
      pt.vel.y -= 0.02;
      pt.life--;
      pt.mesh.scale.setScalar(Math.max(0.01, pt.life / 28));
      if (pt.life <= 0) {
        this.scene.remove(pt.mesh);
        this.particles.splice(i, 1);
      }
    }

    // Update projectiles & check bot/terrain collisions
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const proj = this.projectiles[i];
      proj.mesh.position.add(proj.velocity);
      proj.life--;

      let detonated = false;
      const groundY = this.getTerrainHeight(proj.mesh.position.x, proj.mesh.position.z);

      // Direct hit check against active bots
      const hitBot = botManager.findBotAt(proj.mesh.position, proj.splashRadius > 0 ? 1.8 : 1.45);
      if (hitBot || proj.mesh.position.y <= groundY || proj.life <= 0) {
        detonated = true;
      }

      if (detonated) {
        if (proj.splashRadius > 0) {
          // Explosive Plasma AOE Damage
          this.spawnImpactBurst(proj.mesh.position, proj.color, 22, 0.42);
          this.audio.playExplosion();
          const affected = botManager.getBotsInRadius(proj.mesh.position, proj.splashRadius);
          for (const b of affected) {
            const distRatio = 1 - Math.min(0.6, proj.mesh.position.distanceTo(b.mesh.position) / proj.splashRadius);
            const killed = botManager.damageBot(b, Math.round(proj.damage * distRatio));
            onBotHit();
            if (killed) onBotKilled(b);
          }
        } else if (hitBot) {
          this.spawnImpactBurst(proj.mesh.position, proj.color, 8, 0.22);
          const killed = botManager.damageBot(hitBot, proj.damage);
          onBotHit();
          if (killed) onBotKilled(hitBot);
        } else if (proj.mesh.position.y <= groundY) {
          this.spawnImpactBurst(proj.mesh.position, proj.color, 5, 0.18);
        }

        this.scene.remove(proj.mesh);
        this.projectiles.splice(i, 1);
      }
    }
  }
}

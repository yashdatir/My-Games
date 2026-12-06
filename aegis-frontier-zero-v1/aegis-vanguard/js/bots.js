import * as THREE from 'three';

const BOT_ARCHETYPES = {
  RECON: {
    label: 'Unit-7 Recon',
    hp: 65,
    speed: 0.14,
    aggroRange: 75,
    preferredRange: 14,
    fireRate: 55,
    damage: 7,
    boltColor: '#ef4444',
    boltSpeed: 1.05,
    scale: 1.0,
    primaryColor: '#dc2626',
    accentColor: '#fbbf24'
  },
  BASTION: {
    label: 'Bastion Heavy',
    hp: 175,
    speed: 0.075,
    aggroRange: 65,
    preferredRange: 18,
    fireRate: 85,
    damage: 14,
    boltColor: '#f97316',
    boltSpeed: 0.9,
    scale: 1.38,
    primaryColor: '#7f1d1d',
    accentColor: '#f97316'
  },
  SNIPER: {
    label: 'AEGIS Marksman',
    hp: 80,
    speed: 0.05,
    aggroRange: 125,
    preferredRange: 55,
    fireRate: 130,
    damage: 20,
    boltColor: '#e879f9',
    boltSpeed: 1.75,
    scale: 1.05,
    primaryColor: '#4c1d95',
    accentColor: '#38bdf8'
  }
};

export class BotManager {
  constructor(scene, getTerrainHeight, audio) {
    this.scene = scene;
    this.getTerrainHeight = getTerrainHeight;
    this.audio = audio;

    this.bots = [];
    this.enemyBolts = [];
    this.totalSpawned = 24;
  }

  spawnFrontierForces(relays) {
    // 4 guards around each of the 4 Relay Beacons (16 bots) + 8 roaming sector patrols (24 total)
    relays.forEach((relay, rIdx) => {
      const types = ['RECON', 'RECON', 'BASTION', 'SNIPER'];
      types.forEach((type, i) => {
        const angle = (i / types.length) * Math.PI * 2 + rIdx * 0.4;
        const dist = type === 'SNIPER' ? 24 : 15;
        const bx = relay.pos.x + Math.cos(angle) * dist;
        const bz = relay.pos.z + Math.sin(angle) * dist;
        this._spawnBot(type, bx, bz, relay.pos);
      });
    });

    // 8 Roaming Squad Bots across the 4 Biomes
    const patrolCoords = [
      [-95, 90, 'RECON'],
      [-130, 135, 'BASTION'],
      [105, 95, 'RECON'],
      [145, 130, 'SNIPER'],
      [-105, -95, 'RECON'],
      [-150, -140, 'BASTION'],
      [110, -100, 'RECON'],
      [155, -145, 'BASTION']
    ];

    patrolCoords.forEach(([px, pz, type]) => {
      this._spawnBot(type, px, pz, new THREE.Vector3(px, 0, pz));
    });
  }

  _spawnBot(type, x, z, anchorPos) {
    const spec = BOT_ARCHETYPES[type];
    const y = this.getTerrainHeight(x, z);

    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.scale.setScalar(spec.scale);

    const chassisMat = new THREE.MeshStandardMaterial({
      color: spec.primaryColor,
      metalness: 0.45,
      roughness: 0.4,
      flatShading: true
    });
    const darkMat = new THREE.MeshStandardMaterial({ color: '#0f172a', flatShading: true });
    const visorMat = new THREE.MeshBasicMaterial({ color: spec.accentColor });

    // Bipedal Mech Legs
    const legGeo = new THREE.BoxGeometry(0.24, 0.85, 0.28);
    const leftLeg = new THREE.Mesh(legGeo, darkMat);
    leftLeg.position.set(-0.24, 0.42, 0);
    leftLeg.castShadow = true;
    group.add(leftLeg);

    const rightLeg = new THREE.Mesh(legGeo, darkMat);
    rightLeg.position.set(0.24, 0.42, 0);
    rightLeg.castShadow = true;
    group.add(rightLeg);

    // Armored Torso
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.9, 0.58), chassisMat);
    torso.position.y = 1.25;
    torso.castShadow = true;
    group.add(torso);

    // Sensor Head & Glowing Optic Visor
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.36, 0.44), darkMat);
    head.position.y = 1.92;
    group.add(head);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.12, 0.08), visorMat);
    visor.position.set(0, 1.92, -0.22);
    group.add(visor);

    // Shoulder Cannon Arm
    const cannon = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 1.1, 6), darkMat);
    cannon.rotation.x = Math.PI / 2;
    cannon.position.set(0.55, 1.35, -0.35);
    group.add(cannon);

    // Overhead Health Bar
    const hpBg = new THREE.Mesh(
      new THREE.PlaneGeometry(1.3, 0.15),
      new THREE.MeshBasicMaterial({ color: '#0f172a', side: THREE.DoubleSide })
    );
    hpBg.position.y = 2.45;
    group.add(hpBg);

    const hpFillMat = new THREE.MeshBasicMaterial({ color: '#ef4444', side: THREE.DoubleSide });
    const hpFill = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 0.1), hpFillMat);
    hpFill.position.set(0, 2.45, 0.01);
    group.add(hpFill);

    this.scene.add(group);

    this.bots.push({
      mesh: group,
      leftLeg,
      rightLeg,
      hpBg,
      hpFill,
      type,
      label: spec.label,
      hp: spec.hp,
      maxHp: spec.hp,
      speed: spec.speed,
      aggroRange: spec.aggroRange,
      preferredRange: spec.preferredRange,
      fireRate: spec.fireRate,
      damage: spec.damage,
      boltColor: spec.boltColor,
      boltSpeed: spec.boltSpeed,
      anchorPos: anchorPos.clone(),
      patrolAngle: Math.random() * Math.PI * 2,
      strafeDir: Math.random() > 0.5 ? 1 : -1,
      cooldown: 40 + Math.floor(Math.random() * 60),
      walkPhase: Math.random() * Math.PI * 2
    });
  }

  findBotAt(point, hitRadius = 1.45) {
    for (const b of this.bots) {
      const center = b.mesh.position.clone().add(new THREE.Vector3(0, 1.1 * b.mesh.scale.y, 0));
      if (point.distanceTo(center) <= hitRadius * b.mesh.scale.x) {
        return b;
      }
    }
    return null;
  }

  getBotsInRadius(point, radius) {
    return this.bots.filter((b) => b.mesh.position.distanceTo(point) <= radius);
  }

  damageBot(bot, amount) {
    bot.hp -= amount;
    const ratio = Math.max(0, bot.hp / bot.maxHp);
    bot.hpFill.scale.x = Math.max(0.001, ratio);
    bot.hpFill.position.x = -(1 - ratio) * 0.62;

    if (bot.hp <= 0) {
      this.scene.remove(bot.mesh);
      const idx = this.bots.indexOf(bot);
      if (idx !== -1) this.bots.splice(idx, 1);
      this.audio.playExplosion();
      return true;
    }
    return false;
  }

  hasBotsNear(pos, radius = 26) {
    return this.bots.some((b) => b.mesh.position.distanceTo(pos) <= radius);
  }

  update(playerPos, cameraPos, onPlayerDamaged) {
    // 1. Update Enemy Projectiles
    for (let i = this.enemyBolts.length - 1; i >= 0; i--) {
      const eb = this.enemyBolts[i];
      eb.mesh.position.add(eb.vel);
      eb.life--;

      const playerCenter = playerPos.clone().add(new THREE.Vector3(0, 1.1, 0));
      if (eb.mesh.position.distanceTo(playerCenter) < 1.15) {
        onPlayerDamaged(eb.damage);
        this.scene.remove(eb.mesh);
        this.enemyBolts.splice(i, 1);
        continue;
      }

      if (eb.life <= 0) {
        this.scene.remove(eb.mesh);
        this.enemyBolts.splice(i, 1);
      }
    }

    // 2. Update Combat Bot AI
    for (const b of this.bots) {
      // Billboard health bar toward camera
      b.hpBg.lookAt(cameraPos);
      b.hpFill.lookAt(cameraPos);

      const toPlayer = new THREE.Vector3().subVectors(playerPos, b.mesh.position);
      const dist = toPlayer.length();
      toPlayer.y = 0;

      if (dist < b.aggroRange) {
        // Face player
        b.mesh.rotation.y = Math.atan2(-toPlayer.x, -toPlayer.z);

        // Tactical movement: advance if too far, strafe if in preferred combat range
        const forward = toPlayer.clone().normalize();
        const right = new THREE.Vector3(-forward.z, 0, forward.x);

        let moved = false;
        if (dist > b.preferredRange) {
          b.mesh.position.addScaledVector(forward, b.speed);
          moved = true;
        } else {
          b.mesh.position.addScaledVector(right, b.speed * 0.65 * b.strafeDir);
          moved = true;
        }

        if (moved) {
          b.walkPhase += 0.18;
          b.leftLeg.rotation.x = Math.sin(b.walkPhase) * 0.5;
          b.rightLeg.rotation.x = -Math.sin(b.walkPhase) * 0.5;
        }

        // Fire at player
        b.cooldown--;
        if (b.cooldown <= 0) {
          this._fireBotWeapon(b, playerPos);
          b.cooldown = b.fireRate + Math.floor(Math.random() * 25);
        }
      } else {
        // Patrol around outpost anchor
        b.patrolAngle += 0.01;
        const px = b.anchorPos.x + Math.cos(b.patrolAngle) * 14;
        const pz = b.anchorPos.z + Math.sin(b.patrolAngle) * 14;
        const dx = px - b.mesh.position.x;
        const dz = pz - b.mesh.position.z;
        b.mesh.position.x = px;
        b.mesh.position.z = pz;
        b.mesh.rotation.y = Math.atan2(-dx, -dz);

        b.walkPhase += 0.12;
        b.leftLeg.rotation.x = Math.sin(b.walkPhase) * 0.35;
        b.rightLeg.rotation.x = -Math.sin(b.walkPhase) * 0.35;
      }

      // Snap bot cleanly to terrain elevation
      b.mesh.position.y = this.getTerrainHeight(b.mesh.position.x, b.mesh.position.z);
    }
  }

  _fireBotWeapon(bot, playerPos) {
    const origin = bot.mesh.position.clone().add(new THREE.Vector3(0, 1.35 * bot.mesh.scale.y, 0));
    const target = playerPos.clone().add(new THREE.Vector3(0, 1.1, 0));
    const dir = new THREE.Vector3().subVectors(target, origin).normalize();

    // Slight accuracy spread so players can dodge by sprinting/strafing
    dir.x += (Math.random() - 0.5) * 0.06;
    dir.y += (Math.random() - 0.5) * 0.04;
    dir.z += (Math.random() - 0.5) * 0.06;
    dir.normalize();

    const bolt = new THREE.Mesh(
      new THREE.SphereGeometry(0.18, 6, 6),
      new THREE.MeshBasicMaterial({ color: bot.boltColor })
    );
    bolt.position.copy(origin);
    this.scene.add(bolt);

    this.enemyBolts.push({
      mesh: bolt,
      vel: dir.multiplyScalar(bot.boltSpeed),
      damage: bot.damage,
      life: 110
    });
  }
}

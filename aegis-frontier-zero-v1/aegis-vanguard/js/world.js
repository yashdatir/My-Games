import * as THREE from 'three';

export const MAP_SIZE = 900;

export function getBiomeAt(x, z) {
  if (x < 0 && z >= 0) return { id: 'VALLEY', name: 'VERDANT VALLEY', color: '#3b82f6' };
  if (x >= 0 && z >= 0) return { id: 'DESERT', name: 'SCORCHED RED DUNES', color: '#ea580c' };
  if (x < 0 && z < 0) return { id: 'SNOW', name: 'ALPINE SNOW PEAKS', color: '#38bdf8' };
  return { id: 'VOLCANIC', name: 'OBSIDIAN CALDERA', color: '#ef4444' };
}

export function getTerrainHeight(x, z) {
  // Smooth boundary rim walls so player stays inside the 900x900 frontier crater
  const edgeDist = Math.max(Math.abs(x), Math.abs(z));
  let rim = 0;
  if (edgeDist > 395) {
    rim = Math.pow((edgeDist - 395) / 45, 2) * 28;
  }

  // Base undulating hills
  let h = Math.sin(x * 0.018) * Math.cos(z * 0.018) * 3.8;
  h += Math.sin(x * 0.045 - z * 0.038) * 1.4;

  // Northwest Quadrant (x < 0, z < 0): Tall Alpine Snow Mountains
  if (x < -30 && z < -30) {
    const snowFactor = Math.min(1, (Math.abs(x + 30) + Math.abs(z + 30)) / 360);
    h += snowFactor * snowFactor * 26 + Math.abs(Math.sin(x * 0.04) * Math.cos(z * 0.04)) * 7;
  }

  // Southeast Quadrant (x > 0, z > 0): Rolling Sand Dunes
  if (x > 25 && z > 25) {
    h += Math.sin(x * 0.05 + Math.sin(z * 0.03) * 2) * 3.2;
  }

  // Northeast Quadrant (x > 0, z < 0): Jagged Volcanic Ridges & Lava Channels
  if (x > 30 && z < -30) {
    const volc = Math.abs(Math.sin(x * 0.035) * Math.sin(z * 0.035));
    h += volc * 14;
  }

  // Flatten terrain smoothly around the 4 Relay Beacon outposts & Drop Zone (0,0)
  const flatZones = [
    [0, 0],
    [-190, 185],   // Alpha Relay (Verdant Valley)
    [210, 195],    // Beta Relay (Scorched Dunes)
    [-215, -205],  // Gamma Relay (Alpine Snow)
    [220, -210]    // Delta Relay (Obsidian Caldera)
  ];

  for (const [fx, fz] of flatZones) {
    const d = Math.hypot(x - fx, z - fz);
    if (d < 28) {
      const blend = Math.max(0, (d - 12) / 16);
      h = THREE.MathUtils.lerp(2.0, h, blend);
    }
  }

  return h + rim;
}

export function buildFrontierWorld(scene) {
  // 1. Multi-Biome 900x900 Terrain Mesh
  const segments = 220;
  const geo = new THREE.PlaneGeometry(MAP_SIZE, MAP_SIZE, segments, segments);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const colors = [];
  const c = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getTerrainHeight(x, z);
    pos.setY(i, y);

    if (y > 22) {
      c.set('#f8fafc'); // High snow/crater rim
    } else if (x < 0 && z >= 0) {
      // Verdant Valley (SW)
      c.set(y > 6 ? '#3f6212' : '#4d7c0f');
    } else if (x >= 0 && z >= 0) {
      // Scorched Red Dunes (SE)
      c.set(y > 6 ? '#c2410c' : '#ea580c');
    } else if (x < 0 && z < 0) {
      // Alpine Snow Peaks (NW)
      c.set(y > 9 ? '#f1f5f9' : '#94a3b8');
    } else {
      // Obsidian Caldera (NE)
      c.set(y < 2.2 ? '#dc2626' : '#1e293b'); // Glowing magma fissures in low valleys!
    }
    colors.push(c.r, c.g, c.b);
  }

  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const terrain = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.88 })
  );
  terrain.receiveShadow = true;
  scene.add(terrain);

  // 2. Scatter Biome-Specific Props & Tactical Cover
  const pineTrunkMat = new THREE.MeshStandardMaterial({ color: '#451a03', flatShading: true });
  const valleyLeafMat = new THREE.MeshStandardMaterial({ color: '#15803d', flatShading: true });
  const snowLeafMat = new THREE.MeshStandardMaterial({ color: '#e2e8f0', flatShading: true });
  const desertRockMat = new THREE.MeshStandardMaterial({ color: '#9a3412', flatShading: true });
  const obsidianMat = new THREE.MeshStandardMaterial({ color: '#0f172a', flatShading: true });
  const bunkerMat = new THREE.MeshStandardMaterial({ color: '#475569', metalness: 0.4, roughness: 0.5, flatShading: true });

  const obstacles = []; // Used for simple line-of-sight / collision cover

  for (let i = 0; i < 480; i++) {
    const rx = (Math.random() - 0.5) * 740;
    const rz = (Math.random() - 0.5) * 740;
    if (Math.hypot(rx, rz) < 22) continue; // Keep drop zone clear

    const ry = getTerrainHeight(rx, rz);
    if (ry > 23) continue;

    if (rx < 0 && rz >= 0) {
      // Verdant Valley Pine Trees
      const tree = new THREE.Group();
      tree.position.set(rx, ry, rz);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.35, 1.8, 5), pineTrunkMat);
      trunk.position.y = 0.9;
      trunk.castShadow = true;
      tree.add(trunk);

      const foliage = new THREE.Mesh(new THREE.ConeGeometry(1.6, 3.8, 6), valleyLeafMat);
      foliage.position.y = 3.2;
      foliage.castShadow = true;
      tree.add(foliage);
      scene.add(tree);
    } else if (rx >= 0 && rz >= 0) {
      // Scorched Dunes Sandstone Mesas / Boulders
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1.8 + Math.random() * 1.6, 0), desertRockMat);
      rock.position.set(rx, ry + 1.1, rz);
      rock.scale.set(1.3, 0.8 + Math.random() * 0.9, 1.1);
      rock.castShadow = true;
      rock.receiveShadow = true;
      scene.add(rock);
    } else if (rx < 0 && rz < 0) {
      // Alpine Snow Frosted Pines
      const tree = new THREE.Group();
      tree.position.set(rx, ry, rz);
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.32, 1.6, 5), pineTrunkMat);
      trunk.position.y = 0.8;
      tree.add(trunk);

      const foliage = new THREE.Mesh(new THREE.ConeGeometry(1.5, 3.6, 6), snowLeafMat);
      foliage.position.y = 3.0;
      foliage.castShadow = true;
      tree.add(foliage);
      scene.add(tree);
    } else {
      // Obsidian Volcanic Spires
      const spire = new THREE.Mesh(new THREE.ConeGeometry(1.3, 4.5 + Math.random() * 3, 5), obsidianMat);
      spire.position.set(rx, ry + 2.0, rz);
      spire.castShadow = true;
      scene.add(spire);
    }
  }

  // Scatter Metallic Tactical Barricades around Outposts & Midfield
  for (let i = 0; i < 65; i++) {
    const bx = (Math.random() - 0.5) * 620;
    const bz = (Math.random() - 0.5) * 620;
    if (Math.hypot(bx, bz) < 20) continue;
    const by = getTerrainHeight(bx, bz);

    const wall = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.8, 0.9), bunkerMat);
    wall.position.set(bx, by + 0.9, bz);
    wall.rotation.y = Math.random() * Math.PI;
    wall.castShadow = true;
    wall.receiveShadow = true;
    scene.add(wall);
    obstacles.push(wall);
  }

  // 3. Build the 4 Planetary Relay Beacons (One in each Biome!)
  function createRelayBeacon(name, code, x, z, accentColor) {
    const y = getTerrainHeight(x, z);
    const group = new THREE.Group();
    group.position.set(x, y, z);

    // Armored Octagonal Pad
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(7.5, 8.2, 0.8, 8),
      new THREE.MeshStandardMaterial({ color: '#334155', flatShading: true })
    );
    pad.position.y = 0.3;
    pad.receiveShadow = true;
    group.add(pad);

    // Central Transmission Pylon
    const tower = new THREE.Mesh(
      new THREE.CylinderGeometry(0.9, 1.5, 8.5, 6),
      new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.5, flatShading: true })
    );
    tower.position.y = 4.5;
    tower.castShadow = true;
    group.add(tower);

    // Rotating Signal Core
    const coreMat = new THREE.MeshStandardMaterial({
      color: '#ef4444',
      emissive: '#dc2626',
      emissiveIntensity: 1.4
    });
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(1.3, 0), coreMat);
    core.position.y = 9.8;
    group.add(core);

    // Tall Sky-Beacon Light Beam (Helps player spot objectives across the 900x900 map!)
    const beamMat = new THREE.MeshBasicMaterial({
      color: '#ef4444',
      transparent: true,
      opacity: 0.22,
      side: THREE.DoubleSide,
      depthWrite: false
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.4, 140, 12, 1, true), beamMat);
    beam.position.y = 72;
    group.add(beam);

    // Ground Capture Perimeter Ring
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#ef4444',
      side: THREE.DoubleSide
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(6.8, 7.4, 32), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.75;
    group.add(ring);

    scene.add(group);

    return {
      name,
      code,
      biomeColor: accentColor,
      pos: new THREE.Vector3(x, y, z),
      core,
      coreMat,
      beamMat,
      ringMat,
      captureProgress: 0, // 0 to 100
      secured: false
    };
  }

  const relays = [
    createRelayBeacon('Alpha Relay (Verdant Valley)', 'ALP', -190, 185, '#22c55e'),
    createRelayBeacon('Beta Relay (Scorched Dunes)', 'BET', 210, 195, '#f97316'),
    createRelayBeacon('Gamma Relay (Alpine Peaks)', 'GAM', -215, -205, '#38bdf8'),
    createRelayBeacon('Delta Relay (Obsidian Caldera)', 'DEL', 220, -210, '#ef4444')
  ];

  function updateWorld(dt) {
    for (const r of relays) {
      r.core.rotation.y += dt * (r.secured ? 2.5 : 1.0);
      r.core.rotation.x += dt * 0.7;
    }
  }

  return { relays, obstacles, updateWorld };
}

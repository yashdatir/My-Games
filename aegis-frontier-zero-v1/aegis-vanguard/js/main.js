import * as THREE from 'three';
import { MAP_SIZE, getBiomeAt, getTerrainHeight, buildFrontierWorld } from './world.js';
import { WeaponSystem } from './weapons.js';
import { BotManager } from './bots.js';
import { TacticalAudio } from './audio.js';

// 1. SCENE, SKY & RENDERER
const scene = new THREE.Scene();
scene.background = new THREE.Color('#0f172a');
scene.fog = new THREE.Fog('#0f172a', 110, 420);

const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.1, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);

// 2. LIGHTING
scene.add(new THREE.AmbientLight('#cbd5e1', 0.72));
const sunLight = new THREE.DirectionalLight('#fff7ed', 1.85);
sunLight.position.set(140, 220, 110);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(2048, 2048);
const d = 220;
sunLight.shadow.camera.left = -d;
sunLight.shadow.camera.right = d;
sunLight.shadow.camera.top = d;
sunLight.shadow.camera.bottom = -d;
scene.add(sunLight);

// 3. BUILD MULTI-BIOME WORLD & SYSTEMS
const audio = new TacticalAudio();
const { relays, updateWorld } = buildFrontierWorld(scene);
const weaponSys = new WeaponSystem(scene, audio, getTerrainHeight);
const botManager = new BotManager(scene, getTerrainHeight, audio);
botManager.spawnFrontierForces(relays);

// 4. BUILD VANGUARD COMMANDER CHARACTER + VISIBLE WEAPON MODEL
function buildVanguardTrooper() {
  const root = new THREE.Group();
  const rig = new THREE.Group();
  root.add(rig);

  const armorMat = new THREE.MeshStandardMaterial({ color: '#1e293b', metalness: 0.5, roughness: 0.35, flatShading: true });
  const accentMat = new THREE.MeshStandardMaterial({ color: '#0ea5e9', emissive: '#0284c7', emissiveIntensity: 0.35, flatShading: true });
  const visorMat = new THREE.MeshBasicMaterial({ color: '#38bdf8' });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.78, 0.38), armorMat);
  torso.position.y = 1.1;
  torso.castShadow = true;
  rig.add(torso);

  const chestCore = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.42), accentMat);
  chestCore.position.y = 1.15;
  rig.add(chestCore);

  // Jump-Jet Thruster Pack
  const jetpack = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.55, 0.24), armorMat);
  jetpack.position.set(0, 1.15, 0.28);
  rig.add(jetpack);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.42), armorMat);
  head.position.y = 1.72;
  head.castShadow = true;
  rig.add(head);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.08), visorMat);
  visor.position.set(0, 1.73, -0.2);
  rig.add(visor);

  const legGeo = new THREE.BoxGeometry(0.22, 0.65, 0.24);
  legGeo.translate(0, -0.32, 0);

  const leftLeg = new THREE.Mesh(legGeo, armorMat);
  leftLeg.position.set(-0.18, 0.7, 0);
  leftLeg.castShadow = true;
  rig.add(leftLeg);

  const rightLeg = new THREE.Mesh(legGeo, armorMat);
  rightLeg.position.set(0.18, 0.7, 0);
  rightLeg.castShadow = true;
  rig.add(rightLeg);

  // Weapon Rifle held on Right Side
  const gunGroup = new THREE.Group();
  gunGroup.position.set(0.42, 1.15, -0.35);
  const gunBody = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.2, 1.05), armorMat);
  const gunBarrel = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.4), accentMat);
  gunBarrel.position.z = -0.65;
  gunGroup.add(gunBody, gunBarrel);
  rig.add(gunGroup);

  return { root, rig, leftLeg, rightLeg, gunGroup };
}

const player = buildVanguardTrooper();
player.root.position.set(0, getTerrainHeight(0, 0), 0);
scene.add(player.root);

// 5. PLAYER STATE & CONTROLS
let gameActive = false;
let missionEnded = false;
let missionStartTime = 0;

let hp = 100;
let shield = 100;
let lastDamageTime = 0;
let verticalVel = 0;
let isGrounded = true;
let walkCycle = 0;

let cameraYaw = 0;
let cameraPitch = 0.22;
let isFiring = false;
let isScoped = false;
let isTacMapOpen = false;

const keys = {};

// HUD References
const briefingEl = document.getElementById('briefing-screen');
const gameHudEl = document.getElementById('game-hud');
const crosshairEl = document.getElementById('crosshair');
const hitmarkerEl = document.getElementById('hitmarker');
const biomeBadgeEl = document.getElementById('biome-badge');
const botsRemEl = document.getElementById('bots-remaining');
const relaysSecEl = document.getElementById('relays-secured');
const nearestObjEl = document.getElementById('nearest-obj');
const shieldValEl = document.getElementById('shield-val');
const shieldFillEl = document.getElementById('shield-fill');
const hpValEl = document.getElementById('hp-val');
const hpFillEl = document.getElementById('hp-fill');
const weaponNameEl = document.getElementById('weapon-name');
const reloadStatusEl = document.getElementById('reload-status');
const ammoCurrEl = document.getElementById('ammo-curr');
const ammoMaxEl = document.getElementById('ammo-max');
const bannerEl = document.getElementById('tactical-banner');
const tacMapModal = document.getElementById('tac-map-modal');
const endModal = document.getElementById('end-modal');

let bannerTimeout = null;
function showBanner(msg) {
  bannerEl.textContent = msg;
  bannerEl.style.display = 'block';
  clearTimeout(bannerTimeout);
  bannerTimeout = setTimeout(() => {
    bannerEl.style.display = 'none';
  }, 2400);
}

function triggerHitmarker() {
  audio.playHitmarker();
  hitmarkerEl.style.opacity = '1';
  setTimeout(() => {
    hitmarkerEl.style.opacity = '0';
  }, 90);
}

function updateWeaponHUD() {
  const spec = weaponSys.getSpec();
  weaponNameEl.textContent = spec.name;
  weaponNameEl.style.color = spec.color;
  ammoCurrEl.textContent = weaponSys.getCurrentAmmo();
  ammoMaxEl.textContent = spec.magSize;
  reloadStatusEl.textContent = weaponSys.isReloading ? 'RELOADING...' : 'READY';
  reloadStatusEl.style.color = weaponSys.isReloading ? '#fbbf24' : '#34d399';

  document.querySelectorAll('.w-slot').forEach((el) => {
    el.classList.toggle('active', Number(el.dataset.slot) === weaponSys.currentSlot);
  });
}

// Briefing Screen Buttons
document.getElementById('deploy-btn').addEventListener('click', () => {
  gameActive = true;
  missionStartTime = performance.now();
  briefingEl.style.opacity = '0';
  setTimeout(() => {
    briefingEl.style.display = 'none';
    gameHudEl.style.display = 'block';
  }, 300);
  renderer.domElement.requestPointerLock?.();
});

document.getElementById('controls-toggle-btn').addEventListener('click', () => {
  const drawer = document.getElementById('controls-drawer');
  drawer.style.display = drawer.style.display === 'flex' ? 'none' : 'flex';
});

document.getElementById('audio-btn').addEventListener('click', (e) => {
  const on = audio.toggle();
  e.target.textContent = on ? 'SFX ON' : 'SFX OFF';
});

function toggleTacMap(force) {
  isTacMapOpen = typeof force === 'boolean' ? force : !isTacMapOpen;
  if (isTacMapOpen) {
    if (document.pointerLockElement) document.exitPointerLock();
    tacMapModal.style.display = 'flex';
    drawSatelliteMap();
  } else {
    tacMapModal.style.display = 'none';
  }
}

document.getElementById('map-btn').addEventListener('click', () => toggleTacMap());
document.getElementById('close-tac-map').addEventListener('click', () => toggleTacMap(false));
document.getElementById('restart-mission-btn').addEventListener('click', () => window.location.reload());

// Mouse & Keyboard Listeners
renderer.domElement.addEventListener('mousedown', (e) => {
  if (!gameActive || missionEnded || isTacMapOpen) return;
  if (e.button === 0) {
    isFiring = true;
    if (document.pointerLockElement !== renderer.domElement) {
      renderer.domElement.requestPointerLock?.();
    }
  } else if (e.button === 2) {
    isScoped = true;
    crosshairEl.classList.toggle('scoped', weaponSys.currentSlot === 3);
  }
});

window.addEventListener('mouseup', (e) => {
  if (e.button === 0) isFiring = false;
  if (e.button === 2) {
    isScoped = false;
    crosshairEl.classList.remove('scoped');
  }
});

window.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('mousemove', (e) => {
  if (!gameActive || missionEnded || isTacMapOpen) return;
  if (document.pointerLockElement === renderer.domElement) {
    const sens = isScoped ? 0.0018 : 0.0042;
    cameraYaw -= e.movementX * sens;
    cameraPitch = THREE.MathUtils.clamp(cameraPitch + e.movementY * sens, -0.35, 1.05);
  }
});

window.addEventListener('wheel', (e) => {
  if (!gameActive || missionEnded || isTacMapOpen) return;
  const dir = e.deltaY > 0 ? 1 : -1;
  let nextSlot = weaponSys.currentSlot + dir;
  if (nextSlot > 4) nextSlot = 1;
  if (nextSlot < 1) nextSlot = 4;
  if (weaponSys.switchWeapon(nextSlot)) {
    crosshairEl.classList.toggle('scoped', isScoped && nextSlot === 3);
    updateWeaponHUD();
  }
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') e.preventDefault();
  if (!gameActive || missionEnded) return;

  if (e.code === 'KeyM' && !e.repeat) {
    toggleTacMap();
    return;
  }

  if (isTacMapOpen) return;

  if (['Digit1', 'Digit2', 'Digit3', 'Digit4'].includes(e.code) && !e.repeat) {
    const slot = Number(e.code.replace('Digit', ''));
    if (weaponSys.switchWeapon(slot)) {
      crosshairEl.classList.toggle('scoped', isScoped && slot === 3);
      updateWeaponHUD();
    }
  }

  if (e.code === 'KeyR' && !e.repeat) {
    if (weaponSys.triggerReload()) updateWeaponHUD();
  }

  if (e.code === 'Space' && isGrounded && !e.repeat) {
    verticalVel = 0.42; // Vanguard Jump Jet boost!
    isGrounded = false;
  }

  keys[e.code] = true;
});

window.addEventListener('keyup', (e) => {
  keys[e.code] = false;
});

// 6. RADAR & SATELLITE MAP RENDERERS
const radarCanvas = document.getElementById('radar-canvas');
const rCtx = radarCanvas.getContext('2d');

function drawRadar() {
  const w = radarCanvas.width;
  const h = radarCanvas.height;
  const cx = w / 2;
  const cy = h / 2;
  const scale = 0.34;

  rCtx.clearRect(0, 0, w, h);
  rCtx.fillStyle = 'rgba(6, 14, 28, 0.92)';
  rCtx.fillRect(0, 0, w, h);

  rCtx.strokeStyle = 'rgba(56, 189, 248, 0.16)';
  rCtx.lineWidth = 1;
  [32, 62].forEach((r) => {
    rCtx.beginPath();
    rCtx.arc(cx, cy, r, 0, Math.PI * 2);
    rCtx.stroke();
  });

  rCtx.save();
  rCtx.translate(cx, cy);
  rCtx.rotate(cameraYaw);

  // Relay Beacons
  for (const r of relays) {
    const dx = (r.pos.x - player.root.position.x) * scale;
    const dz = (r.pos.z - player.root.position.z) * scale;
    rCtx.fillStyle = r.secured ? '#38bdf8' : '#fbbf24';
    rCtx.beginPath();
    rCtx.arc(dx, dz, 4.5, 0, Math.PI * 2);
    rCtx.fill();
  }

  // Hostile Bots
  for (const b of botManager.bots) {
    const bx = (b.mesh.position.x - player.root.position.x) * scale;
    const bz = (b.mesh.position.z - player.root.position.z) * scale;
    rCtx.fillStyle = '#ef4444';
    rCtx.beginPath();
    rCtx.arc(bx, bz, b.type === 'BASTION' ? 3.8 : 2.6, 0, Math.PI * 2);
    rCtx.fill();
  }

  rCtx.restore();

  // Player Forward Triangle
  rCtx.fillStyle = '#ffffff';
  rCtx.beginPath();
  rCtx.moveTo(cx, cy - 7);
  rCtx.lineTo(cx - 5, cy + 5);
  rCtx.lineTo(cx, cy + 2);
  rCtx.lineTo(cx + 5, cy + 5);
  rCtx.closePath();
  rCtx.fill();
}

function drawSatelliteMap() {
  const c = document.getElementById('tac-map-canvas');
  const ctx = c.getContext('2d');
  const w = c.width;
  const h = c.height;
  const cx = w / 2;
  const cy = h / 2;
  const scale = w / MAP_SIZE;

  // 4 Biome Quadrants
  ctx.fillStyle = '#1e3a2f'; // SW Verdant Valley
  ctx.fillRect(0, cy, cx, cy);
  ctx.fillStyle = '#431407'; // SE Scorched Dunes
  ctx.fillRect(cx, cy, cx, cy);
  ctx.fillStyle = '#1e293b'; // NW Alpine Snow
  ctx.fillRect(0, 0, cx, cy);
  ctx.fillStyle = '#18181b'; // NE Obsidian Caldera
  ctx.fillRect(cx, 0, cx, cy);

  // Grid lines
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx, 0); ctx.lineTo(cx, h);
  ctx.moveTo(0, cy); ctx.lineTo(w, cy);
  ctx.stroke();

  // Relays
  for (const r of relays) {
    const sx = cx + r.pos.x * scale;
    const sy = cy + r.pos.z * scale;
    ctx.fillStyle = r.secured ? '#38bdf8' : '#fbbf24';
    ctx.beginPath();
    ctx.arc(sx, sy, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 10px sans-serif';
    ctx.fillText(r.code, sx + 9, sy + 3);
  }

  // Bots
  for (const b of botManager.bots) {
    const bx = cx + b.mesh.position.x * scale;
    const by = cy + b.mesh.position.z * scale;
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(bx, by, 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Player
  const px = cx + player.root.position.x * scale;
  const py = cy + player.root.position.z * scale;
  ctx.fillStyle = '#22c55e';
  ctx.beginPath();
  ctx.arc(px, py, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2;
  ctx.stroke();
}

function endMission(victory) {
  missionEnded = true;
  if (document.pointerLockElement) document.exitPointerLock();

  const elapsedSec = Math.floor((performance.now() - missionStartTime) / 1000);
  const mins = String(Math.floor(elapsedSec / 60)).padStart(2, '0');
  const secs = String(elapsedSec % 60).padStart(2, '0');

  const kills = botManager.totalSpawned - botManager.bots.length;
  const securedCount = relays.filter((r) => r.secured).length;

  document.getElementById('end-tag').textContent = victory ? 'OPERATION COMPLETE' : 'SUIT CRITICAL';
  document.getElementById('end-title').textContent = victory ? 'VESPERA-IV LIBERATED!' : 'VANGUARD DOWN';
  document.getElementById('end-title').style.color = victory ? '#38bdf8' : '#ef4444';
  document.getElementById('end-desc').textContent = victory
    ? 'All 24 Rogue AEGIS units have been neutralized and all 4 planetary relays are back online.'
    : 'Your kinetic shield and suit integrity were overwhelmed by AEGIS security forces.';

  document.getElementById('stat-kills').textContent = `${kills} / ${botManager.totalSpawned}`;
  document.getElementById('stat-relays').textContent = `${securedCount} / 4`;
  document.getElementById('stat-time').textContent = `${mins}:${secs}`;

  endModal.style.display = 'flex';
}

// 7. MAIN GAME LOOP
let prevTime = performance.now();

function animate() {
  requestAnimationFrame(animate);
  const now = performance.now();
  const dt = Math.min(0.05, (now - prevTime) / 1000);
  prevTime = now;

  updateWorld(dt);

  // Scenic preview orbit while on Briefing Screen
  if (!gameActive) {
    const t = now * 0.0002;
    camera.position.set(Math.cos(t) * 160, 65, Math.sin(t) * 160);
    camera.lookAt(0, 8, 0);
    renderer.render(scene, camera);
    return;
  }

  if (missionEnded || isTacMapOpen) {
    renderer.render(scene, camera);
    return;
  }

  // Player Movement (Camera-Relative WASD + Sprint + Jump Jets)
  const sprint = keys['ShiftLeft'] || keys['ShiftRight'] ? 1.55 : 1.0;
  const moveSpeed = 0.28 * sprint;

  let fwd = 0;
  let strafe = 0;
  if (keys['KeyW'] || keys['ArrowUp']) fwd += 1;
  if (keys['KeyS'] || keys['ArrowDown']) fwd -= 1;
  if (keys['KeyD'] || keys['ArrowRight']) strafe += 1;
  if (keys['KeyA'] || keys['ArrowLeft']) strafe -= 1;

  if (fwd !== 0 || strafe !== 0) {
    const forwardVec = new THREE.Vector3(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw));
    const rightVec = new THREE.Vector3(Math.cos(cameraYaw), 0, -Math.sin(cameraYaw));
    const moveDir = new THREE.Vector3()
      .addScaledVector(forwardVec, fwd)
      .addScaledVector(rightVec, strafe)
      .normalize();

    player.root.position.addScaledVector(moveDir, moveSpeed);
    walkCycle += 0.22 * sprint;
    player.leftLeg.rotation.x = Math.sin(walkCycle) * 0.65;
    player.rightLeg.rotation.x = -Math.sin(walkCycle) * 0.65;
    player.rig.position.y = Math.abs(Math.cos(walkCycle)) * 0.07;
  } else {
    player.leftLeg.rotation.x = THREE.MathUtils.lerp(player.leftLeg.rotation.x, 0, 0.2);
    player.rightLeg.rotation.x = THREE.MathUtils.lerp(player.rightLeg.rotation.x, 0, 0.2);
    player.rig.position.y = THREE.MathUtils.lerp(player.rig.position.y, 0, 0.2);
  }

  // Clamp inside 900x900 arena & apply Gravity / Jump Jets
  player.root.position.x = THREE.MathUtils.clamp(player.root.position.x, -420, 420);
  player.root.position.z = THREE.MathUtils.clamp(player.root.position.z, -420, 420);

  const groundY = getTerrainHeight(player.root.position.x, player.root.position.z);
  verticalVel -= 0.018;
  player.root.position.y += verticalVel;

  if (player.root.position.y <= groundY) {
    player.root.position.y = groundY;
    verticalVel = 0;
    isGrounded = true;
  }

  // Always align character torso with camera aim yaw
  player.root.rotation.y = cameraYaw;
  player.gunGroup.rotation.x = -cameraPitch * 0.65;

  // Dynamic FOV for Right-Click Scope Zoom
  const targetFov = isScoped ? weaponSys.getSpec().zoomFov : 56;
  camera.fov = THREE.MathUtils.lerp(camera.fov, targetFov, 0.18);
  camera.updateProjectionMatrix();

  // Over-the-Shoulder Third-Person Camera
  const camDist = isScoped ? 3.2 : 6.8;
  const shoulderRight = isScoped ? 0.65 : 0.95;
  const rx = Math.cos(cameraYaw) * shoulderRight;
  const rz = -Math.sin(cameraYaw) * shoulderRight;

  const camX = player.root.position.x + Math.sin(cameraYaw) * Math.cos(cameraPitch) * camDist + rx;
  const camY = player.root.position.y + Math.sin(cameraPitch) * camDist + 1.85;
  const camZ = player.root.position.z + Math.cos(cameraYaw) * Math.cos(cameraPitch) * camDist + rz;
  camera.position.lerp(new THREE.Vector3(camX, camY, camZ), 0.28);

  // Aim sightline vector directly through center crosshair
  const aimDir = new THREE.Vector3(
    -Math.sin(cameraYaw) * Math.cos(cameraPitch),
    -Math.sin(cameraPitch) + 0.04,
    -Math.cos(cameraYaw) * Math.cos(cameraPitch)
  ).normalize();

  const lookAtPoint = player.root.position
    .clone()
    .add(new THREE.Vector3(rx, 1.55, rz))
    .addScaledVector(aimDir, 25);
  camera.lookAt(lookAtPoint);

  // Weapon Firing
  if (isFiring) {
    const muzzleOrigin = player.root.position
      .clone()
      .add(new THREE.Vector3(rx * 0.5, 1.45, rz * 0.5))
      .addScaledVector(aimDir, 1.1);
    weaponSys.tryFire(muzzleOrigin, aimDir);
  }

  // Update Ballistics & Bot Combat
  weaponSys.update(
    botManager,
    () => triggerHitmarker(),
    (killedBot) => {
      showBanner(`💥 Neutralized ${killedBot.label} (${botManager.bots.length} remaining)`);
    }
  );

  botManager.update(player.root.position, camera.position, (dmg) => {
    lastDamageTime = now;
    if (shield > 0) {
      const absorbed = Math.min(shield, dmg);
      shield -= absorbed;
      const overflow = dmg - absorbed;
      hp = Math.max(0, hp - overflow);
    } else {
      hp = Math.max(0, hp - dmg);
    }

    if (hp <= 0 && !missionEnded) {
      endMission(false);
    }
  });

  // Regenerate Kinetic Shield if out of combat for 3.5 seconds
  if (now - lastDamageTime > 3500 && shield < 100) {
    shield = Math.min(100, shield + 14 * dt);
  }

  // Relay Beacon Capture & Nearest Objective Check
  let nearestRelay = null;
  let nearestDist = Infinity;

  for (const r of relays) {
    const dist = Math.hypot(player.root.position.x - r.pos.x, player.root.position.z - r.pos.z);
    if (!r.secured && dist < nearestDist) {
      nearestDist = dist;
      nearestRelay = r;
    }

    if (!r.secured && dist < 7.5) {
      if (botManager.hasBotsNear(r.pos, 28)) {
        showBanner(`⚠️ Eliminate nearby AEGIS guards before hacking ${r.name}!`);
      } else {
        r.captureProgress = Math.min(100, r.captureProgress + 32 * dt);
        showBanner(`📡 Hacking ${r.name}: ${Math.round(r.captureProgress)}%`);

        if (r.captureProgress >= 100) {
          r.secured = true;
          r.coreMat.color.set('#38bdf8');
          r.coreMat.emissive.set('#0284c7');
          r.beamMat.color.set('#38bdf8');
          r.ringMat.color.set('#38bdf8');
          audio.playRelaySecured();
          hp = Math.min(100, hp + 35); // Field med-boost on relay capture!
          shield = 100;
          showBanner(`✅ ${r.name} SECURED! Shield & Suit Restored!`);
        }
      }
    }
  }

  // Update HUD Readouts
  const biome = getBiomeAt(player.root.position.x, player.root.position.z);
  biomeBadgeEl.textContent = biome.name;
  biomeBadgeEl.style.background = biome.color;

  const securedCount = relays.filter((r) => r.secured).length;
  botsRemEl.textContent = `${botManager.bots.length} / ${botManager.totalSpawned}`;
  relaysSecEl.textContent = `${securedCount} / 4`;
  nearestObjEl.textContent = nearestRelay
    ? `${nearestRelay.code} (${Math.round(nearestDist)}m)`
    : 'All Relays Online!';

  shieldValEl.textContent = Math.round(shield);
  shieldFillEl.style.width = `${Math.max(0, shield)}%`;
  hpValEl.textContent = Math.round(hp);
  hpFillEl.style.width = `${Math.max(0, hp)}%`;

  updateWeaponHUD();
  drawRadar();

  // Check Win Condition: All 24 Bots Defeated AND All 4 Relays Secured
  if (botManager.bots.length === 0 && securedCount === 4 && !missionEnded) {
    endMission(true);
  }

  renderer.render(scene, camera);
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

animate();

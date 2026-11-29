(function () {
  'use strict';

  const DB = window.JVGameDB;
  const AudioFX = window.JVAudio;
  const Models = window.JVModels3D;
  const World3D = window.JVWorld3D;

  // --- Scene & Renderer ---
  const wrap = document.getElementById('sceneWrap');
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b132b);
  scene.fog = new THREE.FogExp2(0x0b132b, 0.0042);

  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.4, 420);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
  renderer.setSize(window.innerWidth, window.innerHeight);
  wrap.appendChild(renderer.domElement);

  // Vice City sunset + neon lighting
  const hemi = new THREE.HemisphereLight(0xffd6a5, 0x1e293b, 1.05);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffb77a, 1.15);
  sun.position.set(80, 120, 60);
  scene.add(sun);

  const world = World3D.buildWorld(scene);

  // --- State ---
  let state = { ...DB.DEFAULT_SAVE };
  let running = false;
  let paused = false;
  let camYawOffset = 0;
  let camModeIdx = 0;
  const CAM_MODES = ['chase', 'close', 'top'];
  let screenShake = 0;
  let shieldFlash = 0;
  let toastTimer = 0;
  let saveTimer = 0;
  let missionTimer = 0;
  let fireHeld = false;
  let p2FireHeld = false;
  let p1FireCooldown = 0;
  let p2FireCooldown = 0;
  let nitroActive = false;

  const keys = Object.create(null);
  const joy = { x: 0, y: 0, active: false };

  // --- Entities ---
  const player = {
    x: 0,
    z: 0,
    y: 0,
    angle: 0,
    speed: 0,
    health: 100, // Never drops — player CANNOT get out
    inCar: null,
    walkPhase: 0,
    meshObj: Models.createCharacterMesh({
      role: 'player',
      shirt: 0xe11d48,
      pants: 0x0f172a,
      skin: 0xe6b892,
      hair: 0x111827,
      hasGun: true,
      ringColor: 0xfacc15
    })
  };
  scene.add(player.meshObj.root);

  const partner = {
    x: 3.5,
    z: 2.5,
    y: 0,
    angle: 0,
    speed: 0,
    inCar: null,
    walkPhase: 0,
    lastManualTime: -999,
    meshObj: Models.createCharacterMesh({
      role: 'partner',
      shirt: 0x2563eb,
      pants: 0x1e293b,
      skin: 0xd9a17b,
      hair: 0x111827,
      hasGun: true,
      ringColor: 0x38bdf8
    })
  };
  scene.add(partner.meshObj.root);

  const cars = [];
  const policeCars = [];
  const npcs = [];
  const bullets = [];
  const particles = [];
  const pickups = [];

  function spawnCar(spec, x, z, angle, isTraffic) {
    const meshObj = Models.createCarMesh(spec);
    meshObj.root.position.set(x, 0, z);
    meshObj.root.rotation.y = angle;
    scene.add(meshObj.root);
    const car = {
      spec,
      x,
      z,
      y: 0,
      vy: 0,
      vx: 0,
      vz: 0,
      spinVel: 0,
      roll: 0,
      angle,
      speed: isTraffic ? 14 : 0,
      occupied: false,
      isPolice: spec.style === 'police',
      isTraffic: !!isTraffic,
      damage: 0, // Indestructible!
      meshObj,
      sirenPhase: Math.random() * 6,
      hitCooldown: 0
    };
    if (car.isPolice && isTraffic) {
      policeCars.push(car);
    } else {
      cars.push(car);
    }
    return car;
  }

  // Spawn player's signature parked cars near start & garage
  spawnCar(DB.VEHICLES[0], -8, 10, 0, false);
  spawnCar(DB.VEHICLES[1], -88, -68, Math.PI / 2, false);
  spawnCar(DB.VEHICLES[2], 12, -12, Math.PI, false);
  spawnCar(DB.VEHICLES[3], -14, -70, 0, false);

  // Traffic cars roaming roads
  for (let i = 0; i < 12; i++) {
    const onXRoad = i % 2 === 0;
    const lane = World3D.ROAD_CENTERS[i % World3D.ROAD_CENTERS.length];
    const spec = DB.VEHICLES[i % 4];
    const x = onXRoad ? ((i * 53) % 280) - 140 : lane + 3.2;
    const z = onXRoad ? lane + 3.2 : ((i * 61) % 280) - 140;
    const ang = onXRoad ? Math.PI / 2 : 0;
    spawnCar(spec, x, z, ang, true);
  }

  // Police cruisers (chasing when wanted > 0)
  for (let i = 0; i < 5; i++) {
    const ang = (i / 5) * Math.PI * 2;
    const px = -70 + Math.cos(ang) * 28;
    const pz = 70 + Math.sin(ang) * 28;
    spawnCar(DB.VEHICLES[4], px, pz, ang, true);
  }

  function spawnNPC(role, x, z) {
    const isRaider = role === 'raider';
    const isCop = role === 'police';
    const shirtColors = [0x38bdf8, 0xa855f7, 0x22c55e, 0xf472b6];
    const meshObj = Models.createCharacterMesh({
      role,
      shirt: isRaider ? 0xea580c : isCop ? 0x1d4ed8 : shirtColors[npcs.length % 4],
      pants: isCop ? 0x0f172a : 0x334155,
      skin: 0xd9a17b,
      hair: 0x111827,
      hasGun: isRaider || isCop,
      ringColor: isRaider ? 0xff3b30 : isCop ? 0x3b82f6 : 0
    });
    meshObj.root.position.set(x, 0, z);
    scene.add(meshObj.root);
    const npc = {
      role,
      x,
      z,
      y: 0,
      vx: 0,
      vz: 0,
      angle: Math.random() * Math.PI * 2,
      hp: isRaider ? 95 : isCop ? 110 : 55,
      maxHp: isRaider ? 95 : isCop ? 110 : 55,
      dead: false,
      respawnTimer: 0,
      walkPhase: Math.random() * 6,
      fireCooldown: 1 + Math.random() * 2,
      meshObj
    };
    npcs.push(npc);
    return npc;
  }

  // Populate city with Raiders, Pedestrians, and Police Officers
  for (let i = 0; i < 10; i++) {
    const rx = ((i * 83) % 240) - 120;
    const rz = ((i * 97) % 240) - 120;
    spawnNPC('raider', rx === 0 ? 35 : rx, rz === 0 ? -35 : rz);
  }
  for (let i = 0; i < 14; i++) {
    const px = ((i * 67) % 260) - 130;
    const pz = ((i * 79) % 260) - 130;
    spawnNPC('ped', px, pz);
  }
  for (let i = 0; i < 6; i++) {
    spawnNPC('police', -70 + (i - 3) * 14, 70 + ((i % 2) * 18 - 9));
  }

  // --- Shared Particle / Bullet Geometries ---
  const bulletGeo = new THREE.SphereGeometry(0.18, 6, 6);
  const sparkGeo = new THREE.BoxGeometry(0.28, 0.28, 0.28);
  const cashGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.16, 10);
  const cashMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });

  function spawnParticles(x, y, z, colorHex, count, speedScale) {
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(sparkGeo, mat);
      m.position.set(x, y, z);
      scene.add(m);
      const a = Math.random() * Math.PI * 2;
      const spd = (3 + Math.random() * 10) * (speedScale || 1);
      particles.push({
        mesh: m,
        vx: Math.cos(a) * spd,
        vy: 3 + Math.random() * 8 * (speedScale || 1),
        vz: Math.sin(a) * spd,
        life: 0.45 + Math.random() * 0.4
      });
    }
  }

  function spawnCashPickup(x, z, amount) {
    const m = new THREE.Mesh(cashGeo, cashMat);
    m.position.set(x, 0.7, z);
    m.rotation.x = Math.PI / 2;
    scene.add(m);
    pickups.push({ mesh: m, x, z, amount, life: 30 });
  }

  // --- Collision Helpers ---
  function clampWorld(v) {
    return Math.max(-World3D.WORLD_LIMIT, Math.min(World3D.WORLD_LIMIT, v));
  }

  function resolveBuildingCollision(entity, radius) {
    entity.x = clampWorld(entity.x);
    entity.z = clampWorld(entity.z);
    for (let i = 0; i < world.colliders.length; i++) {
      const c = world.colliders[i];
      const dx = entity.x - c.x;
      const dz = entity.z - c.z;
      const ox = c.hw + radius - Math.abs(dx);
      const oz = c.hd + radius - Math.abs(dz);
      if (ox > 0 && oz > 0) {
        if (ox < oz) {
          entity.x += dx >= 0 ? ox : -ox;
        } else {
          entity.z += dz >= 0 ? oz : -oz;
        }
      }
    }
  }

  function distXZ(a, b) {
    return Math.hypot(a.x - b.x, a.z - b.z);
  }

  // --- Language & UI Helpers ---
  function isGu() {
    return state.lang === 'gu';
  }

  function showToast(textEn, textGu) {
    const el = document.getElementById('toastBanner');
    el.textContent = isGu() && textGu ? textGu : textEn;
    el.classList.remove('hidden');
    toastTimer = 2.6;
  }

  function getActiveWeapon() {
    return DB.WEAPONS.find((w) => w.id === state.activeWeaponId) || DB.WEAPONS[3];
  }

  function getActiveMission() {
    return DB.MISSIONS[state.missionStep % DB.MISSIONS.length];
  }

  function updateMissionUI() {
    const m = getActiveMission();
    const stepNum = (state.missionStep % DB.MISSIONS.length) + 1;
    document.getElementById('missionTag').textContent =
      (isGu() ? 'મિશન ' : 'MISSION ') + stepNum + '/' + DB.MISSIONS.length;
    let progressSuffix = '';
    if (m.type === 'kills' || m.type === 'crashes') {
      progressSuffix = ` (${Math.floor(state.missionProgress)}/${m.targetCount})`;
    } else if (m.type === 'evade') {
      progressSuffix = ` (${Math.floor(state.missionProgress)}s/${m.targetSeconds}s)`;
    }
    document.getElementById('missionTitle').textContent =
      (isGu() ? m.titleGu : m.titleEn) + progressSuffix;
    document.getElementById('missionDesc').textContent = isGu() ? m.descGu : m.descEn;

    const d = Math.round(Math.hypot(m.x - player.x, m.z - player.z));
    document.getElementById('missionDist').textContent = `${d}m`;

    world.beaconGroup.position.set(m.x, 0, m.z);
  }

  function updateHUD() {
    const dist = DB.getDistrict(player.x, player.z);
    document.getElementById('districtLabel').textContent = isGu() ? dist.gu : dist.en;

    document.getElementById('hpPill').textContent = isGu() ? 'HP ∞ • ક્યારેય આઉટ નહીં' : 'HP ∞ • NEVER OUT';
    document.getElementById('carPill').textContent = player.inCar
      ? (isGu() ? `${player.inCar.spec.nameGu} • 0% ડેમેજ` : `${player.inCar.spec.nameEn} • 0% DMG`)
      : (isGu() ? 'કાર: 0% ડેમેજ' : 'CAR: 0% DMG');
    document.getElementById('cashPill').textContent = `$${state.cash.toLocaleString()}`;

    const stars = '★'.repeat(state.wanted) + '☆'.repeat(5 - state.wanted);
    document.getElementById('wantedStars').textContent = stars;
    document.getElementById('wantedStatus').textContent = state.wanted > 0
      ? (isGu() ? 'પોલીસ પાછળ (પકડી ના શકે!)' : "CHASED (CAN'T CATCH YOU)")
      : (isGu() ? 'સેફ' : 'SAFE');
    document.getElementById('btnClearStars').classList.toggle('hidden', state.wanted === 0);

    const w = getActiveWeapon();
    document.getElementById('btnWeapon').textContent = `🔫 ${w.short}`;
    document.getElementById('btnSound').textContent = state.soundOn ? '🔊' : '🔇';
    document.getElementById('btnP2Fire').classList.toggle('hidden', !state.twoPlayer);

    const camNames = isGu() ? ['📷 3D ચેઝ', '📷 ક્લોઝ', '📷 ટોપ'] : ['📷 3D', '📷 CLOSE', '📷 TOP'];
    document.getElementById('btnCam').textContent = camNames[camModeIdx];

    const p2Label = isGu()
      ? `👥 2 પ્લેયર: ${state.twoPlayer ? 'ON' : 'OFF'}`
      : `👥 LOCAL 2 PLAYER: ${state.twoPlayer ? 'ON' : 'OFF'}`;
    document.getElementById('btnTwoPlayer').textContent = p2Label;
    document.getElementById('btnPause2P').textContent = p2Label;
    document.getElementById('btnStartGame').textContent = isGu() ? '▶ ગેમ શરૂ કરો' : '▶ PLAY GAME';

    // Nearby car highlight on CAR button
    if (player.inCar) {
      document.getElementById('btnEnterCar').textContent = isGu() ? 'ઉતરો' : 'EXIT';
      document.getElementById('btnEnterCar').classList.remove('nearby');
    } else {
      document.getElementById('btnEnterCar').textContent = isGu() ? 'કાર' : 'CAR';
      const near = findNearestCar(player, 7.5);
      document.getElementById('btnEnterCar').classList.toggle('nearby', !!near);
    }

    updateMissionUI();
  }

  function advanceMission() {
    const m = getActiveMission();
    state.cash += m.reward;
    state.missionsDone += 1;
    state.missionStep = (state.missionStep + 1) % DB.MISSIONS.length;
    state.missionProgress = 0;
    if (m.id === 'safe_house') {
      state.wanted = 0;
    }
    AudioFX.playChime(true);
    showToast(`MISSION COMPLETE! +$${m.reward}`, `મિશન પૂરું! +$${m.reward}`);
    DB.store.addLog(`Completed: ${m.titleEn} (+$${m.reward})`);
    DB.store.save({ ...state, playerX: player.x, playerZ: player.z, playerAngle: player.angle });
    updateHUD();
  }

  function findNearestCar(who, maxDist) {
    let best = null;
    let bestD = maxDist;
    const all = cars.concat(policeCars);
    for (let i = 0; i < all.length; i++) {
      const c = all[i];
      if (c.occupied) continue;
      const d = distXZ(who, c);
      if (d < bestD) {
        best = c;
        bestD = d;
      }
    }
    return best;
  }

  function toggleEnterCar(who) {
    if (who.inCar) {
      const car = who.inCar;
      car.occupied = false;
      who.inCar = null;
      who.x = car.x + Math.cos(car.angle) * 2.6;
      who.z = car.z - Math.sin(car.angle) * 2.6;
      who.meshObj.root.visible = true;
      resolveBuildingCollision(who, 0.7);
      updateHUD();
      return;
    }
    const near = findNearestCar(who, 8.2);
    if (near) {
      near.occupied = true;
      near.isTraffic = false;
      near.vx = 0;
      near.vz = 0;
      near.spinVel = 0;
      near.roll = 0;
      who.inCar = near;
      who.meshObj.root.visible = false;
      state.activeVehicleId = near.spec.id;
      AudioFX.playChime(false);
      showToast(
        `${near.spec.nameEn} — 0% Damage Mode!`,
        `${near.spec.nameGu} — ૦% ડેમેજ!`
      );
      updateHUD();
    } else if (who === player) {
      showToast('Walk closer to a car or pick one in 🚗 DB!', 'કારની નજીક જાઓ અથવા 🚗 DB માંથી લો!');
    }
  }

  function cycleWeapon() {
    const idx = DB.WEAPONS.findIndex((w) => w.id === state.activeWeaponId);
    const next = DB.WEAPONS[(idx + 1) % DB.WEAPONS.length];
    state.activeWeaponId = next.id;
    AudioFX.playChime(false);
    showToast(`Weapon: ${next.nameEn}`, `હથિયાર: ${next.nameGu}`);
    updateHUD();
  }

  function findAutoAimTarget(shooter) {
    let best = null;
    let bestScore = 999;
    const fx = Math.sin(shooter.angle);
    const fz = Math.cos(shooter.angle);
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      if (n.dead) continue;
      const dx = n.x - shooter.x;
      const dz = n.z - shooter.z;
      const d = Math.hypot(dx, dz);
      if (d > 48 || d < 0.5) continue;
      const dot = (dx / d) * fx + (dz / d) * fz;
      // Generous Free Fire style auto-aim cone (or very close 360 lock)
      if (dot > 0.22 || d < 14) {
        const roleBonus = n.role === 'raider' ? 0 : n.role === 'police' ? 5 : 14;
        const score = d + roleBonus - dot * 8;
        if (score < bestScore) {
          bestScore = score;
          best = n;
        }
      }
    }
    return best;
  }

  function fireGun(shooter, isFriendly) {
    const w = getActiveWeapon();
    const src = shooter.inCar || shooter;
    const target = findAutoAimTarget(shooter);
    let aimAngle = shooter.angle;
    if (target) {
      aimAngle = Math.atan2(target.x - src.x, target.z - src.z);
      if (!shooter.inCar) shooter.angle = aimAngle;
    }

    AudioFX.playShot(w.sound);

    if (shooter.meshObj.muzzle && !shooter.inCar) {
      shooter.meshObj.muzzle.visible = true;
      setTimeout(() => {
        shooter.meshObj.muzzle.visible = false;
      }, 65);
    }

    for (let p = 0; p < w.pellets; p++) {
      const ang = aimAngle + (Math.random() - 0.5) * w.spread;
      const bMat = new THREE.MeshBasicMaterial({ color: w.color });
      const mesh = new THREE.Mesh(bulletGeo, bMat);
      const bx = src.x + Math.sin(ang) * 1.4;
      const bz = src.z + Math.cos(ang) * 1.4;
      mesh.position.set(bx, 1.25, bz);
      scene.add(mesh);
      bullets.push({
        mesh,
        x: bx,
        z: bz,
        vx: Math.sin(ang) * w.speed,
        vz: Math.cos(ang) * w.speed,
        damage: w.damage,
        life: w.range / w.speed,
        friendly: isFriendly
      });
    }
  }

  function handleNpcEliminated(npc, byCrash) {
    if (npc.dead) return;
    npc.dead = true;
    npc.respawnTimer = 8;
    npc.meshObj.root.visible = false;
    spawnParticles(npc.x, 1.1, npc.z, 0xff4757, 12, 0.9);
    const reward = npc.role === 'raider' ? 300 : npc.role === 'police' ? 400 : 150;
    spawnCashPickup(npc.x, npc.z, reward);

    state.kills += 1;
    // Eliminating someone ALWAYS triggers/raises Police Chase!
    const prevWanted = state.wanted;
    state.wanted = Math.min(5, Math.max(1, state.wanted + 1));
    if (prevWanted === 0) {
      showToast(
        "🚨 POLICE CHASING YOU! (They CAN'T catch you!)",
        '🚨 પોલીસ પાછળ પડી! (પકડી નહીં શકે!)'
      );
      DB.store.addLog('Police chase started — unstoppable escape!');
    }

    const m = getActiveMission();
    if (m.type === 'kills' && (npc.role === 'raider' || npc.role === 'police' || byCrash)) {
      state.missionProgress += 1;
      if (state.missionProgress >= m.targetCount) {
        advanceMission();
      }
    }
    updateHUD();
  }

  function triggerCarCrash(playerCar, otherCar, impactSpeed) {
    if (otherCar.hitCooldown > 0) return;
    otherCar.hitCooldown = 0.45;
    const dx = otherCar.x - playerCar.x;
    const dz = otherCar.z - playerCar.z;
    const d = Math.hypot(dx, dz) || 1;
    const nx = dx / d;
    const nz = dz / d;

    // Launch the OTHER car cleanly while player's car gets ZERO damage!
    const knock = Math.max(18, Math.min(48, impactSpeed * 1.15));
    otherCar.vx = nx * knock;
    otherCar.vz = nz * knock;
    otherCar.vy = 4.5 + Math.min(5, impactSpeed * 0.12);
    otherCar.spinVel = (Math.random() > 0.5 ? 1 : -1) * (4 + Math.random() * 5);

    playerCar.damage = 0; // Guaranteed 0% damage!
    screenShake = Math.min(0.65, 0.25 + impactSpeed * 0.01);
    AudioFX.playCrash(impactSpeed / 40);
    spawnParticles((playerCar.x + otherCar.x) / 2, 1.1, (playerCar.z + otherCar.z) / 2, 0xffaa00, 16, 1.2);

    state.crashes += 1;
    state.cash += 100;
    if (otherCar.isPolice) {
      state.wanted = Math.min(5, Math.max(1, state.wanted + 1));
    }

    const m = getActiveMission();
    if (m.type === 'crashes') {
      state.missionProgress += 1;
      showToast(`💥 CAR CRASH! (${state.missionProgress}/${m.targetCount}) • 0% DMG`, `💥 કાર ક્રેશ! ૦% ડેમેજ`);
      if (state.missionProgress >= m.targetCount) {
        advanceMission();
      }
    } else {
      showToast('💥 CAR CRASH +$100 • 0% CAR DMG!', '💥 કાર ક્રેશ +$100 • ૦% ડેમેજ!');
    }
    updateHUD();
  }

  // --- Spawn Selected Vehicle From Garage DB ---
  function spawnFromGarage(vehicleId) {
    const spec = DB.VEHICLES.find((v) => v.id === vehicleId);
    if (!spec) return;
    if (player.inCar) {
      player.inCar.occupied = false;
      player.inCar = null;
      player.meshObj.root.visible = true;
    }
    const sx = clampWorld(player.x + Math.sin(player.angle) * 5.5);
    const sz = clampWorld(player.z + Math.cos(player.angle) * 5.5);
    const newCar = spawnCar(spec, sx, sz, player.angle, false);
    resolveBuildingCollision(newCar, 2.5);
    newCar.occupied = true;
    player.inCar = newCar;
    player.x = newCar.x;
    player.z = newCar.z;
    player.meshObj.root.visible = false;
    state.activeVehicleId = spec.id;
    DB.store.addLog(`Spawned ${spec.nameEn} from in-APK garage`);
    DB.store.save({ activeVehicleId: spec.id });
    document.getElementById('garageModal').classList.add('hidden');
    AudioFX.playChime(true);
    showToast(`${spec.nameEn} Ready — 0% Damage!`, `${spec.nameGu} તૈયાર — ૦% ડેમેજ!`);
    updateHUD();
  }

  function renderGarageModal() {
    const grid = document.getElementById('garageGrid');
    grid.innerHTML = '';
    DB.VEHICLES.forEach((v) => {
      const card = document.createElement('button');
      card.className = 'veh-card' + (state.activeVehicleId === v.id ? ' active' : '');
      const hex = '#' + v.color.toString(16).padStart(6, '0');
      card.innerHTML = `
        <div class="veh-swatch" style="background:${hex}"></div>
        <div class="veh-name">${isGu() ? v.nameGu : v.nameEn}</div>
        <div class="veh-meta">SPD ${v.maxSpeed} • MASS ${v.mass} • 0% DMG</div>
      `;
      card.addEventListener('click', () => spawnFromGarage(v.id));
      grid.appendChild(card);
    });

    document.getElementById('statKills').textContent = state.kills;
    document.getElementById('statCrashes').textContent = state.crashes;
    document.getElementById('statMissions').textContent = state.missionsDone;
    document.getElementById('statCash').textContent = `$${state.cash.toLocaleString()}`;

    const logBox = document.getElementById('dbLogBox');
    logBox.innerHTML = DB.store.logs.length
      ? DB.store.logs.map((l) => `<div>[${l.time}] ${l.message}</div>`).join('')
      : '<div>[IN-APK DB] Ready offline.</div>';
  }

  // --- Controls Binding ---
  window.addEventListener('keydown', (e) => {
    keys[e.code] = true;
    if (!running || paused) {
      if (e.code === 'Escape' && running) togglePause();
      return;
    }
    if (e.code === 'KeyE') toggleEnterCar(player);
    if (e.code === 'KeyQ' || e.code === 'Tab') {
      e.preventDefault();
      cycleWeapon();
    }
    if (e.code === 'KeyV') {
      camModeIdx = (camModeIdx + 1) % CAM_MODES.length;
      updateHUD();
    }
    if (e.code === 'Escape') togglePause();
    // P2 manual keys
    if (e.code.startsWith('Arrow')) partner.lastManualTime = performance.now();
    if (e.code === 'Enter' || e.code === 'ShiftRight' || e.code === 'KeyL') {
      partner.lastManualTime = performance.now();
      p2FireHeld = true;
    }
    if (e.code === 'KeyK' || e.code === 'ControlRight') {
      partner.lastManualTime = performance.now();
      if (state.twoPlayer) toggleEnterCar(partner);
    }
  });

  window.addEventListener('keyup', (e) => {
    keys[e.code] = false;
    if (e.code === 'Enter' || e.code === 'ShiftRight' || e.code === 'KeyL') {
      p2FireHeld = false;
    }
  });

  // Virtual Joystick
  const joystick = document.getElementById('joystick');
  const stick = document.getElementById('stick');
  function updateJoystick(e) {
    if (!joy.active) return;
    const rect = joystick.getBoundingClientRect();
    let dx = e.clientX - (rect.left + rect.width / 2);
    let dy = e.clientY - (rect.top + rect.height / 2);
    const maxR = rect.width * 0.36;
    const len = Math.hypot(dx, dy);
    if (len > maxR) {
      dx = (dx / len) * maxR;
      dy = (dy / len) * maxR;
    }
    joy.x = dx / maxR;
    joy.y = dy / maxR;
    stick.style.transform = `translate(${dx}px, ${dy}px)`;
  }
  joystick.addEventListener('pointerdown', (e) => {
    AudioFX.init();
    joy.active = true;
    joystick.setPointerCapture(e.pointerId);
    updateJoystick(e);
  });
  joystick.addEventListener('pointermove', updateJoystick);
  const resetJoy = () => {
    joy.active = false;
    joy.x = 0;
    joy.y = 0;
    stick.style.transform = 'translate(0, 0)';
  };
  joystick.addEventListener('pointerup', resetJoy);
  joystick.addEventListener('pointercancel', resetJoy);

  // Camera drag orbit on 3D canvas
  let dragCam = { active: false, pointerId: null, lastX: 0 };
  wrap.addEventListener('pointerdown', (e) => {
    if (!running || paused) return;
    AudioFX.init();
    dragCam.active = true;
    dragCam.pointerId = e.pointerId;
    dragCam.lastX = e.clientX;
  });
  wrap.addEventListener('pointermove', (e) => {
    if (!dragCam.active || e.pointerId !== dragCam.pointerId) return;
    const dx = e.clientX - dragCam.lastX;
    dragCam.lastX = e.clientX;
    camYawOffset -= dx * 0.008;
  });
  wrap.addEventListener('pointerup', (e) => {
    if (e.pointerId === dragCam.pointerId) dragCam.active = false;
  });

  // Action Buttons
  const btnFire = document.getElementById('btnFire');
  btnFire.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    AudioFX.init();
    fireHeld = true;
  });
  window.addEventListener('pointerup', () => {
    fireHeld = false;
    p2FireHeld = false;
    nitroActive = false;
  });

  document.getElementById('btnEnterCar').addEventListener('pointerdown', (e) => {
    e.preventDefault();
    AudioFX.init();
    toggleEnterCar(player);
  });

  document.getElementById('btnWeapon').addEventListener('click', () => {
    AudioFX.init();
    cycleWeapon();
  });

  const btnNitro = document.getElementById('btnNitro');
  btnNitro.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    AudioFX.init();
    nitroActive = true;
  });

  const btnP2Fire = document.getElementById('btnP2Fire');
  btnP2Fire.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    AudioFX.init();
    p2FireHeld = true;
    partner.lastManualTime = performance.now();
  });

  document.getElementById('btnCam').addEventListener('click', () => {
    camModeIdx = (camModeIdx + 1) % CAM_MODES.length;
    updateHUD();
  });

  document.getElementById('btnClearStars').addEventListener('click', () => {
    state.wanted = 0;
    AudioFX.playChime(true);
    showToast('Wanted Cleared!', 'પોલીસ સ્ટાર ક્લિયર!');
    updateHUD();
  });

  document.getElementById('btnGarage').addEventListener('click', () => {
    renderGarageModal();
    document.getElementById('garageModal').classList.remove('hidden');
  });
  document.getElementById('btnCloseGarage').addEventListener('click', () => {
    document.getElementById('garageModal').classList.add('hidden');
  });

  function toggleLang() {
    state.lang = state.lang === 'en' ? 'gu' : 'en';
    DB.store.save({ lang: state.lang });
    updateHUD();
    showToast('Language: English', 'ભાષા: ગુજરાતી');
  }
  document.getElementById('btnLang').addEventListener('click', toggleLang);
  document.getElementById('btnMenuLang').addEventListener('click', toggleLang);

  document.getElementById('btnSound').addEventListener('click', () => {
    AudioFX.init();
    state.soundOn = !state.soundOn;
    AudioFX.setMuted(!state.soundOn);
    DB.store.save({ soundOn: state.soundOn });
    updateHUD();
  });

  function togglePause() {
    if (!running) return;
    paused = !paused;
    document.getElementById('pauseOverlay').classList.toggle('hidden', !paused);
    updateHUD();
  }
  document.getElementById('btnPause').addEventListener('click', togglePause);
  document.getElementById('btnResume').addEventListener('click', togglePause);

  function toggleTwoPlayer() {
    state.twoPlayer = !state.twoPlayer;
    partner.meshObj.root.visible = state.twoPlayer && !partner.inCar;
    DB.store.save({ twoPlayer: state.twoPlayer });
    updateHUD();
  }
  document.getElementById('btnTwoPlayer').addEventListener('click', toggleTwoPlayer);
  document.getElementById('btnPause2P').addEventListener('click', toggleTwoPlayer);

  document.getElementById('btnStartGame').addEventListener('click', () => {
    AudioFX.init();
    AudioFX.setMuted(!state.soundOn);
    document.getElementById('menuOverlay').classList.add('hidden');
    running = true;
    paused = false;
    partner.meshObj.root.visible = state.twoPlayer && !partner.inCar;
    AudioFX.playChime(true);
    updateHUD();
  });

  document.getElementById('btnResetSave').addEventListener('click', async () => {
    state = await DB.store.reset();
    if (player.inCar) {
      player.inCar.occupied = false;
      player.inCar = null;
      player.meshObj.root.visible = true;
    }
    player.x = 0;
    player.z = 0;
    player.angle = 0;
    paused = false;
    document.getElementById('pauseOverlay').classList.add('hidden');
    updateHUD();
    showToast('New Game Started (DB Reset)', 'નવી ગેમ શરૂ!');
  });

  // Android Hardware Back Button Bridge
  window.handleAndroidBack = function () {
    const garage = document.getElementById('garageModal');
    if (!garage.classList.contains('hidden')) {
      garage.classList.add('hidden');
      return true;
    }
    if (running && !paused) {
      togglePause();
      return true;
    }
    return false;
  };

  // --- Update Simulation ---
  function updatePlayer(dt) {
    let mx = joy.x;
    let my = joy.y;
    if (keys.KeyA) mx -= 1;
    if (keys.KeyD) mx += 1;
    if (keys.KeyW) my -= 1;
    if (keys.KeyS) my += 1;

    const boost = nitroActive || keys.ShiftLeft;

    if (player.inCar) {
      const car = player.inCar;
      car.damage = 0; // ALWAYS zero damage
      const throttle = -my;
      const steer = -mx; // Left (mx < 0) turns left (+angle)
      const topSpeed = car.spec.maxSpeed * (boost ? 1.38 : 1.0);
      const accel = car.spec.accel * (boost ? 1.55 : 1.0);

      if (Math.abs(throttle) > 0.05) {
        car.speed += throttle * accel * dt;
      } else {
        car.speed *= Math.pow(0.94, dt * 60);
      }
      car.speed = Math.max(-22, Math.min(topSpeed, car.speed));

      if (Math.abs(car.speed) > 1.2) {
        const dirSign = car.speed >= 0 ? 1 : -1;
        car.angle += steer * car.spec.turnSpeed * dt * dirSign;
      }

      const vx = Math.sin(car.angle) * car.speed;
      const vz = Math.cos(car.angle) * car.speed;
      car.x += vx * dt;
      car.z += vz * dt;

      // Stunt ramp jumps
      for (let i = 0; i < world.ramps.length; i++) {
        const r = world.ramps[i];
        if (Math.hypot(car.x - r.x, car.z - r.z) < r.r && car.y <= 0.1 && Math.abs(car.speed) > 22) {
          car.vy = 11.5;
          state.cash += 200;
          AudioFX.playChime(true);
          showToast('🚀 RAMP STUNT +$200!', '🚀 જમ્પ સ્ટંટ +$200!');
        }
      }
      if (car.y > 0 || car.vy > 0) {
        car.y += car.vy * dt;
        car.vy -= 26 * dt;
        if (car.y <= 0) {
          car.y = 0;
          car.vy = 0;
        }
      }

      resolveBuildingCollision(car, 2.3);
      car.meshObj.root.position.set(car.x, car.y, car.z);
      car.meshObj.root.rotation.y = car.angle;
      car.meshObj.wheels.forEach((w) => {
        w.children[0].rotation.x += car.speed * dt * 1.4;
      });

      player.x = car.x;
      player.z = car.z;
      player.y = car.y;
      player.angle = car.angle;
      player.speed = Math.abs(car.speed);

      // Car vs Prop (CAR CRESH props!)
      for (let i = 0; i < world.props.length; i++) {
        const pr = world.props[i];
        if (pr.respawn > 0) continue;
        if (Math.hypot(car.x - pr.x, car.z - pr.z) < 2.6) {
          pr.vx = Math.sin(car.angle) * 26 + (Math.random() - 0.5) * 10;
          pr.vz = Math.cos(car.angle) * 26 + (Math.random() - 0.5) * 10;
          pr.vy = 9;
          pr.respawn = 6;
          spawnParticles(pr.x, 1, pr.z, 0xf59e0b, 8, 0.8);
          AudioFX.playCrash(0.45);
        }
      }

      // Car vs NPC Cars (CAR CRESH with ZERO player car damage!)
      const allOtherCars = cars.concat(policeCars);
      for (let i = 0; i < allOtherCars.length; i++) {
        const oc = allOtherCars[i];
        if (oc === car) continue;
        const d = distXZ(car, oc);
        if (d < 4.3 && Math.abs(car.speed) > 9) {
          triggerCarCrash(car, oc, Math.abs(car.speed));
        }
      }

      // Car vs Hostile NPCs / Pedestrians
      for (let i = 0; i < npcs.length; i++) {
        const n = npcs[i];
        if (n.dead) continue;
        if (distXZ(car, n) < 2.8 && Math.abs(car.speed) > 10) {
          handleNpcEliminated(n, true);
        }
      }
    } else {
      // On-foot 3D Free Fire movement (relative to camera forward!)
      const len = Math.hypot(mx, my);
      if (len > 0.08) {
        const nx = mx / Math.max(1, len);
        const ny = my / Math.max(1, len);
        // Camera sits behind (player.angle + camYawOffset), so forward dir on XZ:
        const camForward = player.angle + camYawOffset;
        // For intuitive touch joystick & WASD:
        // Move in screen-aligned camera basis using last stable camera angle?
        // Even better: when on foot, WASD/Joy moves along camera yaw!
        const moveAng = Math.atan2(nx, -ny) + camYawOffset;
        // Wait: standard right-handed Three.js: forward = (sin(yaw), cos(yaw)), right = (-cos(yaw), sin(yaw))?
        // Let's keep it crystal clear: W (my=-1) moves forward along camera look direction!
        const lookYaw = currentCamYaw;
        const fwdX = Math.sin(lookYaw);
        const fwdZ = Math.cos(lookYaw);
        const rightX = -Math.cos(lookYaw);
        const rightZ = Math.sin(lookYaw);
        const worldDX = fwdX * (-ny) + rightX * nx;
        const worldDZ = fwdZ * (-ny) + rightZ * nx;
        const walkSpd = (boost ? 19 : 13) * Math.min(1, len);
        player.x += worldDX * walkSpd * dt;
        player.z += worldDZ * walkSpd * dt;
        player.angle = Math.atan2(worldDX, worldDZ);
        player.speed = walkSpd;
        player.walkPhase += dt * 13;
      } else {
        player.speed = 0;
      }

      resolveBuildingCollision(player, 0.75);
      player.meshObj.root.position.set(player.x, 0, player.z);
      player.meshObj.root.rotation.y = player.angle;
      const swing = player.speed > 0.5 ? Math.sin(player.walkPhase) * 0.65 : 0;
      player.meshObj.leftLeg.rotation.x = swing;
      player.meshObj.rightLeg.rotation.x = -swing;
      player.meshObj.leftArm.rotation.x = -swing * 0.7;
    }

    // Player NEVER gets out: keep HP locked & flash shield aura when hit
    player.health = 100;
    if (player.meshObj.shieldAura) {
      if (shieldFlash > 0) {
        shieldFlash -= dt;
        player.meshObj.shieldAura.material.opacity = Math.max(0, shieldFlash * 1.4);
      } else {
        player.meshObj.shieldAura.material.opacity = 0;
      }
    }

    // Gun firing (both on foot & drive-by!)
    p1FireCooldown = Math.max(0, p1FireCooldown - dt);
    if ((fireHeld || keys.Space) && p1FireCooldown <= 0) {
      fireGun(player, true);
      p1FireCooldown = getActiveWeapon().fireRate;
    }
  }

  function updatePartner(dt) {
    if (!state.twoPlayer) {
      partner.meshObj.root.visible = false;
      return;
    }

    const manual = (performance.now() - partner.lastManualTime) < 4000;
    let dx = 0;
    let dz = 0;

    if (manual) {
      if (keys.ArrowLeft) dx -= 1;
      if (keys.ArrowRight) dx += 1;
      if (keys.ArrowUp) dz -= 1;
      if (keys.ArrowDown) dz += 1;
    }

    if (partner.inCar) {
      const car = partner.inCar;
      if (manual && (dx !== 0 || dz !== 0)) {
        car.speed = Math.max(-18, Math.min(44, car.speed - dz * 36 * dt));
        car.angle -= dx * 2.5 * dt;
      } else {
        car.speed *= Math.pow(0.92, dt * 60);
      }
      car.x += Math.sin(car.angle) * car.speed * dt;
      car.z += Math.cos(car.angle) * car.speed * dt;
      resolveBuildingCollision(car, 2.3);
      car.meshObj.root.position.set(car.x, 0, car.z);
      car.meshObj.root.rotation.y = car.angle;
      partner.x = car.x;
      partner.z = car.z;
      partner.angle = car.angle;
    } else {
      partner.meshObj.root.visible = true;
      if (manual && (dx !== 0 || dz !== 0)) {
        const len = Math.hypot(dx, dz) || 1;
        partner.x += (dx / len) * 14 * dt;
        partner.z += (dz / len) * 14 * dt;
        partner.angle = Math.atan2(dx, dz);
        partner.walkPhase += dt * 12;
      } else if (!manual) {
        // Smart Co-op Wingman follows P1 & fights alongside P1!
        const followX = player.x - Math.sin(player.angle) * 3.5 + Math.cos(player.angle) * 2.5;
        const followZ = player.z - Math.cos(player.angle) * 3.5 - Math.sin(player.angle) * 2.5;
        const fdx = followX - partner.x;
        const fdz = followZ - partner.z;
        const fd = Math.hypot(fdx, fdz);
        if (fd > 2.2) {
          const spd = fd > 14 ? 22 : 12.5;
          partner.x += (fdx / fd) * spd * dt;
          partner.z += (fdz / fd) * spd * dt;
          partner.angle = Math.atan2(fdx, fdz);
          partner.walkPhase += dt * 12;
        }
      }
      resolveBuildingCollision(partner, 0.7);
      partner.meshObj.root.position.set(partner.x, 0, partner.z);
      partner.meshObj.root.rotation.y = partner.angle;
      const sw = Math.sin(partner.walkPhase) * 0.55;
      partner.meshObj.leftLeg.rotation.x = sw;
      partner.meshObj.rightLeg.rotation.x = -sw;
    }

    p2FireCooldown = Math.max(0, p2FireCooldown - dt);
    const autoTarget = !manual ? findAutoAimTarget(partner) : null;
    if ((p2FireHeld || (autoTarget && distXZ(partner, autoTarget) < 28)) && p2FireCooldown <= 0) {
      fireGun(partner, true);
      p2FireCooldown = 0.38;
    }
  }

  function updateTrafficAndPoliceCars(dt) {
    // Normal traffic cars
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (c.occupied) continue;
      c.hitCooldown = Math.max(0, c.hitCooldown - dt);

      if (c.y > 0 || c.vy > 0 || Math.abs(c.vx) > 0.5 || Math.abs(c.vz) > 0.5) {
        c.x += c.vx * dt;
        c.z += c.vz * dt;
        c.vx *= Math.pow(0.92, dt * 60);
        c.vz *= Math.pow(0.92, dt * 60);
        c.angle += c.spinVel * dt;
        c.spinVel *= Math.pow(0.92, dt * 60);
        c.y += c.vy * dt;
        c.vy -= 24 * dt;
        if (c.y <= 0) {
          c.y = 0;
          c.vy = 0;
        }
      } else if (c.isTraffic) {
        c.x += Math.sin(c.angle) * c.speed * dt;
        c.z += Math.cos(c.angle) * c.speed * dt;
        if (Math.abs(c.x) > 195 || Math.abs(c.z) > 195) {
          c.angle += Math.PI;
          c.x = clampWorld(c.x);
          c.z = clampWorld(c.z);
        }
      }
      resolveBuildingCollision(c, 2.3);
      c.meshObj.root.position.set(c.x, c.y, c.z);
      c.meshObj.root.rotation.y = c.angle;
    }

    // Police cruisers: CHASE player when wanted > 0, NEVER catch/trap player!
    const activePoliceCount = state.wanted > 0 ? Math.min(policeCars.length, 1 + state.wanted) : 0;
    for (let i = 0; i < policeCars.length; i++) {
      const pc = policeCars[i];
      if (pc.occupied) continue;
      pc.hitCooldown = Math.max(0, pc.hitCooldown - dt);

      // Knockback physics if player crashed into this police car
      if (pc.y > 0 || pc.vy > 0 || Math.abs(pc.vx) > 0.8 || Math.abs(pc.vz) > 0.8) {
        pc.x += pc.vx * dt;
        pc.z += pc.vz * dt;
        pc.vx *= Math.pow(0.92, dt * 60);
        pc.vz *= Math.pow(0.92, dt * 60);
        pc.angle += pc.spinVel * dt;
        pc.spinVel *= Math.pow(0.92, dt * 60);
        pc.y += pc.vy * dt;
        pc.vy -= 24 * dt;
        if (pc.y <= 0) {
          pc.y = 0;
          pc.vy = 0;
        }
      } else if (i < activePoliceCount) {
        // Active chase!
        const dx = player.x - pc.x;
        const dz = player.z - pc.z;
        const d = Math.hypot(dx, dz) || 1;
        const targetAng = Math.atan2(dx, dz);

        // Smooth turn toward player
        let diff = targetAng - pc.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        pc.angle += Math.max(-2.6 * dt, Math.min(2.6 * dt, diff));

        // Police chase fast, BUT keep Anti-Catch buffer (never pin/arrest player!)
        const minSafeDist = player.inCar ? 7.4 : 6.0;
        if (d > minSafeDist) {
          const chaseSpd = 24 + state.wanted * 4.5;
          pc.x += Math.sin(pc.angle) * chaseSpd * dt;
          pc.z += Math.cos(pc.angle) * chaseSpd * dt;
        } else {
          // Anti-Catch Forcefield: Police slide/deflect around player — CAN'T CATCH YOU!
          const pushX = -dx / d;
          const pushZ = -dz / d;
          pc.vx = pushX * 14;
          pc.vz = pushZ * 14;
          shieldFlash = Math.max(shieldFlash, 0.35);
        }

        // Flash red/blue lightbar
        pc.sirenPhase += dt * 14;
        const redOn = Math.sin(pc.sirenPhase) > 0;
        if (pc.meshObj.lightBarRed) {
          pc.meshObj.lightBarRed.material.color.setHex(redOn ? 0xff1e42 : 0x3b0d16);
          pc.meshObj.lightBarBlue.material.color.setHex(redOn ? 0x0d1b3b : 0x2288ff);
        }
      } else {
        // Patrol calmly when not chasing
        if (pc.meshObj.lightBarRed) {
          pc.meshObj.lightBarRed.material.color.setHex(0x450a0a);
          pc.meshObj.lightBarBlue.material.color.setHex(0x172554);
        }
      }

      resolveBuildingCollision(pc, 2.3);
      pc.meshObj.root.position.set(pc.x, pc.y, pc.z);
      pc.meshObj.root.rotation.y = pc.angle;
    }
  }

  function updateNPCs(dt) {
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      if (n.dead) {
        n.respawnTimer -= dt;
        if (n.respawnTimer <= 0) {
          n.dead = false;
          n.hp = n.maxHp;
          n.x = clampWorld(player.x + (Math.random() > 0.5 ? 1 : -1) * (35 + Math.random() * 45));
          n.z = clampWorld(player.z + (Math.random() > 0.5 ? 1 : -1) * (35 + Math.random() * 45));
          resolveBuildingCollision(n, 0.8);
          n.meshObj.root.visible = true;
        }
        continue;
      }

      const d = distXZ(n, player);
      if (n.role === 'police' && state.wanted > 0) {
        // Police officer runs after player, but keeps anti-catch distance!
        const dx = player.x - n.x;
        const dz = player.z - n.z;
        n.angle = Math.atan2(dx, dz);
        if (d > 5.5 && d < 95) {
          const spd = 10.5;
          n.x += (dx / d) * spd * dt;
          n.z += (dz / d) * spd * dt;
          n.walkPhase += dt * 11;
        } else if (d <= 5.5) {
          // Repelled gently — NEVER catches player!
          n.x -= (dx / (d || 1)) * 10 * dt;
          n.z -= (dz / (d || 1)) * 10 * dt;
          shieldFlash = Math.max(shieldFlash, 0.35);
        }
        // Harmless warning shots
        n.fireCooldown -= dt;
        if (d < 36 && n.fireCooldown <= 0) {
          n.fireCooldown = 1.4;
          const m = new THREE.Mesh(bulletGeo, new THREE.MeshBasicMaterial({ color: 0x60a5fa }));
          m.position.set(n.x, 1.2, n.z);
          scene.add(m);
          bullets.push({
            mesh: m,
            x: n.x,
            z: n.z,
            vx: Math.sin(n.angle) * 65,
            vz: Math.cos(n.angle) * 65,
            damage: 0, // Player NEVER gets out!
            life: 0.7,
            friendly: false
          });
        }
      } else if (n.role === 'raider' && d < 42) {
        const dx = player.x - n.x;
        const dz = player.z - n.z;
        n.angle = Math.atan2(dx, dz);
        if (d > 14) {
          n.x += (dx / d) * 6.5 * dt;
          n.z += (dz / d) * 6.5 * dt;
          n.walkPhase += dt * 9;
        }
        n.fireCooldown -= dt;
        if (d < 32 && n.fireCooldown <= 0) {
          n.fireCooldown = 1.6;
          const m = new THREE.Mesh(bulletGeo, new THREE.MeshBasicMaterial({ color: 0xff6b35 }));
          m.position.set(n.x, 1.2, n.z);
          scene.add(m);
          bullets.push({
            mesh: m,
            x: n.x,
            z: n.z,
            vx: Math.sin(n.angle) * 60,
            vz: Math.cos(n.angle) * 60,
            damage: 0, // Player NEVER gets out!
            life: 0.7,
            friendly: false
          });
        }
      } else {
        // Casual city wander
        if (Math.random() < 0.015) n.angle += (Math.random() - 0.5) * 2.2;
        n.x += Math.sin(n.angle) * 3.4 * dt;
        n.z += Math.cos(n.angle) * 3.4 * dt;
        n.walkPhase += dt * 6;
      }

      resolveBuildingCollision(n, 0.7);
      n.meshObj.root.position.set(n.x, 0, n.z);
      n.meshObj.root.rotation.y = n.angle;
      const sw = Math.sin(n.walkPhase) * 0.5;
      n.meshObj.leftLeg.rotation.x = sw;
      n.meshObj.rightLeg.rotation.x = -sw;
    }
  }

  function updateBulletsAndEffects(dt) {
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.x += b.vx * dt;
      b.z += b.vz * dt;
      b.life -= dt;
      b.mesh.position.set(b.x, 1.25, b.z);

      let remove = b.life <= 0 || Math.abs(b.x) > World3D.WORLD_LIMIT || Math.abs(b.z) > World3D.WORLD_LIMIT;
      if (!remove && b.friendly) {
        for (let j = 0; j < npcs.length; j++) {
          const n = npcs[j];
          if (n.dead) continue;
          if (Math.hypot(b.x - n.x, b.z - n.z) < 1.35) {
            n.hp -= b.damage;
            spawnParticles(b.x, 1.2, b.z, 0xfacc15, 5, 0.6);
            if (n.hp <= 0) {
              handleNpcEliminated(n, false);
            }
            remove = true;
            break;
          }
        }
      } else if (!remove && !b.friendly) {
        if (Math.hypot(b.x - player.x, b.z - player.z) < 1.4) {
          // Sparks bounce off player's invincible shield — ZERO damage!
          shieldFlash = 0.45;
          spawnParticles(b.x, 1.2, b.z, 0xfacc15, 4, 0.45);
          remove = true;
        }
      }

      if (remove) {
        scene.remove(b.mesh);
        bullets.splice(i, 1);
      }
    }

    // Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      p.vy -= 22 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y = Math.max(0.1, p.mesh.position.y + p.vy * dt);
      p.mesh.position.z += p.vz * dt;
      p.mesh.scale.setScalar(Math.max(0.05, p.life * 1.5));
      if (p.life <= 0) {
        scene.remove(p.mesh);
        particles.splice(i, 1);
      }
    }

    // Knockable props
    for (let i = 0; i < world.props.length; i++) {
      const pr = world.props[i];
      if (pr.respawn > 0) {
        pr.respawn -= dt;
        pr.x += pr.vx * dt;
        pr.z += pr.vz * dt;
        pr.y = Math.max(0.6, pr.y + pr.vy * dt);
        pr.vy -= 22 * dt;
        if (pr.y <= 0.6) pr.vy = 0;
        pr.mesh.position.set(pr.x, pr.y, pr.z);
        pr.mesh.rotation.x += 6 * dt;
        if (pr.respawn <= 0) {
          pr.x = pr.homeX;
          pr.z = pr.homeZ;
          pr.y = 0.65;
          pr.vx = 0;
          pr.vz = 0;
          pr.vy = 0;
          pr.mesh.position.set(pr.x, pr.y, pr.z);
          pr.mesh.rotation.set(0, 0, 0);
        }
      }
    }

    // Pickups
    for (let i = pickups.length - 1; i >= 0; i--) {
      const pk = pickups[i];
      pk.life -= dt;
      pk.mesh.rotation.z += dt * 3;
      if (Math.hypot(pk.x - player.x, pk.z - player.z) < 3.4) {
        state.cash += pk.amount;
        AudioFX.playChime(false);
        showToast(`+$${pk.amount}`, `+$${pk.amount}`);
        scene.remove(pk.mesh);
        pickups.splice(i, 1);
        updateHUD();
        continue;
      }
      if (pk.life <= 0) {
        scene.remove(pk.mesh);
        pickups.splice(i, 1);
      }
    }
  }

  function updateMissionCheck(dt) {
    const m = getActiveMission();
    const d = Math.hypot(m.x - player.x, m.z - player.z);
    if (m.type === 'reach' && d < m.radius) {
      advanceMission();
    } else if (m.type === 'evade') {
      if (state.wanted === 0) state.wanted = 2; // Ensure chase starts for the thrill mission
      state.missionProgress += dt;
      if (state.missionProgress >= m.targetSeconds) {
        advanceMission();
      }
    }
    world.beaconRing.scale.setScalar(1 + Math.sin(performance.now() * 0.006) * 0.14);

    missionTimer += dt;
    if (missionTimer > 0.35) {
      missionTimer = 0;
      document.getElementById('missionDist').textContent = `${Math.round(d)}m`;
      const dist = DB.getDistrict(player.x, player.z);
      document.getElementById('districtLabel').textContent = isGu() ? dist.gu : dist.en;
      if (m.type === 'evade') updateMissionUI();
    }
  }

  // --- Camera Follow ---
  let currentCamYaw = 0;
  const camTarget = new THREE.Vector3();
  const camDesired = new THREE.Vector3();

  function updateCamera(dt) {
    const mode = CAM_MODES[camModeIdx];
    const targetYaw = player.inCar ? (player.angle + camYawOffset) : camYawOffset;
    // Smooth angular interpolation when driving
    let diff = targetYaw - currentCamYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    currentCamYaw += diff * Math.min(1, dt * (player.inCar ? 5.5 : 8));

    let distBack = player.inCar ? 13.5 : 10.0;
    let heightUp = player.inCar ? 6.2 : 5.0;
    if (mode === 'close') {
      distBack = player.inCar ? 9.5 : 6.2;
      heightUp = player.inCar ? 4.4 : 3.2;
    } else if (mode === 'top') {
      distBack = 16;
      heightUp = 26;
    }

    camDesired.set(
      player.x - Math.sin(currentCamYaw) * distBack,
      player.y + heightUp,
      player.z - Math.cos(currentCamYaw) * distBack
    );

    if (screenShake > 0) {
      screenShake = Math.max(0, screenShake - dt * 1.4);
      camDesired.x += (Math.random() - 0.5) * screenShake;
      camDesired.y += (Math.random() - 0.5) * screenShake * 0.6;
    }

    camera.position.lerp(camDesired, Math.min(1, dt * 10));
    camTarget.set(player.x, player.y + 1.8, player.z);
    camera.lookAt(camTarget);
  }

  // --- 2D Circular Minimap ---
  const mapCanvas = document.getElementById('minimap');
  const mapCtx = mapCanvas.getContext('2d');
  function drawMinimap() {
    const S = 136;
    mapCtx.clearRect(0, 0, S, S);
    mapCtx.fillStyle = '#0f172a';
    mapCtx.fillRect(0, 0, S, S);

    const scale = S / 440;
    const toMap = (v) => (v + 220) * scale;

    // Vice Beach on right
    mapCtx.fillStyle = '#075985';
    mapCtx.fillRect(toMap(188), 0, S - toMap(188), S);

    // Roads
    mapCtx.strokeStyle = '#475569';
    mapCtx.lineWidth = 3;
    World3D.ROAD_CENTERS.forEach((cVal) => {
      mapCtx.beginPath();
      mapCtx.moveTo(toMap(cVal), 0);
      mapCtx.lineTo(toMap(cVal), S);
      mapCtx.stroke();
      mapCtx.beginPath();
      mapCtx.moveTo(0, toMap(cVal));
      mapCtx.lineTo(toMap(165), toMap(cVal));
      mapCtx.stroke();
    });

    // Cars (cyan dots)
    mapCtx.fillStyle = '#38bdf8';
    cars.forEach((c) => {
      mapCtx.fillRect(toMap(c.x) - 1.5, toMap(c.z) - 1.5, 3, 3);
    });

    // Raiders (orange dots)
    mapCtx.fillStyle = '#f97316';
    npcs.forEach((n) => {
      if (!n.dead && n.role === 'raider') {
        mapCtx.fillRect(toMap(n.x) - 2, toMap(n.z) - 2, 4, 4);
      }
    });

    // Police (flashing red/blue dots when chasing!)
    if (state.wanted > 0) {
      mapCtx.fillStyle = (Math.floor(performance.now() / 220) % 2 === 0) ? '#ef4444' : '#3b82f6';
      policeCars.forEach((pc) => {
        mapCtx.beginPath();
        mapCtx.arc(toMap(pc.x), toMap(pc.z), 3.2, 0, Math.PI * 2);
        mapCtx.fill();
      });
    }

    // Active Mission marker (gold pulse)
    const m = getActiveMission();
    mapCtx.fillStyle = '#facc15';
    mapCtx.beginPath();
    mapCtx.arc(toMap(m.x), toMap(m.z), 4.5, 0, Math.PI * 2);
    mapCtx.fill();

    // Player (bright white+gold)
    mapCtx.fillStyle = '#ffffff';
    mapCtx.beginPath();
    mapCtx.arc(toMap(player.x), toMap(player.z), 4.5, 0, Math.PI * 2);
    mapCtx.fill();
  }

  // --- Resize & Main Loop ---
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  let lastTime = performance.now();
  function animate(now) {
    requestAnimationFrame(animate);
    const dt = Math.min(0.04, (now - lastTime) / 1000 || 0.016);
    lastTime = now;

    if (toastTimer > 0) {
      toastTimer -= dt;
      if (toastTimer <= 0) document.getElementById('toastBanner').classList.add('hidden');
    }

    if (running && !paused) {
      updatePlayer(dt);
      updatePartner(dt);
      updateTrafficAndPoliceCars(dt);
      updateNPCs(dt);
      updateBulletsAndEffects(dt);
      updateMissionCheck(dt);

      AudioFX.updateContinuous(
        dt,
        !!player.inCar,
        player.inCar ? Math.abs(player.inCar.speed) / 50 : 0,
        state.wanted > 0
      );

      saveTimer += dt;
      state.playTimeSec += dt;
      if (saveTimer >= 4) {
        saveTimer = 0;
        DB.store.save({
          ...state,
          playerX: player.x,
          playerZ: player.z,
          playerAngle: player.angle
        });
      }
    } else {
      // Gentle menu camera orbit
      const t = now * 0.00025;
      camera.position.set(Math.cos(t) * 44, 24, Math.sin(t) * 44);
      camera.lookAt(0, 2, 0);
    }

    if (running) updateCamera(dt);
    world.ocean.position.y = 0.08 + Math.sin(now * 0.002) * 0.04;
    drawMinimap();
    renderer.render(scene, camera);
  }

  // --- Boot & Restore From In-APK Offline DB ---
  DB.store.init().then((loaded) => {
    state = { ...DB.DEFAULT_SAVE, ...loaded };
    player.x = clampWorld(state.playerX || 0);
    player.z = clampWorld(state.playerZ || 0);
    player.angle = state.playerAngle || 0;
    resolveBuildingCollision(player, 0.8);
    player.meshObj.root.position.set(player.x, 0, player.z);
    partner.x = clampWorld(player.x + 3.5);
    partner.z = clampWorld(player.z + 2.5);
    partner.meshObj.root.position.set(partner.x, 0, partner.z);
    AudioFX.setMuted(!state.soundOn);
    updateHUD();
    requestAnimationFrame(animate);
  });

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
})();

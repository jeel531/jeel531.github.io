(function () {
  'use strict';

  const WORLD_LIMIT = 215;
  const ROAD_CENTERS = [-140, -70, 0, 70, 140];
  const ROAD_HALF_W = 8.5;

  function makeBuildingTexture(accentHex, baseHex) {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 256;
    const g = c.getContext('2d');
    g.fillStyle = baseHex;
    g.fillRect(0, 0, 128, 256);

    for (let y = 12; y < 240; y += 20) {
      for (let x = 10; x < 118; x += 22) {
        const lit = ((x * 7 + y * 13) % 5) !== 0;
        g.fillStyle = lit ? accentHex : '#0f172a';
        g.fillRect(x, y, 13, 12);
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  function makeGroundTexture() {
    const size = 2048;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d');
    const span = 460; // maps -230..+230 onto 0..2048
    const toPx = (v) => ((v + span / 2) / span) * size;
    const toW = (w) => (w / span) * size;

    // Grass / City base
    g.fillStyle = '#1b3629';
    g.fillRect(0, 0, size, size);

    // Concrete plaza blocks inside city
    for (let bx = -175; bx <= 105; bx += 70) {
      for (let bz = -175; bz <= 105; bz += 70) {
        g.fillStyle = (Math.abs(bx + bz) % 140 === 0) ? '#232c3d' : '#1f2937';
        g.fillRect(toPx(bx), toPx(bz), toW(52), toW(52));
      }
    }

    // Vice Beach Sand on East (x > 152)
    g.fillStyle = '#d9b576';
    g.fillRect(toPx(154), 0, toW(40), size);
    // Vice Ocean on far East (x > 190)
    g.fillStyle = '#075985';
    g.fillRect(toPx(190), 0, size - toPx(190), size);

    // Asphalt Roads
    const roadW = toW(ROAD_HALF_W * 2);
    g.fillStyle = '#1e2430';
    ROAD_CENTERS.forEach((cVal) => {
      g.fillRect(toPx(cVal - ROAD_HALF_W), 0, roadW, size);
      g.fillRect(0, toPx(cVal - ROAD_HALF_W), toPx(165), roadW);
    });

    // Sidewalks edge highlight
    g.strokeStyle = '#64748b';
    g.lineWidth = 4;
    ROAD_CENTERS.forEach((cVal) => {
      g.strokeRect(toPx(cVal - ROAD_HALF_W), 0, roadW, size);
      g.strokeRect(0, toPx(cVal - ROAD_HALF_W), toPx(165), roadW);
    });

    // Yellow dashed center lines
    g.strokeStyle = '#facc15';
    g.lineWidth = 5;
    g.setLineDash([28, 24]);
    ROAD_CENTERS.forEach((cVal) => {
      g.beginPath();
      g.moveTo(toPx(cVal), 0);
      g.lineTo(toPx(cVal), size);
      g.stroke();

      g.beginPath();
      g.moveTo(0, toPx(cVal));
      g.lineTo(toPx(162), toPx(cVal));
      g.stroke();
    });
    g.setLineDash([]);

    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    return tex;
  }

  function createPalmTree(x, z) {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.45, 7.5, 7),
      new THREE.MeshLambertMaterial({ color: 0x7c4a2d })
    );
    trunk.position.y = 3.75;
    g.add(trunk);

    const leafMat = new THREE.MeshLambertMaterial({ color: 0x16a34a });
    for (let i = 0; i < 6; i++) {
      const frond = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.14, 3.8), leafMat);
      frond.position.y = 7.5;
      frond.rotation.y = (i / 6) * Math.PI * 2;
      frond.rotation.x = 0.35;
      frond.translateZ(1.6);
      g.add(frond);
    }
    g.position.set(x, 0, z);
    return g;
  }

  function buildWorld(scene) {
    const colliders = [];
    const props = [];
    const ramps = [];

    // Ground plane
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(460, 460),
      new THREE.MeshLambertMaterial({ map: makeGroundTexture() })
    );
    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);

    // Animated Ocean Plane sheen
    const ocean = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 460),
      new THREE.MeshPhongMaterial({
        color: 0x0284c7,
        shininess: 100,
        transparent: true,
        opacity: 0.72
      })
    );
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.set(220, 0.08, 0);
    scene.add(ocean);

    const texCyan = makeBuildingTexture('#38bdf8', '#162038');
    const texPink = makeBuildingTexture('#f472b6', '#211538');
    const texGold = makeBuildingTexture('#facc15', '#1d2233');
    const textures = [texCyan, texPink, texGold];
    const neonColors = [0x00f0ff, 0xff2e93, 0xfacc15];

    // City blocks between roads: centers at -105, -35, +35, +105
    const blockCenters = [-105, -35, 35, 105];
    let bIdx = 0;
    blockCenters.forEach((bx) => {
      blockCenters.forEach((bz) => {
        // Leave central downtown plaza partially open & keep special landmarks clear
        if (bx === -35 && bz === -35) return; // near JV Garage & open fight plaza
        if (bx === 105 && bz === -105) return; // Safe house block

        const subOffsets = [
          [-11, -11],
          [11, 11]
        ];
        subOffsets.forEach(([ox, oz]) => {
          const x = bx + ox;
          const z = bz + oz;
          const w = 15 + (bIdx % 3) * 3;
          const d = 15 + ((bIdx + 1) % 3) * 3;
          const h = 16 + ((bIdx * 7) % 28);
          const tIdx = bIdx % textures.length;

          const mesh = new THREE.Mesh(
            new THREE.BoxGeometry(w, h, d),
            new THREE.MeshLambertMaterial({ map: textures[tIdx] })
          );
          mesh.position.set(x, h / 2, z);
          scene.add(mesh);

          // Neon roof trim (Vice City skyline glow)
          const roofTrim = new THREE.Mesh(
            new THREE.BoxGeometry(w + 0.5, 0.65, d + 0.5),
            new THREE.MeshBasicMaterial({ color: neonColors[tIdx] })
          );
          roofTrim.position.set(x, h + 0.25, z);
          scene.add(roofTrim);

          colliders.push({ x, z, hw: w / 2, hd: d / 2 });
          bIdx++;
        });
      });
    });

    // Landmark 1: JV Neon Garage (-70, -70 offset -> -95, -95 plaza)
    const garageGroup = new THREE.Group();
    const garageBox = new THREE.Mesh(
      new THREE.BoxGeometry(18, 6.5, 14),
      new THREE.MeshLambertMaterial({ color: 0x1e293b })
    );
    garageBox.position.set(-96, 3.25, -96);
    const garageSign = new THREE.Mesh(
      new THREE.BoxGeometry(14, 1.8, 1),
      new THREE.MeshBasicMaterial({ color: 0x00f0ff })
    );
    garageSign.position.set(-96, 7.6, -89);
    garageGroup.add(garageBox, garageSign);
    scene.add(garageGroup);
    colliders.push({ x: -96, z: -96, hw: 9, hd: 7 });

    // Landmark 2: JV Safe House Villa (135, -135 area -> pad at 135, -135, villa behind at 112, -112)
    const villa = new THREE.Mesh(
      new THREE.BoxGeometry(20, 8, 16),
      new THREE.MeshLambertMaterial({ color: 0xf8fafc })
    );
    villa.position.set(110, 4, -110);
    const villaRoof = new THREE.Mesh(
      new THREE.BoxGeometry(21, 0.9, 17),
      new THREE.MeshBasicMaterial({ color: 0xff2e93 })
    );
    villaRoof.position.set(110, 8.4, -110);
    const pool = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 9),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(110, 0.08, -124);
    scene.add(villa, villaRoof, pool);
    colliders.push({ x: 110, z: -110, hw: 10, hd: 8 });

    // Landmark 3: Police HQ (-96, 96)
    const phq = new THREE.Mesh(
      new THREE.BoxGeometry(20, 12, 16),
      new THREE.MeshLambertMaterial({ color: 0x0f172a })
    );
    phq.position.set(-96, 6, 96);
    const phqBeacon = new THREE.Mesh(
      new THREE.BoxGeometry(16, 0.9, 12),
      new THREE.MeshBasicMaterial({ color: 0x3b82f6 })
    );
    phqBeacon.position.set(-96, 12.4, 96);
    scene.add(phq, phqBeacon);
    colliders.push({ x: -96, z: 96, hw: 10, hd: 8 });

    // Palm Trees along Vice Beach & Central Boulevard
    for (let pz = -175; pz <= 175; pz += 32) {
      scene.add(createPalmTree(158, pz));
      if (Math.abs(pz) > 20) scene.add(createPalmTree(-158, pz));
    }
    [
      [-18, -18], [18, -18], [-18, 18], [18, 18],
      [-55, -18], [55, 18], [-55, 18], [55, -18]
    ].forEach(([px, pz]) => scene.add(createPalmTree(px, pz)));

    // Stunt Ramps for fun car jumps!
    const rampMat = new THREE.MeshLambertMaterial({ color: 0xf59e0b });
    [
      { x: 0, z: -35, ry: 0 },
      { x: 35, z: 0, ry: Math.PI / 2 },
      { x: 140, z: 40, ry: 0 }
    ].forEach((r) => {
      const ramp = new THREE.Mesh(new THREE.BoxGeometry(6.5, 1.4, 10), rampMat);
      ramp.position.set(r.x, 0.35, r.z);
      ramp.rotation.y = r.ry;
      ramp.rotation.x = -0.22;
      scene.add(ramp);
      ramps.push({ x: r.x, z: r.z, r: 5.5 });
    });

    // Crashable Street Props (barriers, crates, cones) for instant CAR CRESH fun!
    const crateMat = new THREE.MeshLambertMaterial({ color: 0xd97706 });
    const barrierMat = new THREE.MeshLambertMaterial({ color: 0xef4444 });
    const propCoords = [
      [12, 12], [-12, -12], [12, -12], [-12, 12],
      [0, 35], [0, -105], [70, 35], [-70, -35],
      [70, -35], [-35, 70], [35, -70], [140, -40],
      [140, 100], [-140, 35], [-140, -35], [105, 70]
    ];
    propCoords.forEach(([px, pz], idx) => {
      const isBarrier = idx % 2 === 0;
      const mesh = new THREE.Mesh(
        isBarrier ? new THREE.BoxGeometry(3.2, 1.1, 0.9) : new THREE.BoxGeometry(1.5, 1.5, 1.5),
        isBarrier ? barrierMat : crateMat
      );
      mesh.position.set(px, isBarrier ? 0.55 : 0.75, pz);
      scene.add(mesh);
      props.push({
        mesh,
        x: px,
        z: pz,
        y: mesh.position.y,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        rz: 0,
        homeX: px,
        homeZ: pz,
        respawn: 0
      });
    });

    // Glowing Mission Beacon Pillar
    const beaconGroup = new THREE.Group();
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(3.6, 3.6, 32, 20, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.28,
        side: THREE.DoubleSide
      })
    );
    beam.position.y = 16;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(4.2, 5.4, 28),
      new THREE.MeshBasicMaterial({
        color: 0xfde047,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.88
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.14;
    beaconGroup.add(beam, ring);
    scene.add(beaconGroup);

    return {
      WORLD_LIMIT,
      ROAD_CENTERS,
      colliders,
      props,
      ramps,
      ocean,
      beaconGroup,
      beaconRing: ring
    };
  }

  window.JVWorld3D = {
    WORLD_LIMIT,
    ROAD_CENTERS,
    buildWorld
  };
})();

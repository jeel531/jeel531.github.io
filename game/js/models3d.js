(function () {
  'use strict';

  const shared = {};

  function getWheelGeo() {
    if (!shared.wheelGeo) {
      shared.wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.32, 14);
      shared.wheelGeo.rotateZ(Math.PI / 2);
      shared.rimGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.34, 10);
      shared.rimGeo.rotateZ(Math.PI / 2);
      shared.tireMat = new THREE.MeshLambertMaterial({ color: 0x11151f });
      shared.rimMat = new THREE.MeshLambertMaterial({ color: 0xdbeafe });
    }
    return shared;
  }

  function createCarMesh(spec) {
    const group = new THREE.Group();
    const w = spec.w || 2.3;
    const h = spec.h || 1.35;
    const l = spec.l || 4.8;
    const isPolice = spec.style === 'police';
    const isSuv = spec.style === 'suv';

    const bodyMat = new THREE.MeshPhongMaterial({
      color: spec.color,
      shininess: 85,
      specular: 0x667788
    });
    const accentMat = new THREE.MeshLambertMaterial({ color: spec.accent || 0xfacc15 });
    const glassMat = new THREE.MeshPhongMaterial({
      color: 0x0d1b2a,
      shininess: 110,
      specular: 0x93c5fd
    });

    // Lower body chassis (oriented facing +Z)
    const lowerH = isSuv ? h * 0.56 : h * 0.48;
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, lowerH, l), bodyMat);
    body.position.y = 0.42 + lowerH * 0.5;
    group.add(body);

    // Racing stripe / police side door panel
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(w + 0.03, lowerH * 0.32, isPolice ? l * 0.45 : l * 0.96),
      accentMat
    );
    stripe.position.set(0, body.position.y, isPolice ? 0.05 : 0);
    group.add(stripe);

    // Cabin / Greenhouse
    const cabH = isSuv ? h * 0.42 : h * 0.44;
    const cabL = isSuv ? l * 0.68 : l * 0.52;
    const cab = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, cabH, cabL), isPolice ? accentMat : bodyMat);
    cab.position.set(0, 0.42 + lowerH + cabH * 0.46, -l * 0.05);
    group.add(cab);

    // Windshield & windows
    const glass = new THREE.Mesh(new THREE.BoxGeometry(w * 0.86, cabH * 0.72, cabL * 0.88), glassMat);
    glass.position.copy(cab.position);
    group.add(glass);

    // Rear spoiler for sports / hyper cars
    if (spec.style === 'coupe' || spec.style === 'super' || spec.style === 'hyper') {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, 0.08, 0.36), accentMat);
      wing.position.set(0, 0.42 + lowerH + 0.24, -l * 0.45);
      group.add(wing);
    }

    // Front headlights (+Z)
    const hlMat = new THREE.MeshBasicMaterial({ color: 0xfff7c2 });
    const hlL = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.12), hlMat);
    hlL.position.set(-w * 0.32, 0.42 + lowerH * 0.52, l * 0.5 + 0.02);
    const hlR = hlL.clone();
    hlR.position.x = w * 0.32;
    group.add(hlL, hlR);

    // Rear taillights (-Z)
    const tlMat = new THREE.MeshBasicMaterial({ color: 0xff2a4b });
    const tlL = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.16, 0.12), tlMat);
    tlL.position.set(-w * 0.3, 0.42 + lowerH * 0.56, -l * 0.5 - 0.02);
    const tlR = tlL.clone();
    tlR.position.x = w * 0.3;
    group.add(tlL, tlR);

    // Neon underglow plane
    const neonMat = new THREE.MeshBasicMaterial({
      color: spec.neon || 0x00f0ff,
      transparent: true,
      opacity: 0.45,
      side: THREE.DoubleSide
    });
    const neon = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.18, l * 1.06), neonMat);
    neon.rotation.x = -Math.PI / 2;
    neon.position.y = 0.05;
    group.add(neon);

    // 4 wheels
    const wh = getWheelGeo();
    const wheels = [];
    const wx = w * 0.48;
    const wz = l * 0.31;
    [
      [-wx, 0.42, wz],
      [wx, 0.42, wz],
      [-wx, 0.42, -wz],
      [wx, 0.42, -wz]
    ].forEach(([x, y, z]) => {
      const wg = new THREE.Group();
      wg.position.set(x, y, z);
      wg.add(new THREE.Mesh(wh.wheelGeo, wh.tireMat));
      wg.add(new THREE.Mesh(wh.rimGeo, wh.rimMat));
      group.add(wg);
      wheels.push(wg);
    });

    // Police lightbar
    let lightBarRed = null;
    let lightBarBlue = null;
    if (isPolice) {
      const barY = cab.position.y + cabH * 0.5 + 0.1;
      const baseBar = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 0.14, 0.34),
        new THREE.MeshLambertMaterial({ color: 0x1e293b })
      );
      baseBar.position.set(0, barY, cab.position.z);
      lightBarRed = new THREE.Mesh(
        new THREE.BoxGeometry(0.48, 0.18, 0.36),
        new THREE.MeshBasicMaterial({ color: 0xff2244 })
      );
      lightBarRed.position.set(-0.28, barY + 0.02, cab.position.z);
      lightBarBlue = new THREE.Mesh(
        new THREE.BoxGeometry(0.48, 0.18, 0.36),
        new THREE.MeshBasicMaterial({ color: 0x2288ff })
      );
      lightBarBlue.position.set(0.28, barY + 0.02, cab.position.z);
      group.add(baseBar, lightBarRed, lightBarBlue);
    }

    return {
      root: group,
      wheels,
      neon,
      lightBarRed,
      lightBarBlue
    };
  }

  function createCharacterMesh(opts) {
    const group = new THREE.Group();
    const shirtColor = opts.shirt || 0xe11d48;
    const pantsColor = opts.pants || 0x1e293b;
    const skinColor = opts.skin || 0xe7b892;
    const hairColor = opts.hair || 0x111827;
    const scale = opts.scale || 1.0;

    const shirtMat = new THREE.MeshLambertMaterial({ color: shirtColor });
    const pantsMat = new THREE.MeshLambertMaterial({ color: pantsColor });
    const skinMat = new THREE.MeshLambertMaterial({ color: skinColor });
    const hairMat = new THREE.MeshLambertMaterial({ color: hairColor });
    const gunMat = new THREE.MeshLambertMaterial({ color: 0x334155 });

    // Legs (pivoted at hip)
    const legGeo = new THREE.BoxGeometry(0.26, 0.72, 0.28);
    legGeo.translate(0, -0.36, 0);
    const leftLeg = new THREE.Mesh(legGeo, pantsMat);
    leftLeg.position.set(-0.16, 0.74, 0);
    const rightLeg = new THREE.Mesh(legGeo, pantsMat);
    rightLeg.position.set(0.16, 0.74, 0);
    group.add(leftLeg, rightLeg);

    // Torso
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.78, 0.36), shirtMat);
    torso.position.set(0, 1.13, 0);
    group.add(torso);

    // Collar / Vest detail
    if (opts.role === 'player' || opts.role === 'partner' || opts.role === 'raider' || opts.role === 'police') {
      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(0.66, 0.22, 0.39),
        new THREE.MeshLambertMaterial({
          color: opts.role === 'player' ? 0xfacc15 : opts.role === 'police' ? 0x60a5fa : opts.role === 'partner' ? 0x38bdf8 : 0xf97316
        })
      );
      trim.position.set(0, 1.28, 0);
      group.add(trim);
    }

    // Head + Shades + Hair/Cap
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), skinMat);
    head.position.set(0, 1.75, 0);
    group.add(head);

    const hair = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.16, 0.45), hairMat);
    hair.position.set(0, 1.94, -0.01);
    group.add(hair);

    if (opts.role === 'player' || opts.role === 'partner' || opts.role === 'police') {
      const shades = new THREE.Mesh(
        new THREE.BoxGeometry(0.38, 0.1, 0.08),
        new THREE.MeshBasicMaterial({ color: opts.role === 'police' ? 0x1d4ed8 : 0x090d16 })
      );
      shades.position.set(0, 1.78, 0.21);
      group.add(shades);
    }

    // Arms (pivoted at shoulder)
    const armGeo = new THREE.BoxGeometry(0.22, 0.66, 0.22);
    armGeo.translate(0, -0.26, 0);
    const leftArm = new THREE.Mesh(armGeo, shirtMat);
    leftArm.position.set(-0.44, 1.44, 0);
    const rightArm = new THREE.Mesh(armGeo, shirtMat);
    rightArm.position.set(0.44, 1.44, 0);

    // Held gun on right arm pointing +Z when arm rotates forward
    let muzzle = null;
    if (opts.hasGun) {
      const gunBody = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 0.56), gunMat);
      gunBody.position.set(0, -0.45, 0.26);
      rightArm.add(gunBody);
      rightArm.rotation.x = -Math.PI * 0.42;

      muzzle = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 6, 6),
        new THREE.MeshBasicMaterial({ color: 0xffe066 })
      );
      muzzle.position.set(0, -0.45, 0.62);
      muzzle.visible = false;
      rightArm.add(muzzle);
    }

    group.add(leftArm, rightArm);

    // Role ground ring (Player gold, P2 cyan, Raider red, Police flashing)
    let ring = null;
    if (opts.ringColor) {
      ring = new THREE.Mesh(
        new THREE.RingGeometry(0.55, 0.78, 18),
        new THREE.MeshBasicMaterial({
          color: opts.ringColor,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.78
        })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.05;
      group.add(ring);
    }

    // Invincible golden shield aura for player
    let shieldAura = null;
    if (opts.role === 'player') {
      shieldAura = new THREE.Mesh(
        new THREE.CylinderGeometry(0.85, 0.85, 2.0, 14, 1, true),
        new THREE.MeshBasicMaterial({
          color: 0xfacc15,
          transparent: true,
          opacity: 0.0,
          side: THREE.DoubleSide
        })
      );
      shieldAura.position.y = 1.0;
      group.add(shieldAura);
    }

    group.scale.setScalar(scale);

    return {
      root: group,
      leftArm,
      rightArm,
      leftLeg,
      rightLeg,
      muzzle,
      ring,
      shieldAura
    };
  }

  window.JVModels3D = {
    createCarMesh,
    createCharacterMesh
  };
})();

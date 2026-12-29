import {batchStaticArchitecture} from './staticBatch';
import * as THREE from 'three';
import { forgeActor, forgeLyra, forgeSmith } from './forgedActors';
import { ARMORS, WEAPONS } from './catalog';
import { createFlameShaderMaterial } from './shaders';
import type { GameTextureSet } from './textures';
import type { ArmorDef, BossDef, EnemyArchetype, WeaponDef } from './types';

export interface ArticulatedRig {
  root: THREE.Group;
  forgedJoints?: { leftKnee:THREE.Bone; rightKnee:THREE.Bone; leftElbow:THREE.Bone; rightElbow:THREE.Bone };
  body: THREE.Group;
  head: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  weaponMount: THREE.Group;
  shieldMount: THREE.Group;
  capeMesh?: THREE.Mesh;
  armorMeshes: THREE.Mesh[];
  trimMeshes: THREE.Mesh[];
  emissiveMeshes: THREE.Mesh[];
  weaponGroup?: THREE.Group;
  hitFlashMaterials: THREE.MeshStandardMaterial[];
  setWeapon: (weaponId: string) => void;
  setArmor: (armorId: string) => void;
}

function makeContactShadow(textures: GameTextureSet, radius: number): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(radius * 2, radius * 2);
  const mat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
  });
  const m = new THREE.Mesh(geo, mat);
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.025;
  return m;
}

function makeArmorMat(textures: GameTextureSet, colorHex: string, metalness = 0.78, roughness = 0.5): THREE.MeshStandardMaterial {
  // Brighten tint slightly because hammered steel albedo map is already dark gunmetal
  const boosted = new THREE.Color(colorHex).offsetHSL(0, 0, 0.30);
  return new THREE.MeshStandardMaterial({
    color: boosted,
    map: textures.armorMap,
    normalMap: textures.armorNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: textures.armorRough,
    metalness,
    roughness,
    envMapIntensity: 0.95,
    side: THREE.DoubleSide,
  });
}

function makeTrimMat(textures: GameTextureSet, colorHex: string): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: colorHex,
    normalMap: textures.armorNormal,
    normalScale: new THREE.Vector2(0.45, 0.45),
    metalness: 0.88,
    roughness: 0.34,
    envMapIntensity: 0.8,
  });
}

function makeGothicStoneMat(textures: GameTextureSet, tint: string): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    map: textures.gothicWallMap,
    normalMap: textures.gothicWallNormal,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: textures.stoneRough,
    aoMap:textures.stoneRough,
    roughness: 0.9,
    metalness: 0.05,
    color: new THREE.Color(tint).lerp(new THREE.Color('#e7ddcb'), .49),
    envMapIntensity: 0.32,
  });
}

export function buildWeaponMesh(weapon: WeaponDef): THREE.Group {
  const g = new THREE.Group();
  const bladeMat = new THREE.MeshStandardMaterial({
    color: weapon.bladeColor,
    metalness: weapon.kind === 'staff' ? 0.55 : 0.92,
    roughness: weapon.kind === 'staff' ? 0.35 : 0.24,
    emissive: weapon.glowColor ? new THREE.Color(weapon.glowColor) : new THREE.Color(0x000000),
    emissiveIntensity: weapon.glowColor ? 0.45 : 0,
  });
  const hiltMat = new THREE.MeshStandardMaterial({
    color: weapon.hiltColor,
    metalness: 0.25,
    roughness: 0.78,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: '#b08b46',
    metalness: 0.88,
    roughness: 0.32,
  });

  // Faceted pommel with collar ring
  const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.06, 1), goldMat);
  pommel.scale.set(0.95, 1.2, 0.95);
  pommel.position.y = -0.24;
  g.add(pommel);

  const gripLen = weapon.kind === 'spear' || weapon.kind === 'halberd' || weapon.kind === 'staff' ? 1.9 : 0.4;
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.036, gripLen, 10), hiltMat);
  grip.position.y = gripLen * 0.5 - 0.19;
  g.add(grip);

  // Leather grip wraps
  if (weapon.kind==='bow'){
    const bow=new THREE.CatmullRomCurve3([[-.31,-.86],[-.05,-.6],[0,0],[-.05,.6],[-.31,.86]].map(([x,y])=>new THREE.Vector3(0,y,x)));
    g.add(new THREE.Mesh(new THREE.TubeGeometry(bow,22,.035,7,false),new THREE.MeshStandardMaterial({color:'#a0642f',metalness:.5})));
    const string=new THREE.Mesh(new THREE.CylinderGeometry(.006,.006,1.72,5),new THREE.MeshBasicMaterial({color:'#ffce94'}));
    string.position.z=-.31;g.add(string);
  }else if (['longsword','greatsword','dual','guard'].includes(weapon.kind)) {
    for (let i = 0; i < 4; i++) {
      const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.034, 0.007, 6, 10), goldMat);
      wrap.rotation.x = Math.PI / 2;
      wrap.position.y = -0.1 + i * 0.085;
      g.add(wrap);
    }

    const isGreat = weapon.kind === 'greatsword';
    const guardW = isGreat ? 0.68 : 0.44;
    const guardShape = new THREE.Shape();
    guardShape.moveTo(-guardW * 0.5, 0.05);
    guardShape.quadraticCurveTo(0, -0.02, guardW * 0.5, 0.05);
    guardShape.lineTo(guardW * 0.46, -0.025);
    guardShape.quadraticCurveTo(0, -0.06, -guardW * 0.46, -0.025);
    guardShape.closePath();
    const guardGeo = new THREE.ExtrudeGeometry(guardShape, {
      depth: 0.055,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.01,
      bevelSegments: 2,
    });
    guardGeo.center();
    const guard = new THREE.Mesh(guardGeo, goldMat);
    guard.position.y = 0.21;
    g.add(guard);

    // Sculpted fullered blade
    const bw = isGreat ? 0.115 : 0.064;
    const bh = isGreat ? 1.85 : 1.24;
    const bladeShape = new THREE.Shape();
    bladeShape.moveTo(-bw, 0);
    bladeShape.lineTo(bw, 0);
    bladeShape.lineTo(bw * 0.62, bh * 0.8);
    bladeShape.lineTo(0, bh);
    bladeShape.lineTo(-bw * 0.62, bh * 0.8);
    bladeShape.closePath();

    const bladeGeo = new THREE.ExtrudeGeometry(bladeShape, {
      depth: isGreat ? 0.032 : 0.02,
      bevelEnabled: true,
      bevelThickness: 0.014,
      bevelSize: 0.01,
      bevelSegments: 2,
    });
    bladeGeo.center();
    const blade = new THREE.Mesh(bladeGeo, bladeMat);
    blade.position.y = 0.21 + bh * 0.5;
    blade.rotation.y = Math.PI / 2;
    blade.castShadow = true;
    g.add(blade);

    // Central dark fuller rib
    const fuller = new THREE.Mesh(
      new THREE.BoxGeometry(isGreat ? 0.055 : 0.038, bh * 0.62, isGreat ? 0.035 : 0.022),
      hiltMat
    );
    fuller.position.y = 0.21 + bh * 0.34;
    g.add(fuller);
  } else if (weapon.kind === 'axe') {
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.046, 1.45, 10), hiltMat);
    shaft.position.y = 0.58;
    g.add(shaft);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.24, 10), goldMat);
    collar.position.y = 1.08;
    g.add(collar);
    const headShape = new THREE.Shape();
    headShape.moveTo(0, -0.2);
    headShape.quadraticCurveTo(0.48, -0.4, 0.58, 0.0);
    headShape.quadraticCurveTo(0.48, 0.45, 0, 0.26);
    headShape.closePath();
    const axeGeo = new THREE.ExtrudeGeometry(headShape, {
      depth: 0.045,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.018,
      bevelSegments: 2,
    });
    const bladeL = new THREE.Mesh(axeGeo, bladeMat);
    bladeL.position.set(0, 1.08, -0.022);
    bladeL.castShadow = true;
    g.add(bladeL);
    const bladeR = new THREE.Mesh(axeGeo, bladeMat);
    bladeR.position.set(0, 1.08, 0.022);
    bladeR.rotation.y = Math.PI;
    bladeR.castShadow = true;
    g.add(bladeR);
  } else if (weapon.kind === 'spear' || weapon.kind === 'halberd') {
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.18, 10), goldMat);
    collar.position.y = 1.72;
    g.add(collar);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.64, 4), bladeMat);
    tip.position.y = 2.08;
    tip.castShadow = true;
    g.add(tip);
    if (weapon.kind === 'halberd') {
      const crescent = new THREE.Shape();
      crescent.moveTo(0, -0.22);
      crescent.quadraticCurveTo(0.46, -0.32, 0.48, 0.05);
      crescent.quadraticCurveTo(0.4, 0.34, 0, 0.2);
      crescent.closePath();
      const cGeo = new THREE.ExtrudeGeometry(crescent, { depth: 0.032, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01 });
      const axHead = new THREE.Mesh(cGeo, bladeMat);
      axHead.position.set(0.04, 1.72, -0.016);
      g.add(axHead);
    }
  } else {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.03, 8, 22), goldMat);
    ring.position.y = 1.9;
    g.add(ring);
    const gem = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.13, 0),
      new THREE.MeshStandardMaterial({
        color: weapon.glowColor || '#78b8ff',
        emissive: new THREE.Color(weapon.glowColor || '#78b8ff'),
        emissiveIntensity: 1.8,
        roughness: 0.1,
      })
    );
    gem.position.y = 1.9;
    g.add(gem);
  }

  return g;
}

function buildShieldMesh(textures: GameTextureSet, trimColor: string, primaryColor: string): THREE.Group {
  const g = new THREE.Group();
  const s = new THREE.Shape();
  s.moveTo(-0.27, 0.38);
  s.lineTo(0.27, 0.38);
  s.lineTo(0.29, -0.04);
  s.quadraticCurveTo(0.22, -0.32, 0, -0.44);
  s.quadraticCurveTo(-0.22, -0.32, -0.29, -0.04);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.04,
    bevelEnabled: true,
    bevelThickness: 0.015,
    bevelSize: 0.014,
    bevelSegments: 2,
  });
  geo.center();
  const body = new THREE.Mesh(geo, makeArmorMat(textures, primaryColor, 0.78, 0.52));
  body.castShadow = true;
  g.add(body);

  const trimMat = makeTrimMat(textures, trimColor);
  const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.68, 0.068), trimMat);
  crossV.position.y = -0.02;
  g.add(crossV);
  const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.045, 0.068), trimMat);
  crossH.position.y = 0.09;
  g.add(crossH);

  const boss = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 1), trimMat);
  boss.position.set(0, 0.09, 0.045);
  g.add(boss);
  return g;
}

function buildLayeredPauldron(armorMat: THREE.MeshStandardMaterial, trimMat: THREE.MeshStandardMaterial, side: -1 | 1): THREE.Group {
  const pg = new THREE.Group();
  // Solid overlapping fluted dome plates (zero open-edge gaps from rear camera)
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.155, 12, 10), armorMat);
  cap.scale.set(1.12, 0.82, 1.05);
  cap.castShadow = true;
  pg.add(cap);
  for (let i = 0; i < 2; i++) {
    const lame = new THREE.Mesh(new THREE.CylinderGeometry(0.125 - i * 0.015, 0.145 - i * 0.015, 0.068, 12), armorMat);
    lame.position.set(side * (0.04 + i * 0.025), -0.09 - i * 0.06, 0);
    lame.rotation.z = side * (0.2 + i * 0.1);
    lame.castShadow = true;
    pg.add(lame);
  }
  const ridge = new THREE.Mesh(new THREE.TorusGeometry(0.145, 0.018, 6, 14), trimMat);
  ridge.rotation.x = Math.PI / 2;
  ridge.position.y = -0.03;
  pg.add(ridge);
  return pg;
}

function buildHelmDetails(
  style: ArmorDef['helmStyle'],
  armorMat: THREE.MeshStandardMaterial,
  trimMat: THREE.MeshStandardMaterial,
  clothMat: THREE.MeshStandardMaterial
): THREE.Group {
  const group = new THREE.Group();
  if (style === 'horned') {
    [-1, 1].forEach((side) => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.13, 0.1, 0.02),
        new THREE.Vector3(side * 0.26, 0.22, 0.0),
        new THREE.Vector3(side * 0.3, 0.42, -0.1),
      ]);
      group.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 10, 0.026, 7, false), trimMat));
    });
  } else if (style === 'crown') {
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.02, 8, 18), trimMat);
    band.rotation.x = Math.PI / 2;
    band.position.y = 0.12;
    group.add(band);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const h = i % 2 === 0 ? 0.19 : 0.11;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.022, h, 4), trimMat);
      spike.position.set(Math.sin(a) * 0.155, 0.12 + h * 0.5, Math.cos(a) * 0.155);
      group.add(spike);
    }
  } else if (style === 'hood') {
    const cowl = new THREE.Mesh(new THREE.ConeGeometry(0.23, 0.4, 10), clothMat);
    cowl.position.set(0, 0.14, -0.06);
    cowl.rotation.x = -0.35;
    group.add(cowl);
  } else {
    // Gothic sallet crest + swept cloth plume
    const crestCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.15, 0.08),
      new THREE.Vector3(0, 0.22, -0.02),
      new THREE.Vector3(0, 0.12, -0.18),
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(crestCurve, 10, 0.024, 6, false), trimMat));
    const plumeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.22, -0.04),
      new THREE.Vector3(0, 0.18, -0.22),
      new THREE.Vector3(0, 0.02, -0.34),
    ]);
    group.add(new THREE.Mesh(new THREE.TubeGeometry(plumeCurve, 10, 0.032, 6, false), clothMat));
  }
  return group;
}

export function buildPlayerKnight(
  textures: GameTextureSet,
  weaponId: string,
  armorId: string
): ArticulatedRig {
  const armor = ARMORS[armorId] ?? ARMORS.fallen_knight;
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.99; // Realistic 1.85m warrior hip height
  root.add(body);
  root.add(makeContactShadow(textures, 0.8));

  const armorMat = makeArmorMat(textures, armor.primaryColor, 0.78, 0.48);
  const trimMat = makeTrimMat(textures, armor.trimColor);
  const clothMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(armor.capeColor).offsetHSL(0, 0.08, 0.24),
    map: textures.clothMap,
    metalness: 0.02,
    roughness: 0.9,
    side: THREE.DoubleSide,
  });
  const leatherMat = new THREE.MeshStandardMaterial({
    color: '#2a201a',
    roughness: 0.86,
    metalness: 0.08,
  });
  const underMat = new THREE.MeshStandardMaterial({
    color: '#1b1d22',
    normalMap: textures.armorNormal,
    normalScale: new THREE.Vector2(0.5, 0.5),
    metalness: 0.42,
    roughness: 0.72,
  });
  const visorMat = new THREE.MeshStandardMaterial({
    color: '#09090d',
    emissive: new THREE.Color('#ffcf86'),
    emissiveIntensity: 0.25,
    metalness: 0.9,
    roughness: 0.15,
  });

  const armorMeshes: THREE.Mesh[] = [];
  const trimMeshes: THREE.Mesh[] = [];
  const emissiveMeshes: THREE.Mesh[] = [];

  // Anatomical sculpted plate cuirass via LatheGeometry
  const torsoProfile = [
    new THREE.Vector2(0.18, 0.0),
    new THREE.Vector2(0.195, 0.12),
    new THREE.Vector2(0.24, 0.28),
    new THREE.Vector2(0.285, 0.44),
    new THREE.Vector2(0.26, 0.58),
    new THREE.Vector2(0.17, 0.65),
  ];
  const cuirass = new THREE.Mesh(new THREE.LatheGeometry(torsoProfile, 14), armorMat);
  cuirass.scale.set(1.06, 1.0, 0.76);
  cuirass.castShadow = true;
  body.add(cuirass);
  armorMeshes.push(cuirass);

  // Overlapping fauld waist skirt + side tasset plates
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    const tasset = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, 0.045), armorMat);
    tasset.position.set(Math.sin(a) * 0.21, -0.05, Math.cos(a) * 0.16);
    tasset.rotation.set(Math.cos(a) * 0.18, a, -Math.sin(a) * 0.18);
    tasset.castShadow = true;
    body.add(tasset);
    armorMeshes.push(tasset);
  }

  // Leather belt & diagonal baldric strap
  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.228, 0.228, 0.075, 14), leatherMat);
  belt.scale.set(1.06, 1, 0.78);
  belt.position.y = 0.09;
  body.add(belt);
  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.085, 0.04), trimMat);
  buckle.position.set(0, 0.09, 0.18);
  body.add(buckle);
  trimMeshes.push(buckle);

  // Center chest keel trim & brass straps
  const keel = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.42, 0.23), trimMat);
  keel.position.set(0, 0.38, 0.1);
  body.add(keel);
  trimMeshes.push(keel);

  // Layered steel gorget
  const gorget = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.21, 0.11, 14), trimMat);
  gorget.position.y = 0.67;
  body.add(gorget);
  trimMeshes.push(gorget);

  // Contoured fluted Gothic sallet/barbute helmet (not a sphere!)
  const head = new THREE.Group();
  head.position.set(0, 0.84, 0);
  body.add(head);

  const helmProfile = [
    new THREE.Vector2(0.13, -0.11),
    new THREE.Vector2(0.155, -0.02),
    new THREE.Vector2(0.158, 0.07),
    new THREE.Vector2(0.13, 0.16),
    new THREE.Vector2(0.06, 0.21),
    new THREE.Vector2(0.0, 0.22),
  ];
  const helm = new THREE.Mesh(new THREE.LatheGeometry(helmProfile, 14), armorMat);
  helm.scale.set(0.95, 1.0, 1.12);
  helm.castShadow = true;
  head.add(helm);
  armorMeshes.push(helm);

  // Flared neck guard at back of sallet
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.16), armorMat);
  tail.position.set(0, -0.08, -0.11);
  tail.rotation.x = 0.5;
  head.add(tail);

  // Recessed dark visor slit + brow ridge
  const brow = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.032, 0.09), trimMat);
  brow.position.set(0, 0.04, 0.155);
  brow.rotation.x = 0.18;
  head.add(brow);
  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.032, 0.06), visorMat);
  visor.position.set(0, 0.015, 0.145);
  head.add(visor);
  emissiveMeshes.push(visor);

  let helmDetails = buildHelmDetails(armor.helmStyle, armorMat, trimMat, clothMat);
  head.add(helmDetails);

  // Multi-fold sculpted tattered crimson cloak with natural shoulder mantle wrap
  const capeGeo = new THREE.PlaneGeometry(0.76, 1.38, 10, 12);
  capeGeo.translate(0, -0.69, 0);
  const capePos = capeGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < capePos.count; i++) {
    const cx = capePos.getX(i);
    const cy = capePos.getY(i);
    const frac = Math.min(1, Math.max(0, -cy / 1.38));
    // Natural cloth drape pleats + frayed uneven bottom hem
    const pleat = Math.sin(cx * 14.0) * 0.042 * (0.35 + frac * 0.65);
    const swayBack = -frac * frac * 0.24;
    const widen = 0.62 + frac * 0.52;
    const frayY = frac > 0.88 ? -Math.abs(Math.sin(cx * 27.0)) * 0.08 * (frac - 0.88) * 8 : 0;
    capePos.setXYZ(i, cx * widen, cy + frayY, swayBack + pleat);
  }
  capeGeo.computeVertexNormals();
  const capeMesh = new THREE.Mesh(capeGeo, clothMat);
  capeMesh.position.set(0, 0.64, -0.17);
  capeMesh.rotation.x = 0.06;
  capeMesh.castShadow = true;
  body.add(capeMesh);

  // Mantle collar connecting cape across shoulders
  const mantle = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 0.15, 12, 1, true), clothMat);
  mantle.scale.set(1.08, 1, 0.78);
  mantle.position.set(0, 0.62, -0.02);
  body.add(mantle);

  // Arms with layered fluted pauldrons, elbow couters, and cuffed gauntlets
  const buildArm = (side: -1 | 1): THREE.Group => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.34, 0.54, 0);
    arm.add(buildLayeredPauldron(armorMat, trimMat, side));

    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.068, 0.32, 10), underMat);
    upper.position.y = -0.18;
    arm.add(upper);

    const couter = new THREE.Mesh(new THREE.OctahedronGeometry(0.072, 1), armorMat);
    couter.position.set(side * 0.015, -0.33, -0.02);
    arm.add(couter);

    const gauntlet = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.056, 0.34, 10), armorMat);
    gauntlet.position.set(0, -0.47, 0.05);
    gauntlet.rotation.x = -0.24;
    gauntlet.castShadow = true;
    arm.add(gauntlet);
    armorMeshes.push(gauntlet);

    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.065, 0.012, 6, 12), trimMat);
    cuff.rotation.x = Math.PI / 2 - 0.24;
    cuff.position.set(0, -0.58, 0.08);
    arm.add(cuff);
    return arm;
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);
  body.add(leftArm, rightArm);

  const weaponMount = new THREE.Group();
  weaponMount.position.set(0, -0.6, 0.12);
  weaponMount.rotation.x = Math.PI * 0.42;
  rightArm.add(weaponMount);

  const shieldMount = new THREE.Group();
  shieldMount.position.set(-0.08, -0.42, 0.08);
  shieldMount.rotation.y = -Math.PI * 0.45;
  leftArm.add(shieldMount);
  shieldMount.add(buildShieldMesh(textures, armor.trimColor, armor.primaryColor));

  // Tapered armored legs with knee poleyns & pointed sabatons
  const buildLeg = (side: -1 | 1): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.145, 0, 0);
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.112, 0.088, 0.45, 10), underMat);
    thigh.position.y = -0.22;
    leg.add(thigh);

    const cuisse = new THREE.Mesh(new THREE.CylinderGeometry(0.116, 0.092, 0.34, 10, 1, false, -Math.PI * 0.45, Math.PI * 0.9), armorMat);
    cuisse.position.set(0, -0.24, 0.01);
    cuisse.castShadow = true;
    leg.add(cuisse);
    armorMeshes.push(cuisse);

    const poleyn = new THREE.Mesh(new THREE.OctahedronGeometry(0.082, 1), trimMat);
    poleyn.scale.set(0.9, 1.15, 0.9);
    poleyn.position.set(0, -0.45, 0.045);
    leg.add(poleyn);

    const greave = new THREE.Mesh(new THREE.CylinderGeometry(0.092, 0.072, 0.46, 10), armorMat);
    greave.position.y = -0.68;
    greave.castShadow = true;
    leg.add(greave);
    armorMeshes.push(greave);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.095, 0.27), armorMat);
    boot.position.set(0, -0.92, 0.055);
    boot.castShadow = true;
    leg.add(boot);
    armorMeshes.push(boot);
    return leg;
  };
  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);
  body.add(leftLeg, rightLeg);

  let weaponGroup: THREE.Group | undefined;

  const setWeapon = (wId: string) => {
    if (weaponGroup) weaponMount.remove(weaponGroup);
    const def = WEAPONS[wId] ?? WEAPONS.ashen_longsword;
    weaponGroup = buildWeaponMesh(def);
    weaponMount.add(weaponGroup);
  };

  const setArmor = (aId: string) => {
    const def = ARMORS[aId] ?? ARMORS.fallen_knight;
    armorMat.color.set(def.primaryColor).offsetHSL(0,0,.30);
    trimMat.color.set(def.trimColor);
    clothMat.color.set(def.capeColor);
    head.remove(helmDetails);
    helmDetails = buildHelmDetails(def.helmStyle, armorMat, trimMat, clothMat);
    head.add(helmDetails);
    shieldMount.clear();
    shieldMount.add(buildShieldMesh(textures, def.trimColor, def.primaryColor));
  };

  setWeapon(weaponId);

  const rig:ArticulatedRig = {
    root,
    body,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    weaponMount,
    shieldMount,
    capeMesh,
    armorMeshes,
    trimMeshes,
    emissiveMeshes,
    weaponGroup,
    hitFlashMaterials: [armorMat, trimMat],
    setWeapon,
    setArmor,
  };
  forgeActor(rig,'player',armorMat,trimMat,clothMat);
  return rig;
}

export function buildEnemyModel(
  textures: GameTextureSet,
  archetype: EnemyArchetype,
  tintHex: string
): ArticulatedRig {
  const root = new THREE.Group();
  const scale = archetype === 'vanguard' ? 1.32 : archetype === 'knight' ? 1.08 : 1.0;
  const body = new THREE.Group();
  body.position.y = 0.96 * scale;
  root.add(body);
  root.add(makeContactShadow(textures, archetype === 'vanguard' ? 1.02 : 0.72));

  const primaryMat = makeArmorMat(
    textures,
    archetype === 'sorcerer' ? '#363242' : archetype === 'archer' ? '#4a4339' : tintHex,
    archetype === 'sorcerer' || archetype === 'archer' ? 0.28 : 0.76,
    archetype === 'sorcerer' ? 0.84 : 0.58
  );
  const trimMat = makeTrimMat(textures, archetype === 'vanguard' ? '#9e7d45' : '#6c6862');
  const clothMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(
      archetype === 'sorcerer' ? '#454e75' : archetype === 'vanguard' ? '#8c3131' : '#524b46'
    ),
    map: textures.clothMap,
    roughness: 0.9,
    side: THREE.DoubleSide,
  });
  const boneMat = new THREE.MeshStandardMaterial({
    color: '#b7ac90',
    roughness: 0.76,
    metalness: 0.04,
  });
  const eyeColor =
    archetype === 'sorcerer' ? '#70b8ff' : archetype === 'vanguard' ? '#ff6429' : archetype === 'archer' ? '#9be06c' : '#ffaa44';
  const emissiveMat = new THREE.MeshStandardMaterial({
    color: eyeColor,
    emissive: new THREE.Color(eyeColor),
    emissiveIntensity: 1.75,
    roughness: 0.2,
  });

  // Sculpted armor torso
  const profile = [
    new THREE.Vector2(0.16 * scale, 0),
    new THREE.Vector2(0.22 * scale, 0.26 * scale),
    new THREE.Vector2(0.28 * scale, 0.5 * scale),
    new THREE.Vector2(0.19 * scale, 0.65 * scale),
  ];
  const torso = new THREE.Mesh(new THREE.LatheGeometry(profile, 10), primaryMat);
  torso.scale.set(1.06, 1, 0.78);
  torso.castShadow = true;
  body.add(torso);

  // Torn cloth tabard front & back
  const tabard = new THREE.Mesh(new THREE.PlaneGeometry(0.28 * scale, 0.64 * scale), clothMat);
  tabard.position.set(0, 0.1 * scale, 0.21 * scale);
  body.add(tabard);
  const cloak = new THREE.Mesh(new THREE.PlaneGeometry(0.48 * scale, 0.92 * scale), clothMat);
  cloak.position.set(0, 0.26 * scale, -0.2 * scale);
  cloak.rotation.x = 0.12;
  body.add(cloak);

  const head = new THREE.Group();
  head.position.set(0, 0.82 * scale, 0);
  body.add(head);

  const helmProfile = [
    new THREE.Vector2(0.12 * scale, -0.1 * scale),
    new THREE.Vector2(0.15 * scale, 0.02 * scale),
    new THREE.Vector2(0.14 * scale, 0.13 * scale),
    new THREE.Vector2(0.05 * scale, 0.2 * scale),
  ];
  const skull = new THREE.Mesh(
    new THREE.LatheGeometry(helmProfile, 10),
    archetype === 'archer' ? boneMat : primaryMat
  );
  skull.castShadow = true;
  head.add(skull);

  if (archetype === 'sorcerer') {
    const hood = new THREE.Mesh(new THREE.ConeGeometry(0.23 * scale, 0.48 * scale, 8), clothMat);
    hood.position.set(0, 0.18 * scale, -0.05 * scale);
    hood.rotation.x = -0.28;
    head.add(hood);
  } else if (archetype === 'vanguard') {
    [-1, 1].forEach((side) => {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.14 * scale, 0.1 * scale, 0),
        new THREE.Vector3(side * 0.3 * scale, 0.24 * scale, -0.05 * scale),
        new THREE.Vector3(side * 0.36 * scale, 0.44 * scale, -0.12 * scale),
      ]);
      head.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 8, 0.036 * scale, 6, false), boneMat));
    });
  } else if (archetype === 'knight') {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.19 * scale, 0.23 * scale, 0.05 * scale, 10), trimMat);
    brim.position.y = 0.09 * scale;
    head.add(brim);
  }

  [-0.055, 0.055].forEach((ex) => {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.022 * scale, 6, 6), emissiveMat);
    eye.position.set(ex * scale, 0.02 * scale, 0.135 * scale);
    head.add(eye);
  });

  const makeArm = (side: -1 | 1): THREE.Group => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.33 * scale, 0.52 * scale, 0);
    const p = buildLayeredPauldron(primaryMat, trimMat, side);
    p.scale.setScalar(scale * 0.92);
    arm.add(p);
    const limb = new THREE.Mesh(new THREE.CylinderGeometry(0.068 * scale, 0.056 * scale, 0.62 * scale, 8), primaryMat);
    limb.position.y = -0.3 * scale;
    limb.castShadow = true;
    arm.add(limb);
    return arm;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  body.add(leftArm, rightArm);

  const weaponMount = new THREE.Group();
  weaponMount.position.set(0, -0.56 * scale, 0.12 * scale);
  weaponMount.rotation.x = Math.PI * 0.42;
  rightArm.add(weaponMount);

  const shieldMount = new THREE.Group();
  shieldMount.position.set(-0.08, -0.4, 0.08);
  shieldMount.rotation.y = -Math.PI * 0.45;
  leftArm.add(shieldMount);

  if (archetype === 'knight') {
    weaponMount.add(buildWeaponMesh(WEAPONS.ashen_longsword));
    shieldMount.add(buildShieldMesh(textures, '#8c7143', '#3b3c42'));
  } else if (archetype === 'vanguard') {
    const axe = buildWeaponMesh(WEAPONS.iron_cleaver);
    axe.scale.setScalar(1.2);
    weaponMount.add(axe);
  } else if (archetype === 'sorcerer') {
    weaponMount.add(buildWeaponMesh(WEAPONS.astral_staff));
  } else {
    const bowCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.48, 0),
      new THREE.Vector3(0, 0, 0.24),
      new THREE.Vector3(0, 0.48, 0),
    ]);
    const bow = new THREE.Mesh(new THREE.TubeGeometry(bowCurve, 10, 0.024, 6, false), boneMat);
    leftArm.add(bow);
    bow.position.set(0, -0.44, 0.22);
  }

  const makeLeg = (side: -1 | 1): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.15 * scale, 0, 0);
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.115 * scale, 0.092 * scale, 0.46 * scale, 8), primaryMat);
    thigh.position.y = -0.23 * scale;
    thigh.castShadow = true;
    leg.add(thigh);
    const greave = new THREE.Mesh(new THREE.CylinderGeometry(0.092 * scale, 0.075 * scale, 0.48 * scale, 8), primaryMat);
    greave.position.y = -0.66 * scale;
    greave.castShadow = true;
    leg.add(greave);
    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.145 * scale, 0.11 * scale, 0.26 * scale), primaryMat);
    boot.position.set(0, -0.9 * scale, 0.05 * scale);
    leg.add(boot);
    return leg;
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  body.add(leftLeg, rightLeg);

  const rig:ArticulatedRig = {
    root,
    body,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    weaponMount,
    shieldMount,
    armorMeshes: [torso, skull],
    trimMeshes: [],
    emissiveMeshes: [],
    hitFlashMaterials: [primaryMat],
    setWeapon: () => {},
    setArmor: () => {},
  };
  forgeActor(rig,archetype,primaryMat,trimMat,clothMat);
  return rig;
}

export function buildBossModel(textures: GameTextureSet, boss: BossDef): ArticulatedRig {
  const root = new THREE.Group();
  const s = boss.scale;
  const body = new THREE.Group();
  body.position.y = 1.65 * s;
  root.add(body);
  root.add(makeContactShadow(textures, 2.75));

  const mainMat = makeArmorMat(
    textures,
    boss.primaryColor,
    boss.id === 'hollow_forest_king' ? 0.22 : 0.84,
    boss.id === 'hollow_forest_king' ? 0.8 : boss.id === 'frozen_titan' ? 0.28 : 0.48
  );
  const accentMat = makeTrimMat(textures, boss.accentColor);
  const emissiveMat = new THREE.MeshStandardMaterial({
    color: boss.emissiveColor,
    emissive: new THREE.Color(boss.emissiveColor),
    emissiveIntensity: 1.85,
    roughness: 0.18,
  });

  // Sculpted monumental gothic armor chest (LatheGeometry, not flat cylinder)
  const chestProfile = [
    new THREE.Vector2(0.36 * s, -0.05 * s),
    new THREE.Vector2(0.46 * s, 0.35 * s),
    new THREE.Vector2(0.76 * s, 0.85 * s),
    new THREE.Vector2(0.82 * s, 1.18 * s),
    new THREE.Vector2(0.56 * s, 1.42 * s),
  ];
  const chest = new THREE.Mesh(new THREE.LatheGeometry(chestProfile, 14), mainMat);
  chest.scale.set(1.08, 1, 0.78);
  chest.castShadow = true;
  body.add(chest);

  // Armored iron grate ribs over recessed glowing furnace/soul core
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.24 * s, 10, 8), emissiveMat);
  core.position.set(0, 0.82 * s, 0.46 * s);
  body.add(core);
  for (let i = -2; i <= 2; i++) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(0.055 * s, 0.46 * s, 0.12 * s), accentMat);
    rib.position.set(i * 0.12 * s, 0.82 * s, 0.61 * s);
    body.add(rib);
  }

  // Towering waist tassets
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const tasset = new THREE.Mesh(new THREE.BoxGeometry(0.32 * s, 0.56 * s, 0.08 * s), mainMat);
    tasset.position.set(Math.sin(a) * 0.46 * s, -0.08 * s, Math.cos(a) * 0.34 * s);
    tasset.rotation.set(Math.cos(a) * 0.22, a, -Math.sin(a) * 0.22);
    tasset.castShadow = true;
    body.add(tasset);
  }

  // Head & cathedral crown helm
  const head = new THREE.Group();
  head.position.set(0, 1.62 * s, 0);
  body.add(head);

  const helmProfile = [
    new THREE.Vector2(0.22 * s, -0.18 * s),
    new THREE.Vector2(0.26 * s, 0.05 * s),
    new THREE.Vector2(0.24 * s, 0.28 * s),
    new THREE.Vector2(0.1 * s, 0.4 * s),
  ];
  const helm = new THREE.Mesh(new THREE.LatheGeometry(helmProfile, 12), accentMat);
  helm.castShadow = true;
  head.add(helm);

  const eyeBar = new THREE.Mesh(new THREE.BoxGeometry(0.32 * s, 0.05 * s, 0.12 * s), emissiveMat);
  eyeBar.position.set(0, 0.05 * s, 0.23 * s);
  head.add(eyeBar);

  if (boss.id === 'hollow_forest_king') {
    [-1, 1].forEach((side) => {
      const c1 = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.2 * s, 0.22 * s, 0),
        new THREE.Vector3(side * 0.72 * s, 0.9 * s, -0.1 * s),
        new THREE.Vector3(side * 0.96 * s, 1.48 * s, 0.16 * s),
      ]);
      head.add(new THREE.Mesh(new THREE.TubeGeometry(c1, 12, 0.065 * s, 7, false), accentMat));
    });
  } else if (boss.id === 'frozen_titan') {
    for (let i = -2; i <= 2; i++) {
      const spire = new THREE.Mesh(new THREE.ConeGeometry(0.16 * s, (0.72 + (2 - Math.abs(i)) * 0.25) * s, 5), accentMat);
      spire.position.set(i * 0.28 * s, 1.42 * s, -0.4 * s);
      spire.rotation.x = -0.35;
      body.add(spire);
    }
  } else if (boss.id === 'last_sovereign') {
    // Tall gothic iron crown spikes
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.05 * s, (i % 2 === 0 ? 0.56 : 0.34) * s, 4), accentMat);
      spike.position.set(Math.sin(a) * 0.22 * s, 0.42 * s, Math.cos(a) * 0.22 * s);
      head.add(spike);
    }
    // Ornate forged sun-ring mounted behind shoulders
    const halo = new THREE.Mesh(new THREE.TorusGeometry(1.15 * s, 0.05 * s, 10, 32), accentMat);
    halo.position.set(0, 1.42 * s, -0.48 * s);
    body.add(halo);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const ray = new THREE.Mesh(new THREE.ConeGeometry(0.055 * s, 0.44 * s, 4), emissiveMat);
      ray.position.set(Math.cos(a) * 1.38 * s, 1.42 * s + Math.sin(a) * 1.38 * s, -0.48 * s);
      ray.rotation.z = a - Math.PI / 2;
      body.add(ray);
    }
  } else if (boss.id === 'abyssal_leviathan') {
    for (let i = 0; i < 6; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.08 * s, 0.68 * s, 0.46 * s), emissiveMat);
      fin.position.set(0, (1.42 - i * 0.24) * s, -0.62 * s);
      fin.rotation.x = -0.45;
      body.add(fin);
    }
  } else {
    [-0.44, 0.44].forEach((ox) => {
      const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * s, 0.2 * s, 0.9 * s, 8), mainMat);
      stack.position.set(ox * s, 1.5 * s, -0.44 * s);
      body.add(stack);
      const glowTop = new THREE.Mesh(new THREE.SphereGeometry(0.12 * s, 8, 6), emissiveMat);
      glowTop.position.set(ox * s, 1.94 * s, -0.44 * s);
      body.add(glowTop);
    });
  }

  // Sculpted tattered royal mantle
  const capeGeo = new THREE.PlaneGeometry(1.55 * s, 2.35 * s, 8, 10);
  capeGeo.translate(0, -1.175 * s, 0);
  const cp = capeGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < cp.count; i++) {
    const cx = cp.getX(i);
    const cy = cp.getY(i);
    const f = Math.min(1, Math.max(0, -cy / (2.35 * s)));
    cp.setZ(i, Math.sin(cx * 5.0 / s) * 0.08 * s * f - f * f * 0.35 * s);
    cp.setX(i, cx * (0.76 + f * 0.36));
  }
  capeGeo.computeVertexNormals();
  const capeMesh = new THREE.Mesh(
    capeGeo,
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(boss.id === 'last_sovereign' ? '#9e2838' : boss.primaryColor).offsetHSL(0, 0, 0.14),
      map: textures.clothMap,
      roughness: 0.9,
      side: THREE.DoubleSide,
    })
  );
  capeMesh.position.set(0, 1.24 * s, -0.48 * s);
  capeMesh.rotation.x = 0.16;
  body.add(capeMesh);

  const makeArm = (side: -1 | 1): THREE.Group => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.92 * s, 1.08 * s, 0);
    const p = buildLayeredPauldron(mainMat, accentMat, side);
    p.scale.setScalar(2.25 * s);
    arm.add(p);
    const upper = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * s, 0.18 * s, 0.82 * s, 10), mainMat);
    upper.position.y = -0.44 * s;
    upper.castShadow = true;
    arm.add(upper);
    const fore = new THREE.Mesh(new THREE.CylinderGeometry(0.19 * s, 0.15 * s, 0.8 * s, 10), accentMat);
    fore.position.set(0, -1.0 * s, 0.14 * s);
    fore.rotation.x = -0.22;
    fore.castShadow = true;
    arm.add(fore);
    return arm;
  };
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);
  body.add(leftArm, rightArm);

  const weaponMount = new THREE.Group();
  weaponMount.position.set(0, -1.3 * s, 0.26 * s);
  weaponMount.rotation.x = Math.PI * 0.44;
  rightArm.add(weaponMount);
  const weaponDefId =
    boss.id === 'iron_colossus'
      ? 'iron_cleaver'
      : boss.id === 'hollow_forest_king'
        ? 'sylvan_spear'
        : boss.id === 'frozen_titan' || boss.id === 'abyssal_leviathan'
          ? 'glacial_halberd'
          : 'sovereign_blade';
  const bossWeapon = buildWeaponMesh(WEAPONS[weaponDefId]);
  bossWeapon.scale.setScalar(1.32 * s);
  weaponMount.add(bossWeapon);

  const shieldMount = new THREE.Group();
  leftArm.add(shieldMount);

  const makeLeg = (side: -1 | 1): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(side * 0.36 * s, 0, 0);
    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.26 * s, 0.2 * s, 0.88 * s, 10), mainMat);
    thigh.position.y = -0.44 * s;
    thigh.castShadow = true;
    leg.add(thigh);
    const knee = new THREE.Mesh(new THREE.OctahedronGeometry(0.18 * s, 1), accentMat);
    knee.position.set(0, -0.82 * s, 0.1 * s);
    leg.add(knee);
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.22 * s, 0.18 * s, 0.86 * s, 10), accentMat);
    shin.position.y = -1.2 * s;
    shin.castShadow = true;
    leg.add(shin);
    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.36 * s, 0.2 * s, 0.6 * s), accentMat);
    foot.position.set(0, -1.58 * s, 0.12 * s);
    leg.add(foot);
    return leg;
  };
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);
  body.add(leftLeg, rightLeg);

  const rig:ArticulatedRig = {
    root,
    body,
    head,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    weaponMount,
    shieldMount,
    capeMesh,
    armorMeshes: [chest],
    trimMeshes: [],
    emissiveMeshes: [core, eyeBar],
    hitFlashMaterials: [mainMat, accentMat],
    setWeapon: () => {},
    setArmor: () => {},
  };
  forgeActor(rig,'boss',mainMat,accentMat,undefined,boss.id);
  return rig;
}

export function buildBonfire(textures: GameTextureSet): {
  group: THREE.Group;
  flameMat: THREE.ShaderMaterial;
  light: THREE.PointLight;
} {
  const group = new THREE.Group();
  const stoneMat = makeGothicStoneMat(textures, '#8c8a86');
  const ironMat = makeArmorMat(textures, '#34363d', 0.88, 0.42);
  const emberMat = new THREE.MeshStandardMaterial({
    color: '#1b0b05',
    emissive: new THREE.Color('#c8360a'),
    emissiveIntensity: 1.45,
    roughness: 0.94,
  });

  // Irregular jagged ring of weathered hearth stones
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.34 + (i % 3) * 0.08, 1), stoneMat);
    stone.position.set(Math.cos(a) * 1.18, 0.16, Math.sin(a) * 1.18);
    stone.scale.set(1.2, 0.65, 1.0);
    stone.rotation.set(i * 0.4, a, i * 0.3);
    stone.castShadow = true;
    stone.receiveShadow = true;
    group.add(stone);
  }

  const ashMound = new THREE.Mesh(
    new THREE.CylinderGeometry(0.68, 1.15, 0.32, 10),
    new THREE.MeshStandardMaterial({ color: '#181513', roughness: 0.98, metalness: 0.0 })
  );
  ashMound.position.y = 0.14;
  group.add(ashMound);

  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    const chunk = new THREE.Mesh(new THREE.DodecahedronGeometry(0.16 + (i % 2) * 0.07, 0), emberMat);
    chunk.position.set(Math.cos(a) * (0.24 + (i % 3) * 0.14), 0.31, Math.sin(a) * (0.24 + (i % 3) * 0.14));
    chunk.rotation.set(i * 1.1, i * 1.7, 0);
    group.add(chunk);
  }

  // Coiled greatsword driven deep into ashes
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.085, 1.85, 0.032), ironMat);
  blade.position.set(0, 1.05, 0);
  blade.rotation.z = 0.14;
  blade.castShadow = true;
  group.add(blade);
  const cross = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.065, 0.075), ironMat);
  cross.position.set(-0.075, 1.56, 0);
  cross.rotation.z = 0.14;
  group.add(cross);
  const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.065, 0), ironMat);
  pommel.position.set(-0.125, 1.98, 0);
  group.add(pommel);

  const flameMat = createFlameShaderMaterial('#ff7218');
  for (let i = 0; i < 3; i++) {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 2.05), flameMat);
    f.position.y = 1.12;
    f.rotation.y = (i * Math.PI) / 3;
    group.add(f);
  }

  const light = new THREE.PointLight('#ff7e29', 6.0, 16, 1.7);
  light.position.set(0, 1.55, 0);
  group.add(light);
  const halo=new THREE.Sprite(new THREE.SpriteMaterial({map:textures.softGlow,color:0xff6719,transparent:true,opacity:.55,blending:THREE.AdditiveBlending,depthWrite:false}));
  halo.scale.set(4.6,3.9,1);halo.position.set(0,1.16,0);group.add(halo);

  batchStaticArchitecture(group);
  return { group, flameMat, light };
}

export function buildGothicArch(
  textures: GameTextureSet,
  tint: string,
  width = 12,
  height = 14
): THREE.Group {
  const group = new THREE.Group();
  const stoneMat = makeGothicStoneMat(textures, tint);
  const trimMat = makeArmorMat(textures, '#585c64', 0.25, 0.72);

  // Heavy stepped buttressed piers
  [-width / 2, width / 2].forEach((px) => {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.4, 2.8), stoneMat);
    plinth.position.set(px, 0.7, 0);
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    group.add(plinth);

    const shaft = new THREE.Mesh(new THREE.BoxGeometry(1.75, height - 1.4, 1.9), stoneMat);
    shaft.position.set(px, 1.4 + (height - 1.4) / 2, 0);
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    group.add(shaft);

    // Side buttress spur
    const spur = new THREE.Mesh(new THREE.BoxGeometry(0.95, height * 0.72, 2.4), stoneMat);
    spur.position.set(px + (px < 0 ? -1.15 : 1.15), height * 0.36, 0);
    spur.castShadow = true;
    group.add(spur);

    // Engaged colonnettes framing arch opening
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, height - 1.4, 10), trimMat);
    col.position.set(px + (px < 0 ? 0.92 : -0.92), 1.4 + (height - 1.4) / 2, 0.75);
    group.add(col);

    const cap = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.65, 2.3), trimMat);
    cap.position.set(px, height - 0.1, 0);
    group.add(cap);

    const finial = new THREE.Mesh(new THREE.ConeGeometry(0.55, 2.8, 4), trimMat);
    finial.position.set(px, height + 1.65, 0);
    finial.rotation.y = Math.PI / 4;
    group.add(finial);
  });

  // True curved pointed gothic arch extruded from 2D profile
  const hw = width * 0.5;
  const archH = height * 0.38;
  const outer = new THREE.Shape();
  outer.moveTo(-hw - 0.9, 0);
  outer.quadraticCurveTo(-hw - 0.6, archH * 0.75, 0, archH + 1.4);
  outer.quadraticCurveTo(hw + 0.6, archH * 0.75, hw + 0.9, 0);
  outer.lineTo(hw - 0.7, 0);
  outer.quadraticCurveTo(hw - 0.55, archH * 0.62, 0, archH - 0.25);
  outer.quadraticCurveTo(-hw + 0.55, archH * 0.62, -hw + 0.7, 0);
  outer.closePath();
  const archGeo = new THREE.ExtrudeGeometry(outer, {
    depth: 1.85,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.1,
    bevelSegments: 2,
  });
  archGeo.translate(0, height - 0.5, -0.925);
  const archMesh = new THREE.Mesh(archGeo, stoneMat);
  archMesh.castShadow = true;
  archMesh.receiveShadow = true;
  group.add(archMesh);

  const keystone = new THREE.Mesh(new THREE.ConeGeometry(0.72, 2.6, 4), trimMat);
  keystone.position.set(0, height + archH + 2.1, 0);
  keystone.rotation.y = Math.PI / 4;
  group.add(keystone);

  return batchStaticArchitecture(group);
}

export function buildGothicCathedralFacade(textures: GameTextureSet, tint: string): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = makeGothicStoneMat(textures, tint);
  const trimMat = makeArmorMat(textures, '#494d55', 0.2, 0.78);
  const darkVoid = new THREE.MeshBasicMaterial({ color: '#090a0e' });

  // Central monumental nave backdrop
  const nave = new THREE.Mesh(new THREE.BoxGeometry(28, 28, 4.5), stoneMat);
  nave.position.set(0, 14, 0);
  nave.receiveShadow = true;
  g.add(nave);

  // Triangular gable roofline
  const gableShape = new THREE.Shape();
  gableShape.moveTo(-14.5, 0);
  gableShape.lineTo(0, 14);
  gableShape.lineTo(14.5, 0);
  gableShape.closePath();
  const gableGeo = new THREE.ExtrudeGeometry(gableShape, { depth: 4.5, bevelEnabled: false });
  gableGeo.translate(0, 28, -2.25);
  g.add(new THREE.Mesh(gableGeo, stoneMat));

  // Original twelve-petal eclipse rose: real geometric lead cames, carved
  // stone surround and individual amber/blue glass sectors. No image of a
  // reference cathedral or third-party glass texture was used.
  const lead = new THREE.MeshStandardMaterial({color:'#22252c',metalness:.45,roughness:.74});
  const panes = ['#cf9148','#964b37','#c8b379','#425c8f'].map(color=>new THREE.MeshStandardMaterial({
    color,emissive:new THREE.Color(color),emissiveIntensity:.38,roughness:.39,metalness:.13,side:THREE.DoubleSide
  }));
  const rose=new THREE.Group();rose.position.set(0,18.5,2.49);g.add(rose);
  const disk = new THREE.Mesh(new THREE.CircleGeometry(5.13,48),lead);rose.add(disk);
  for(const [radius,tube] of [[5.2,.29],[4.74,.12],[1.28,.1]]){
    const ring = new THREE.Mesh(new THREE.TorusGeometry(radius,tube,8,48),trimMat);
    ring.position.z=.12;ring.castShadow=true;rose.add(ring);
  }
  const count=12;
  for(let i=0;i<count;i++){
    const a=i/count*Math.PI*2,b=(i+1)/count*Math.PI*2, mid=(a+b)*.5;
    const v=(r:number,theta:number)=>new THREE.Vector2(Math.cos(theta)*r,Math.sin(theta)*r);
    const shape=new THREE.Shape(),begin=v(1.38,mid);
    shape.moveTo(begin.x,begin.y);
    const left=v(3.08,a+.035),tip=v(4.62,mid),right=v(3.08,b-.035);
    shape.quadraticCurveTo(left.x,left.y,tip.x,tip.y);
    shape.quadraticCurveTo(right.x,right.y,begin.x,begin.y);
    const pane=new THREE.Mesh(new THREE.ShapeGeometry(shape,9),panes[i%4]);pane.position.z=.035;rose.add(pane);
    const outline=new THREE.CatmullRomCurve3(shape.getPoints(18).map(v=>new THREE.Vector3(v.x,v.y,.09)));
    const line=new THREE.Mesh(new THREE.TubeGeometry(outline,24,.055,5),lead);rose.add(line);
    const spoke=new THREE.Mesh(new THREE.BoxGeometry(.14,3.52,.12),lead);
    spoke.position.set(Math.sin(a)*3.01,Math.cos(a)*3.01,.12);spoke.rotation.z=-a;rose.add(spoke);
    const outerJewel=new THREE.Mesh(new THREE.TorusGeometry(.46,.065,6,16),trimMat);
    outerJewel.position.set(tip.x*.82,tip.y*.82,.10);rose.add(outerJewel);
  }
  const heart=new THREE.Mesh(new THREE.CircleGeometry(1.17,32),panes[0]);heart.position.z=.04;rose.add(heart);
  const eclipse=new THREE.Mesh(new THREE.CircleGeometry(.70,32),lead);eclipse.position.set(.25,.13,.07);rose.add(eclipse);
  // Stacked archivolts lead into two tall pointed lancets in the lower nave.
  for(const side of [-1,1]){
    const window=new THREE.Group();window.position.set(side*7.1,6.5,2.42);g.add(window);
    const opening=new THREE.Shape();
    opening.moveTo(-1.25,0);opening.lineTo(-1.25,5.0);opening.quadraticCurveTo(-1.08,6.9,0,7.72);
    opening.quadraticCurveTo(1.08,6.9,1.25,5.0);opening.lineTo(1.25,0);opening.closePath();
    const back=new THREE.Mesh(new THREE.ShapeGeometry(opening,12),lead);window.add(back);
    for(const sign of [-1,1]){
      const shape=new THREE.Shape();shape.moveTo(sign*.10,.17);shape.lineTo(sign*1.06,.17);shape.lineTo(sign*1.06,4.94);shape.quadraticCurveTo(sign*.92,6.1,sign*.10,7.1);shape.closePath();
      const glass=new THREE.Mesh(new THREE.ShapeGeometry(shape,8),panes[sign===1?2:3]);glass.position.z=.045;window.add(glass);
    }
    const border=new THREE.CatmullRomCurve3(opening.getPoints(20).map(v=>new THREE.Vector3(v.x,v.y,.10)));
    window.add(new THREE.Mesh(new THREE.TubeGeometry(border,42,.15,6),trimMat));
    const mullion=new THREE.Mesh(new THREE.BoxGeometry(.14,6.9,.15),trimMat);mullion.position.set(0,3.6,.14);window.add(mullion);
    for(let i=0;i<3;i++){const bar=new THREE.Mesh(new THREE.BoxGeometry(2.38,.15,.14),lead);bar.position.set(0,1.5+i*1.5,.09);window.add(bar);}
  }
  // Twin towering bell towers flanking the nave
  [-17.5, 17.5].forEach((tx, idx) => {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(8.2, 40, 8.2), stoneMat);
    tower.position.set(tx, 20, 1.0);
    g.add(tower);

    // Tall lancet window slots
    for (let w = 0; w < 2; w++) {
      const slot = new THREE.Mesh(new THREE.BoxGeometry(1.5, 7.5, 0.4), darkVoid);
      slot.position.set(tx + (w === 0 ? -1.6 : 1.6), 24, 5.15);
      g.add(slot);
    }

    // Battlement cornice
    const cornice = new THREE.Mesh(new THREE.BoxGeometry(9.4, 1.4, 9.4), trimMat);
    cornice.position.set(tx, 40.4, 1.0);
    g.add(cornice);

    // Towering gothic spire (left intact, right slightly ruined for natural storytelling)
    const spireH = idx === 0 ? 18 : 13.5;
    const spire = new THREE.Mesh(new THREE.ConeGeometry(3.8, spireH, 4), trimMat);
    spire.position.set(tx, 41.1 + spireH * 0.5, 1.0);
    spire.rotation.y = Math.PI / 4;
    g.add(spire);
  });

  // Lower arched buttress arcade
  [-10, 0, 10].forEach((bx) => {
    const bh=bx===0?12:26;
    const buttress = new THREE.Mesh(new THREE.BoxGeometry(2.0, bh, 3.2), trimMat);
    buttress.position.set(bx, bh/2, 2.4);
    g.add(buttress);
  });

  return batchStaticArchitecture(g);
}

export function buildCathedralSideWall(textures: GameTextureSet, tint: string, length = 36, height = 10.5): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = makeGothicStoneMat(textures, tint);
  const trimMat = makeArmorMat(textures, '#494e58', 0.18, 0.78);

  const wall = new THREE.Mesh(new THREE.BoxGeometry(1.8, height, length), stoneMat);
  wall.position.y = height * 0.5;
  wall.castShadow = true;
  wall.receiveShadow = true;
  g.add(wall);

  // Stepped masonry plinth along ground edge
  const plinth = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.3, length), trimMat);
  plinth.position.y = 0.65;
  plinth.receiveShadow = true;
  g.add(plinth);

  // Buttress piers & battlements every 7.2m
  const bayCount = Math.floor(length / 7.2);
  for (let i = 0; i <= bayCount; i++) {
    const z = -length * 0.5 + i * 7.2;
    const pier = new THREE.Mesh(new THREE.BoxGeometry(2.8, height + 1.2 + (i % 2) * 1.4, 1.6), stoneMat);
    pier.position.set(0, (height + 1.2 + (i % 2) * 1.4) * 0.5, z);
    pier.castShadow = true;
    g.add(pier);

    if (i < bayCount) {
      // Crenellation merlons along ruined wall top
      for (let m = 0; m < 2; m++) {
        const merlon = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.4, 1.8), stoneMat);
        merlon.position.set(0, height + 0.7, z + 2.4 + m * 2.5);
        g.add(merlon);
      }
    }
  }
  return batchStaticArchitecture(g);
}

export function buildDeadTree(textures: GameTextureSet, height = 7.5): THREE.Group {
  const g = new THREE.Group();
  const barkMat = new THREE.MeshStandardMaterial({
    map: textures.barkMap,
    normalMap: textures.barkNormal,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughness: 0.96,
    metalness: 0.0,
    color: '#6b655e',
  });

  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.35, height * 0.3, 0.2),
    new THREE.Vector3(-0.25, height * 0.65, -0.15),
    new THREE.Vector3(0.15, height, 0.1),
  ]);
  const trunk = new THREE.Mesh(new THREE.TubeGeometry(trunkCurve, 12, 0.34, 8, false), barkMat);
  trunk.castShadow = true;
  g.add(trunk);

  // Twisted spreading limbs
  const limbAngles = [0.4, 2.2, 3.8, 5.1];
  limbAngles.forEach((a, idx) => {
    const startH = height * (0.42 + idx * 0.14);
    const len = 1.9 + (idx % 2) * 0.9;
    const c = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, startH, 0),
      new THREE.Vector3(Math.cos(a) * len * 0.55, startH + 0.7, Math.sin(a) * len * 0.55),
      new THREE.Vector3(Math.cos(a) * len, startH + 1.35 + (idx % 2) * 0.4, Math.sin(a) * len),
    ]);
    g.add(new THREE.Mesh(new THREE.TubeGeometry(c, 8, 0.13 - idx * 0.015, 6, false), barkMat));
  });

  return batchStaticArchitecture(g);
}

export function buildRubblePile(textures: GameTextureSet, tint: string, seed = 0): THREE.Group {
  const g = new THREE.Group();
  const stoneMat = makeGothicStoneMat(textures, tint);
  for (let i = 0; i < 6; i++) {
    const a = seed * 1.7 + i * 1.05;
    const r = 0.4 + (i % 3) * 0.55;
    const geo =
      i === 0
        ? new THREE.CylinderGeometry(0.45, 0.48, 0.9, 10)
        : new THREE.DodecahedronGeometry(0.32 + (i % 3) * 0.14, 0);
    const m = new THREE.Mesh(geo, stoneMat);
    m.position.set(Math.cos(a) * r, i === 0 ? 0.3 : 0.18 + (i % 2) * 0.12, Math.sin(a) * r);
    m.rotation.set(i * 0.6 + seed, a, i * 0.9);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
  }
  return batchStaticArchitecture(g);
}

export function buildTatteredBanner(textures: GameTextureSet, colorHex = '#59161e'): THREE.Group {
  const g = new THREE.Group();
  const poleMat = makeArmorMat(textures, '#2b2c31', 0.85, 0.48);
  const clothMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(colorHex).offsetHSL(0, .08,.19),
    map: textures.clothMap,
    roughness: 0.92,
    side: THREE.DoubleSide,
  });

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.075, 5.2, 8), poleMat);
  pole.position.y = 2.6;
  pole.castShadow = true;
  g.add(pole);

  const crossBar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.35, 8), poleMat);
  crossBar.rotation.z = Math.PI / 2;
  crossBar.position.set(0.55, 4.75, 0);
  g.add(crossBar);

  const bannerGeo = new THREE.PlaneGeometry(1.1, 2.8, 4, 8);
  bannerGeo.translate(0, -1.4, 0);
  const bp = bannerGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < bp.count; i++) {
    const bx = bp.getX(i);
    const by = bp.getY(i);
    const f = Math.min(1, Math.max(0, -by / 2.8));
    const wave = Math.sin(f * Math.PI * 1.4) * 0.12;
    const split = f > 0.72 && Math.abs(bx) < 0.18 ? 0.35 : 0;
    bp.setXYZ(i, bx, by + split, wave);
  }
  bannerGeo.computeVertexNormals();
  const cloth = new THREE.Mesh(bannerGeo, clothMat);
  cloth.position.set(0.55, 4.72, 0);
  cloth.castShadow = true;
  g.add(cloth);
  return g;
}

export function buildBrazier(textures: GameTextureSet, colorHex = '#ff7218'): {
  group: THREE.Group;
  flameMat: THREE.ShaderMaterial;
} {
  const group = new THREE.Group();
  const stoneMat = makeGothicStoneMat(textures, '#7d7e82');
  const ironMat = makeArmorMat(textures, '#26282e', 0.88, 0.38);

  const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.58, 1.35, 8), stoneMat);
  ped.position.y = 0.675;
  ped.castShadow = true;
  ped.receiveShadow = true;
  group.add(ped);

  const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.3, 0.42, 10), ironMat);
  bowl.position.y = 1.5;
  group.add(bowl);

  // Iron prong rim details
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const prong = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.38, 0.06), ironMat);
    prong.position.set(Math.cos(a) * 0.56, 1.72, Math.sin(a) * 0.56);
    group.add(prong);
  }

  const flameMat = createFlameShaderMaterial(colorHex);
  for (let i = 0; i < 2; i++) {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 1.15), flameMat);
    f.position.y = 2.04;
    f.rotation.y = (i * Math.PI) / 2;
    group.add(f);
  }
  const halo=new THREE.Sprite(new THREE.SpriteMaterial({map:textures.softGlow,color:colorHex,transparent:true,opacity:.56,blending:THREE.AdditiveBlending,depthWrite:false}));
  halo.scale.set(3.3,2.7,1);halo.position.set(0,2,0);group.add(halo);
  batchStaticArchitecture(group);
  return { group, flameMat };
}

export function buildShrineRelic(colorHex = '#f2c86b'): THREE.Group {
  const g = new THREE.Group();
  const ped = new THREE.Mesh(
    new THREE.CylinderGeometry(0.46, 0.66, 0.88, 6),
    new THREE.MeshStandardMaterial({ color: '#454850', roughness: 0.82, metalness: 0.15 })
  );
  ped.position.y = 0.44;
  ped.castShadow = true;
  g.add(ped);

  const crystal = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.32, 0),
    new THREE.MeshStandardMaterial({
      color: colorHex,
      emissive: new THREE.Color(colorHex),
      emissiveIntensity: 1.75,
      roughness: 0.12,
      metalness: 0.3,
    })
  );
  crystal.position.y = 1.38;
  crystal.name = 'shrine_crystal';
  g.add(crystal);
  return g;
}

export function buildBrokenPillar(textures: GameTextureSet, tint: string, height = 6.5): THREE.Group {
  const g = new THREE.Group();
  const mat = makeGothicStoneMat(textures, tint);
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.0, 1.9), mat);
  base.position.y = 0.5;
  base.castShadow = true;
  base.receiveShadow = true;
  g.add(base);

  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.74, height, 12), mat);
  shaft.position.y = 1.0 + height / 2;
  shaft.castShadow = true;
  shaft.receiveShadow = true;
  g.add(shaft);

  const top = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.42, 1.32), mat);
  top.position.set(0.14, 1.0 + height, 0);
  top.rotation.z = 0.18;
  g.add(top);
  return batchStaticArchitecture(g);
}

/** Ethereal spectral guide — Lyra, Keeper of the Flame (inspired by Opening Cinematic reference) */
export function buildLyraSpirit(textures: GameTextureSet): THREE.Group {
  const g = new THREE.Group();
  const spectralMat = new THREE.MeshStandardMaterial({
    color: '#c8e4ff',
    emissive: new THREE.Color('#78b4f0'),
    emissiveIntensity: 0.95,
    transparent: true,
    opacity: 0.82,
    roughness: 0.35,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });
  const hoodMat = new THREE.MeshStandardMaterial({
    color: '#9dbbd8',
    map: textures.clothMap,
    emissive: new THREE.Color('#4d83be'),
    emissiveIntensity: 0.65,
    transparent: true,
    opacity: 0.88,
    roughness: 0.78,
    side: THREE.DoubleSide,
  });

  // Flowing skirt/robe via LatheGeometry
  const robePts = [
    new THREE.Vector2(0.46, 0.0),
    new THREE.Vector2(0.36, 0.45),
    new THREE.Vector2(0.24, 0.95),
    new THREE.Vector2(0.22, 1.25),
    new THREE.Vector2(0.29, 1.48),
    new THREE.Vector2(0.12, 1.56),
  ];
  const robe = new THREE.Mesh(new THREE.LatheGeometry(robePts, 18), robeMatHelper(hoodMat));
  robe.position.y = 0.04;
  g.add(robe);

  // Draped mantle over shoulders
  const mantle = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.36, 0.55, 16, 1, true),
    spectralMat
  );
  mantle.position.y = 1.32;
  g.add(mantle);

  // Head & sculpted cloak hood
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 12), spectralMat);
  head.position.set(0, 1.66, 0.02);
  g.add(head);

  const hood = new THREE.Mesh(
    new THREE.SphereGeometry(0.21, 14, 12, 0, Math.PI * 2, 0, Math.PI * 0.68),
    hoodMat
  );
  hood.position.set(0, 1.68, -0.02);
  hood.rotation.x = -0.35;
  g.add(hood);

  // Floating ember-flame lantern in her outstretched hand
  const flameOrb = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.09, 1),
    new THREE.MeshBasicMaterial({ color: '#e6f4ff' })
  );
  flameOrb.position.set(0.34, 1.18, 0.24);
  flameOrb.name = 'lyra_orb';
  g.add(flameOrb);

  const glow = new THREE.PointLight('#7ec0ff', 4.2, 10, 1.8);
  glow.position.set(0, 1.5, 0.2);
  g.add(glow);

  // Soft ground mist ring
  const aura = new THREE.Mesh(
    new THREE.CircleGeometry(0.95, 24),
    new THREE.MeshBasicMaterial({
      map: textures.softGlow,
      color: '#88c8ff',
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
  );
  aura.rotation.x = -Math.PI / 2;
  aura.position.y = 0.04;
  g.add(aura);
  forgeLyra(g,hoodMat,spectralMat);
  return g;
}

function robeMatHelper(mat: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  return mat;
}

/** Rugged elder NPC — The Forgotten Blacksmith beside his anvil */
export function buildForgottenBlacksmith(textures: GameTextureSet): THREE.Group {
  const g = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color: '#9c7d66', roughness: 0.78, metalness: 0.02 });
  const tunicMat = new THREE.MeshStandardMaterial({
    color: '#4e3c32',
    map: textures.clothMap,
    roughness: 0.9,
    side: THREE.DoubleSide,
  });
  const apronMat = new THREE.MeshStandardMaterial({ color: '#382a22', roughness: 0.85, metalness: 0.1 });
  const ironMat = makeArmorMat(textures, '#5c5957', 0.85, 0.45);
  const beardMat = new THREE.MeshStandardMaterial({ color: '#b8b2a8', roughness: 0.92 });

  // Torso
  const torsoPts = [
    new THREE.Vector2(0.28, 0),
    new THREE.Vector2(0.26, 0.48),
    new THREE.Vector2(0.32, 0.86),
    new THREE.Vector2(0.16, 1.02),
  ];
  const torso = new THREE.Mesh(new THREE.LatheGeometry(torsoPts, 14), tunicMat);
  torso.position.y = 0.52;
  torso.castShadow = true;
  g.add(torso);

  // Heavy leather smith apron
  const apron = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.92, 0.08), apronMat);
  apron.position.set(0, 0.76, 0.22);
  g.add(apron);

  // Boots/legs
  [-0.14, 0.14].forEach((lx) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.58, 10), apronMat);
    leg.position.set(lx, 0.29, 0);
    leg.castShadow = true;
    g.add(leg);
  });

  // Head & weathered gray beard
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 10), skinMat);
  head.position.set(0, 1.62, 0.02);
  head.castShadow = true;
  g.add(head);

  const beard = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.24, 10), beardMat);
  beard.rotation.x = Math.PI;
  beard.position.set(0, 1.48, 0.09);
  g.add(beard);

  // Holding smithing hammer
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.075, 0.58, 8), skinMat);
  arm.position.set(0.32, 1.12, 0.12);
  arm.rotation.set(-0.7, 0, -0.25);
  g.add(arm);
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.025, 0.52, 6), apronMat);
  handle.position.set(0.36, 0.94, 0.36);
  handle.rotation.x = 1.15;
  g.add(handle);
  const hammerHead = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.22), ironMat);
  hammerHead.position.set(0.36, 0.85, 0.58);
  g.add(hammerHead);

  // Anvil resting right beside him
  const anvilBase = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.38, 0.38), makeGothicStoneMat(textures, '#524b45'));
  anvilBase.position.set(0.52, 0.19, 0.65);
  g.add(anvilBase);
  const anvilTop = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.22, 0.28), ironMat);
  anvilTop.position.set(0.52, 0.49, 0.65);
  g.add(anvilTop);
  const anvilHorn = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.32, 8), ironMat);
  anvilHorn.rotation.z = -Math.PI / 2;
  anvilHorn.position.set(1.0, 0.5, 0.65);
  g.add(anvilHorn);

  g.add(makeContactShadow(textures, 1.25));
  forgeSmith(g,skinMat,tunicMat,apronMat,beardMat);
  return g;
}

/** Towering carved obsidian gothic throne flanked by giant braziers (Final Confrontation reference) */
export function buildObsidianThrone(textures: GameTextureSet): {
  group: THREE.Group;
  flameMats: THREE.ShaderMaterial[];
} {
  const group = new THREE.Group();
  const obsidianMat = new THREE.MeshStandardMaterial({
    color: '#2c2930',
    map: textures.gothicWallMap,
    normalMap: textures.gothicWallNormal,
    normalScale: new THREE.Vector2(1.2, 1.2),
    metalness: 0.38,
    roughness: 0.52,
    envMapIntensity: 0.55,
  });
  const goldTrim = makeTrimMat(textures, '#c99f52');

  // Stepped dais
  const dais1 = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.55, 7.5), obsidianMat);
  dais1.position.y = 0.275;
  dais1.receiveShadow = true;
  group.add(dais1);

  const dais2 = new THREE.Mesh(new THREE.BoxGeometry(7.2, 0.5, 5.2), obsidianMat);
  dais2.position.y = 0.8;
  dais2.receiveShadow = true;
  group.add(dais2);

  // Carved seat & armrests
  const seat = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1.25, 2.2), obsidianMat);
  seat.position.set(0, 1.65, -0.5);
  seat.castShadow = true;
  group.add(seat);

  [-1.32, 1.32].forEach((ax) => {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.45, 2.1, 2.4), obsidianMat);
    arm.position.set(ax, 2.05, -0.35);
    arm.castShadow = true;
    group.add(arm);
    const fin = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), goldTrim);
    fin.position.set(ax, 3.2, 0.7);
    group.add(fin);
  });

  // High gothic pointed backrest spire cluster
  const back = new THREE.Mesh(new THREE.BoxGeometry(3.4, 7.8, 0.85), obsidianMat);
  back.position.set(0, 4.9, -1.55);
  back.castShadow = true;
  group.add(back);

  [-1.4, -0.7, 0, 0.7, 1.4].forEach((sx, idx) => {
    const h = idx === 2 ? 4.4 : idx === 1 || idx === 3 ? 3.2 : 2.1;
    const spire = new THREE.Mesh(new THREE.ConeGeometry(0.38, h, 4), idx === 2 ? goldTrim : obsidianMat);
    spire.position.set(sx, 8.8 + h * 0.5, -1.55);
    spire.castShadow = true;
    group.add(spire);
  });

  const shoulder=new THREE.TorusGeometry(1.16,.048,7,48);
  const crest = new THREE.Mesh(shoulder,goldTrim);crest.position.set(0,6.49,-1.08);group.add(crest);
  for(let j=-3;j<=3;j++){
    const rise=6.4-Math.abs(j)*.75;
    const fin=new THREE.Mesh(new THREE.CylinderGeometry(.047,.08,rise,9),goldTrim);
    fin.position.set(j*.43,2.34+rise*.5,-1.05);group.add(fin);
    const head=new THREE.Mesh(new THREE.OctahedronGeometry(.16,0),goldTrim);
    head.position.set(j*.43,2.34+rise,-1.05);head.scale.y=2.92;group.add(head);
  }
  for(const x of [-3.62,3.62]){
    const light=new THREE.PointLight('#ff7625',24,11,1.65);
    light.position.set(x,3.36,.32);group.add(light);
  }
  // Twin colossal flanking fire braziers
  const flameMats: THREE.ShaderMaterial[] = [];
  [-4.4, 4.4].forEach((bx) => {
    const b = buildBrazier(textures, '#ff681e');
    b.group.scale.setScalar(1.65);
    b.group.position.set(bx, 0.5, -0.6);
    group.add(b.group);
    flameMats.push(b.flameMat);
  });

  batchStaticArchitecture(group);
  return { group, flameMats };
}

/** Broken wooden medieval galley wreck for Abyssal Coast (Ocean Boss reference) */
export function buildShipwreck(textures: GameTextureSet): THREE.Group {
  const g = new THREE.Group();
  const woodMat = new THREE.MeshStandardMaterial({
    color: '#3c3027',
    map: textures.barkMap,
    normalMap: textures.barkNormal,
    roughness: 0.92,
    metalness: 0.04,
  });
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-2.6, 0);
  hullShape.lineTo(2.6, 0);
  hullShape.quadraticCurveTo(3.2, 2.8, 2.2, 4.2);
  hullShape.lineTo(-2.2, 4.2);
  hullShape.quadraticCurveTo(-3.2, 2.8, -2.6, 0);
  const hullGeo = new THREE.ExtrudeGeometry(hullShape, { depth: 17, bevelEnabled: true, bevelSize: 0.15, bevelThickness: 0.15 });
  hullGeo.center();
  const hull = new THREE.Mesh(hullGeo, woodMat);
  hull.castShadow = true;
  g.add(hull);

  // Broken main mast & yardarm
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 16, 10), woodMat);
  mast.position.set(0, 7.6, -1.2);
  mast.rotation.z = -0.22;
  g.add(mast);

  const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 8.5, 8), woodMat);
  yard.rotation.z = Math.PI / 2 - 0.32;
  yard.position.set(0.6, 9.8, -0.8);
  g.add(yard);

  // Tattered hanging sail cloth
  const sail = new THREE.Mesh(
    new THREE.PlaneGeometry(6.8, 4.2),
    new THREE.MeshStandardMaterial({ color: '#585c60', map: textures.clothMap, roughness: 0.94, side: THREE.DoubleSide })
  );
  sail.position.set(0.8, 7.9, -0.4);
  sail.rotation.y = 0.25;
  sail.rotation.z = -0.18;
  g.add(sail);

  return batchStaticArchitecture(g);
}

/** Fallen knight memorial prop with planted sword & kite shield (Opening Cinematic reference) */
export function buildFallenKnightRelic(textures: GameTextureSet): THREE.Group {
  const g = new THREE.Group();
  const steelMat = makeArmorMat(textures, '#5c626d', 0.85, 0.48);
  const shieldMat = makeArmorMat(textures, '#3e4249', 0.72, 0.56);

  // Leaning cuirass & helm
  const helm = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 10), steelMat);
  helm.position.set(-0.35, 0.17, 0.15);
  helm.rotation.z = 0.7;
  g.add(helm);

  // Planted longsword
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.35, 0.018), steelMat);
  blade.position.set(0.12, 0.62, 0);
  blade.rotation.z = 0.16;
  g.add(blade);
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.045, 0.055), makeTrimMat(textures, '#a8874a'));
  guard.position.set(0.22, 1.05, 0);
  guard.rotation.z = 0.16;
  g.add(guard);

  // Weathered kite shield flat against stone
  const shield = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.72, 0.06), shieldMat);
  shield.rotation.set(-Math.PI * 0.42, 0.28, -0.15);
  shield.position.set(0.45, 0.12, 0.35);
  g.add(shield);

  return batchStaticArchitecture(g);
}


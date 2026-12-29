import { stoneUV } from './scenery';
import * as THREE from 'three';
import { BIOMES, BOSSES } from './catalog';
import {
  buildBonfire,
  buildBrazier,
  buildBrokenPillar,
  buildCathedralSideWall,
  buildDeadTree,
  buildFallenKnightRelic,
  buildForgottenBlacksmith,
  buildGothicArch,
  buildGothicCathedralFacade,
  buildLyraSpirit,
  buildObsidianThrone,
  buildRubblePile,
  buildShipwreck,
  buildShrineRelic,
  buildTatteredBanner,
} from './models';
import {
  createFogGateShaderMaterial,
  createGroundMistMaterial,
  createLavaShaderMaterial,
  createLightShaftMaterial,
  createOceanShaderMaterial,
  createSkyDomeMaterial,
} from './shaders';
import type { GameTextureSet } from './textures';
import type { BiomeDef, BiomeId, EnemyArchetype } from './types';

export interface WorldObstacle {
  x: number;
  z: number;
  radius: number;
}

export interface WorldShrine {
  id: string;
  x: number;
  z: number;
  mesh: THREE.Group;
  collected: boolean;
  rewardShards: number;
  rewardStones: number;
}

export interface EnemySpawnPoint {
  x: number;
  z: number;
  archetype: EnemyArchetype;
  tint: string;
}

export interface BuiltBiomeWorld {
  biome: BiomeDef;
  group: THREE.Group;
  obstacles: WorldObstacle[];
  shrines: WorldShrine[];
  enemySpawns: EnemySpawnPoint[];
  bonfireLight: THREE.PointLight;
  lyraPos: { x: number; z: number };
  lyraMesh: THREE.Group;
  blacksmithPos: { x: number; z: number };
  blacksmithMesh: THREE.Group;
  fogGatePos: { x: number; z: number };
  fogGateMesh: THREE.Mesh;
  animatedShaders: THREE.ShaderMaterial[];
  weatherPoints: THREE.Points;
  weatherVelocities: Float32Array;
  skyMat: THREE.ShaderMaterial;
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  rimLight: THREE.DirectionalLight;
  dispose: () => void;
}

export function buildBiomeWorld(
  biomeId: BiomeId,
  textures: GameTextureSet,
  collectedShrines: string[]
): BuiltBiomeWorld {
  const biome = BIOMES[biomeId];
  const group = new THREE.Group();
  const obstacles: WorldObstacle[] = [];
  const animatedShaders: THREE.ShaderMaterial[] = [];

  // 1. Atmospheric Sky Dome with FBM storm clouds and centered eclipse/sun
  const skyMat = createSkyDomeMaterial(
    biome.skyTop,
    biome.skyHorizon,
    biome.skyBottom,
    biome.sunColor,
    biomeId === 'forgotten_kingdom'
  );
  animatedShaders.push(skyMat);
  const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(265, 32, 22), skyMat);
  group.add(skyMesh);

  // 2. Three-point cinematic warm/cool lighting rig (1 shadow-casting directional key)
  const sunLight = new THREE.DirectionalLight(biome.sunColor, biome.sunIntensity);
  sunLight.position.set(-20, 29, -45);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  const d = 42;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 140;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.025;
  group.add(sunLight);

  const hemiLight = new THREE.HemisphereLight(biome.hemiSky, biome.hemiGround, biome.hemiIntensity * 1.03);
  group.add(hemiLight);

  const rimLight = new THREE.DirectionalLight(biome.rimColor, 1.24);
  rimLight.position.set(-24, 18, 26);
  group.add(rimLight);
  const counter=new THREE.DirectionalLight(biome.rimColor,.59);
  counter.position.set(23,10,18);group.add(counter);
  sunLight.shadow.radius=2.3;

  // 3. Natural extended terrain extending into horizon fog
  const outerGround = new THREE.Mesh(
    new THREE.PlaneGeometry(180,180,30,30),
    new THREE.MeshStandardMaterial({
      map: textures.ashMap,
      bumpMap: textures.stoneBump,
      bumpScale: 0.08,
      color: biomeId === 'frozen_kingdom' ? '#8b9cad' : '#4a4642',
      roughness: 0.96,
      metalness: 0.02,
      envMapIntensity: 0.22,
    })
  );
  outerGround.rotation.x = -Math.PI / 2;
  outerGround.position.y = -0.04;
  outerGround.receiveShadow = true;
  outerGround.visible=biomeId!=='abyssal_coast';
  group.add(outerGround);

  // Courtyard cobblestone arena & path with real Sobel normal & roughness variation
  const arenaMat = new THREE.MeshStandardMaterial({
    map: textures.cobbleMap,
    normalMap: textures.cobbleNormal,
    normalScale: new THREE.Vector2(1.04, 1.04),
    roughnessMap: textures.cobbleRough,
    aoMap: textures.cobbleRough, aoMapIntensity: .9,
    roughness: biomeId === 'frozen_kingdom' ? 0.5 : biomeId === 'abyssal_coast' ? 0.42 : 0.76,
    metalness: biomeId === 'frozen_kingdom' ? 0.14 : 0.06,
    color: biomeId === 'forgotten_kingdom' ? '#aaaeb4' : biomeId === 'frozen_kingdom' ? '#e2ecfa' : biome.groundTint,
    envMapIntensity: 0.55,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });

  if(biomeId==='infernal_forge'){
    arenaMat.color.set('#604d47');
    arenaMat.roughness=.86;
  }
  if(biomeId==='frozen_kingdom'){
    arenaMat.color.set('#f7ffff').multiplyScalar(1.45);arenaMat.normalScale.setScalar(.38);
    arenaMat.emissive.set('#172737');arenaMat.roughness=.36;
  }
  // Stone curb trim lining walkway edges
  const curbMat = new THREE.MeshStandardMaterial({
    map: textures.gothicWallMap,
    normalMap: textures.gothicWallNormal,
    color: '#5a5d64',
    roughness: 0.9,
    metalness: 0.05,
  });

  // Main walkway connecting bonfire (south) to boss throne (north)
  const walkway = new THREE.Mesh(new THREE.PlaneGeometry(14,68,14,68), arenaMat);
  walkway.rotation.x = -Math.PI / 2;
  walkway.position.set(0, 0.0, 2);
  walkway.receiveShadow = true;
  group.add(walkway);

  // Raised stone walkway curbs
  [-7.25, 7.25].forEach((cx) => {
    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.32, 34), curbMat);
    curb.position.set(cx, 0.14, 6);
    curb.receiveShadow = true;
    curb.castShadow = true;
    group.add(curb);
  });

  // Grand circular boss sanctuary disc
  const bossArenaDisc = new THREE.Mesh(new THREE.RingGeometry(0,23,64,18), arenaMat);
  bossArenaDisc.rotation.x = -Math.PI / 2;
  bossArenaDisc.position.set(0, 0.02, biome.bossSpawnPos.z + 2);
  bossArenaDisc.receiveShadow = true;
  group.add(bossArenaDisc);

  // Starting courtyard disc around bonfire
  const spawnDisc = new THREE.Mesh(new THREE.RingGeometry(0,15,54,12), arenaMat);
  spawnDisc.rotation.x = -Math.PI / 2;
  spawnDisc.position.set(0, 0.02, biome.bonfirePos.z);
  spawnDisc.receiveShadow = true;
  group.add(spawnDisc);

  // 4. Bonfire checkpoint, Lyra Spirit Guide, Forgotten Blacksmith & fallen knight props
  const bonfire = buildBonfire(textures);
  bonfire.group.position.set(biome.bonfirePos.x, 0, biome.bonfirePos.z);
  group.add(bonfire.group);
  animatedShaders.push(bonfire.flameMat);
  obstacles.push({ x: biome.bonfirePos.x, z: biome.bonfirePos.z, radius: 1.5 });

  const lyraPos = { x: -2.4, z: biome.bonfirePos.z - 2.6 };
  const lyraMesh = buildLyraSpirit(textures);
  lyraMesh.position.set(lyraPos.x, 0, lyraPos.z);
  lyraMesh.rotation.y = 0.55;
  group.add(lyraMesh);
  obstacles.push({ x: lyraPos.x, z: lyraPos.z, radius: 0.7 });

  const blacksmithPos = { x: 6.8, z: biome.bonfirePos.z + 0.6 };
  const blacksmithMesh = buildForgottenBlacksmith(textures);
  blacksmithMesh.position.set(blacksmithPos.x, 0, blacksmithPos.z);
  blacksmithMesh.rotation.y = -1.35;
  group.add(blacksmithMesh);
  obstacles.push({ x: blacksmithPos.x, z: blacksmithPos.z, radius: 0.9 });

  // Atmospheric fallen knight sword & shield relics flanking courtyard spawn
  [
    { x: -3.8, z: 25.2, ry: 0.8 },
    { x: 3.1, z: 19.6, ry: -0.6 },
  ].forEach((fk) => {
    const relic = buildFallenKnightRelic(textures);
    relic.position.set(fk.x, 0, fk.z);
    relic.rotation.y = fk.ry;
    group.add(relic);
  });

  // 5. Monumental Northern Fog Gate / Curved Gothic Arch framing the spawn vista
  const fogGatePos = { x: 0, z: biome.bossSpawnPos.z + 20 };
  const mainArch = buildGothicArch(textures, biome.stoneTint, 12.5, 13.5);
  mainArch.position.set(fogGatePos.x, 0, fogGatePos.z);
  mainArch.scale.set(1, .73, 1); group.add(mainArch);
  obstacles.push({ x: -6.2, z: fogGatePos.z, radius: 1.4 });
  obstacles.push({ x: 6.2, z: fogGatePos.z, radius: 1.4 });

  const bossDef = BOSSES[biome.bossId];
  const fogGateMat = createFogGateShaderMaterial(bossDef?.emissiveColor ?? '#e0ba68');
  animatedShaders.push(fogGateMat);
  const fogGateMesh = new THREE.Mesh(new THREE.PlaneGeometry(11.0, 10.5), fogGateMat);
  fogGateMesh.position.set(fogGatePos.x, 5.25, fogGatePos.z);
  group.add(fogGateMesh);

  // 6. Monumental Ruined Gothic Cathedral Facade framing the skyline behind the boss throne
  if(biomeId==='forgotten_kingdom'||biomeId==='frozen_kingdom'){
  const cathedral = buildGothicCathedralFacade(
    textures,
    biomeId === 'frozen_kingdom' ? '#8c9fb0' : '#636872'
  );
  cathedral.position.set(0, 0, biome.bossSpawnPos.z - 25);
  cathedral.scale.set(1.06,.78,1);
  if(biomeId==='frozen_kingdom'){
    cathedral.position.set(11,1,biome.bossSpawnPos.z-42);
    cathedral.rotation.y=-.4;
    cathedral.scale.y=1.19;
  }
  group.add(cathedral);
  }

  // Iconic Obsidian Gothic Throne flanked by blazing braziers behind the Final Sovereign
  if (biomeId === 'forgotten_kingdom') {
    const throne = buildObsidianThrone(textures);
    throne.group.position.set(0, 0, biome.bossSpawnPos.z - 4.8);
    group.add(throne.group);
    throne.flameMats.forEach((fm) => animatedShaders.push(fm));
    obstacles.push({ x: 0, z: biome.bossSpawnPos.z - 4.8, radius: 2.2 });
  }

  // Flanking ruined nave walls enclosing the courtyard approach (eliminates empty flat horizon!)
  if (biomeId !== 'abyssal_coast' && biomeId !== 'whispering_forest') {
    [-16.5, 16.5].forEach((wx) => {
      const sideWall = buildCathedralSideWall(textures, biome.stoneTint, 34, 9.5);
      sideWall.position.set(wx, 0, 12);
      group.add(sideWall);
    });
  }

  // 7. Volumetric god-ray light shafts & drifting ground mist for true atmospheric depth
  const shaftColor =
    biomeId === 'frozen_kingdom' ? '#9ee0ff' : biomeId === 'whispering_forest' ? '#a6f0b0' : '#ffb96e';
  const shaftMat = createLightShaftMaterial(shaftColor, biomeId === 'forgotten_kingdom' ? 0.23 : 0.15);
  animatedShaders.push(shaftMat);
  [
    { x: -4.5, z: 4, rotZ: -0.26, h: 24, w: 6.5 },
    { x: 5.5, z: -10, rotZ: -0.22, h: 26, w: 8.5 },
    { x: -2.0, z: -22, rotZ: -0.24, h: 28, w: 10.0 },
  ].forEach((s) => {
    const beam = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), shaftMat);
    beam.position.set(s.x, s.h * 0.42, s.z);
    beam.rotation.set(0, 0.25, s.rotZ);
    group.add(beam);
  });

  const mistMat = createGroundMistMaterial(
    biomeId === 'infernal_forge' ? '#4f291c' : biomeId === 'frozen_kingdom' ? '#9cb7c9' : '#a8adb7',
    0.23
  );
  animatedShaders.push(mistMat);
  [
    { x: 0, z: 16, s: 28 },
    { x: -6, z: -2, s: 32 },
    { x: 0, z: -26, s: 44 },
  ].forEach((m) => {
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(m.s, m.s), mistMat);
    plane.rotation.x = -Math.PI / 2;
    plane.position.set(m.x, 0.24, m.z);
    group.add(plane);
  });

  // 8. Braziers & tattered crimson banners lining the grand walkway
  const brazierColor =
    biomeId === 'frozen_kingdom' ? '#6bd8ff' : biomeId === 'whispering_forest' ? '#70e89f' : '#ff7218';
  for (let i = 0; i < 4; i++) {
    const z = 14 - i * 8;
    [-6.2, 6.2].forEach((x) => {
      const b = buildBrazier(textures, brazierColor);
      b.group.position.set(x, 0, z);
      group.add(b.group);
      animatedShaders.push(b.flameMat);
      obstacles.push({ x, z, radius: 0.72 });
    });
    if (i === 0 || i === 2) {
      [-9.2, 9.2].forEach((bx) => {
        const banner = buildTatteredBanner(
          textures,
          biomeId === 'frozen_kingdom' ? '#1c3b57' : biomeId === 'whispering_forest' ? '#20422b' : '#59161e'
        );
        banner.position.set(bx, 0, z + 1.6);
        banner.rotation.y = bx < 0 ? 0.35 : Math.PI - 0.35;
        group.add(banner);
      });
    }
  }

  // Localized warm ember glow near entrance braziers for realistic floor reflections
  const entryGlowL = new THREE.PointLight(brazierColor, 18.5, 14, 1.8);
  entryGlowL.position.set(-6.2, 2.2, 14);
  const entryGlowR = new THREE.PointLight(brazierColor, 18.5, 14, 1.8);
  entryGlowR.position.set(6.2, 2.2, 14);
  group.add(entryGlowL, entryGlowR);

  // 9. Arena colonnade ring + rubble piles + gnarled dead trees
  const ringCount=biomeId==='abyssal_coast'?0:biomeId==='whispering_forest'?6:12;
  for (let i = 0; i < ringCount; i++) {
    const angle = (i / ringCount) * Math.PI * 2;
    if (Math.cos(angle) > 0.78 && Math.abs(Math.sin(angle)) < 0.45) continue;
    const px = Math.sin(angle) * 23.5;
    const pz = biome.bossSpawnPos.z + 2 + Math.cos(angle) * 23.5;
    const pillar = buildBrokenPillar(textures, biome.stoneTint, 5.5 + (i % 3) * 2.4);
    pillar.position.set(px, 0, pz);
    pillar.rotation.y = angle;
    group.add(pillar);
    obstacles.push({ x: px, z: pz, radius: 1.05 });

    if (i % 2 === 0) {
      const rubble = buildRubblePile(textures, biome.stoneTint, i);
      rubble.position.set(px * 0.92, 0, pz);
      group.add(rubble);
    }
  }

  // Foreground storytelling rubble & gnarled dark oak trees flanking courtyard
  [
    { x: -11.5, z: 22, seed: 1 },
    { x: 11.2, z: 18, seed: 2 },
    { x: -10.2, z: 2, seed: 3 },
    { x: 10.6, z: -2, seed: 4 },
  ].forEach((rp) => {
    const pile = buildRubblePile(textures, biome.stoneTint, rp.seed);
    pile.position.set(rp.x, 0, rp.z);
    pile.name="old_rubble";group.add(pile);
  });

  if (biomeId !== 'abyssal_coast' && biomeId !== 'infernal_forge') {
    [
      { x: -12.8, z: 26, h: 8.5, rot: 0.4 },
      { x: 12.6, z: 25, h: 7.4, rot: 2.1 },
      { x: -13.5, z: -8, h: 9.2, rot: 1.3 },
      { x: 14.0, z: -6, h: 8.0, rot: 3.4 },
    ].forEach((t) => {
      const tree = buildDeadTree(textures, t.h);
      tree.position.set(t.x, 0, t.z);
      tree.rotation.y = t.rot;
      tree.name="old_tree"; group.add(tree);
    });
  }

  // 10. Jagged natural mountain cliff perimeter framing distant horizon
  const rockGeo = new THREE.DodecahedronGeometry(1.0, 1);
  const rPos = rockGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < rPos.count; i++) {
    const vx = rPos.getX(i);
    const vy = rPos.getY(i);
    const vz = rPos.getZ(i);
    const jitter = 0.7 + 0.48 * Math.abs(Math.sin(vx * 3.1 + vy * 2.3 + vz * 4.7));
    rPos.setXYZ(i, vx * jitter, vy * (vy > 0 ? 1.45 : 0.65), vz * jitter);
  }
  rockGeo.computeVertexNormals();
  const rockMat = new THREE.MeshStandardMaterial({
    map: textures.gothicWallMap,
    normalMap: textures.gothicWallNormal,
    color: biomeId === 'forgotten_kingdom' ? '#494e56' : biome.stoneTint,
    roughness: biomeId === 'frozen_kingdom' ? 0.36 : 0.94,
    metalness: biomeId === 'frozen_kingdom' ? 0.14 : 0.04,
    flatShading: false,
    envMapIntensity: 0.28,
  });
  const rockCount = 46;
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockCount);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  let placed = 0;
  for (let i = 0; i < rockCount; i++) {
    const a = (i / rockCount) * Math.PI * 2 + (i % 3) * 0.09;
    const dist = 54 + (i % 5) * 11;
    const rx = Math.cos(a) * dist;
    const rz = Math.sin(a) * dist;
    // Keep northern gothic cathedral facade, rose window & eclipse skyline completely unobstructed
    if (rz < -18 && Math.abs(rx) < 44) continue;
    const sy = 6.5 + (i % 6) * 4.5;
    const sx = 4.2 + (i % 4) * 2.2;
    dummy.position.set(rx, sy * 0.28 - 1.2, rz);
    dummy.rotation.set((i % 3 - 1) * 0.16, a, (i % 2 - 0.5) * 0.18);
    dummy.scale.set(sx, sy, sx * (0.78 + (i % 3) * 0.22));
    dummy.updateMatrix();
    rockInst.setMatrixAt(placed, dummy.matrix);
    color.set(biomeId === 'forgotten_kingdom' ? '#525761' : biome.stoneTint).offsetHSL(0, 0, ((i % 5) - 2) * 0.04);
    rockInst.setColorAt(placed, color);
    placed++;
  }
  rockInst.count = placed;
  rockInst.instanceMatrix.needsUpdate = true;
  if (rockInst.instanceColor) rockInst.instanceColor.needsUpdate = true;
  rockInst.computeBoundingSphere();
  rockInst.visible=false;group.add(rockInst);

  // Biome-specific showcase features
  if (biomeId === 'infernal_forge') {
    const lavaMat = createLavaShaderMaterial();
    animatedShaders.push(lavaMat);
    [-19, 19].forEach((lx) => {
      const river = new THREE.Mesh(new THREE.PlaneGeometry(20, 130, 16, 28), lavaMat);
      river.rotation.x = -Math.PI / 2;
      river.position.set(lx, 0.04, 0);
      group.add(river);
    });
    const forgeGlow = new THREE.PointLight('#ff5a1f', 26, 60, 1.4);
    forgeGlow.position.set(0, 8, -22);
    group.add(forgeGlow);
    const pool=new THREE.Mesh(new THREE.PlaneGeometry(90,42,28,16),lavaMat);
    pool.position.set(0,.03,biome.bossSpawnPos.z-42);pool.rotation.x=-Math.PI/2;group.add(pool);
    for(const x of [-15.7,-6.81,9.33,16.42]){
      const fall=new THREE.Mesh(new THREE.PlaneGeometry(Math.abs(x)>10?2.7:1.25,24,5,14),lavaMat);
      fall.position.set(x,9.8,biome.bossSpawnPos.z-27-Math.abs(x)*.15);group.add(fall);
    }
  } else if (biomeId === 'whispering_forest') {
    // Dense grove of gnarled multi-branch oak trunks surrounding the sanctuary
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const r = 19 + (i % 3) * 7;
      const tx = Math.cos(a) * r;
      const tz = Math.sin(a) * r - 4;
      if (Math.abs(tx) < 11 && tz > -34 && tz < 32) continue;
      const tree = buildDeadTree(textures, 9 + (i % 4) * 2.2);
      tree.position.set(tx, 0, tz);
      tree.rotation.y = a;
      tree.name="old_tree"; group.add(tree);
    }
  } else if (biomeId === 'frozen_kingdom') {
    const iceGeo = new THREE.CylinderGeometry(.26,2.8,16,6,4);
    const iceMat = new THREE.MeshStandardMaterial({
      map:textures.masonryMap,normalMap:textures.masonryNormal,normalScale:new THREE.Vector2(.68,.68),color: '#a7dcf2',
      emissive: new THREE.Color('#235578'),
      emissiveIntensity: 0.28,
      roughness: 0.14,
      metalness: 0.28,
    });
    const spireCount = 30;
    const spires = new THREE.InstancedMesh(iceGeo, iceMat, spireCount);
    for (let i = 0; i < spireCount; i++) {
      const a = (i / spireCount) * Math.PI * 2;
      const r = 28 + (i % 3) * 6;
      const originalX=Math.cos(a)*r,z=Math.sin(a)*r-22;
      const clear=z>-9?18:Math.sqrt(Math.max(0,26*26-(z+26)*(z+26)));
      const x=Math.sign(originalX||1)*Math.max(Math.abs(originalX),clear+2.4);
      dummy.position.set(x,5.2+(i%4),z);
      dummy.rotation.set((i % 3 - 1) * 0.2, a, (i % 2 - 0.5) * 0.62);
      dummy.scale.set(0.85 + (i % 3) * 0.35, 0.9 + (i % 4) * 0.28, 0.85 + (i % 3) * 0.35);
      dummy.updateMatrix();
      spires.setMatrixAt(i, dummy.matrix);
    }
    spires.instanceMatrix.needsUpdate = true;
    spires.computeBoundingSphere();
    group.add(spires);
  } else if (biomeId === 'abyssal_coast') {
    const oceanMat = createOceanShaderMaterial();
    animatedShaders.push(oceanMat);
    const ocean = new THREE.Mesh(new THREE.PlaneGeometry(280, 280, 128, 128), oceanMat);
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.y = -0.47;
    group.add(ocean);

    const pier = new THREE.Mesh(new THREE.BoxGeometry(16, 1.4, 72), curbMat);
    pier.position.set(0, -0.7, 2);
    group.add(pier);

    const wreckA = buildShipwreck(textures);
    wreckA.position.set(22, -0.4, -12);
    wreckA.rotation.set(0.18, 0.52, -0.24);
    group.add(wreckA);

    const wreckB = buildShipwreck(textures);
    wreckB.scale.setScalar(0.85);
    wreckB.position.set(-13, -0.6, -47);
    wreckB.rotation.set(-0.14, -0.65, 0.22);
    group.add(wreckB);
    const farShip=buildShipwreck(textures);
    farShip.rotation.set(.05,-.82,.38);farShip.scale.setScalar(1.36);
    farShip.position.set(17,-1.25,-59);group.add(farShip);
  }

  // 11. Loot / Upgrade Shrines inside each region
  const shrineCoords = [
    { x: -10.5, z: 16 },
    { x: 10.5, z: 4 },
  ];
  const shrines: WorldShrine[] = shrineCoords.map((pos, idx) => {
    const id = `${biomeId}_shrine_${idx}`;
    const collected = collectedShrines.includes(id);
    const mesh = buildShrineRelic(idx === 0 ? '#f2c86b' : '#73c6ff');
    mesh.position.set(pos.x, 0, pos.z);
    if (collected) mesh.visible = false;
    group.add(mesh);
    return {
      id,
      x: pos.x,
      z: pos.z,
      mesh,
      collected,
      rewardShards: 220 + idx * 110,
      rewardStones: 1,
    };
  });

  // 12. Curated Enemy Encounter Roster per Biome
  const enemyTint =
    biomeId === 'infernal_forge'
      ? '#4a3530'
      : biomeId === 'whispering_forest'
        ? '#3f4f3f'
        : biomeId === 'frozen_kingdom'
          ? '#6f879e'
          : biomeId === 'abyssal_coast'
            ? '#334d5c'
            : '#4d525c';

  const enemySpawns: EnemySpawnPoint[] = [
    { x: -2.8, z: 8, archetype: 'knight', tint: enemyTint },
    { x: 3.4, z: 3, archetype: 'archer', tint: enemyTint },
    { x: -3.2, z: -3, archetype: 'sorcerer', tint: enemyTint },
    { x: 2.2, z: -7, archetype: 'vanguard', tint: enemyTint },
  ];

  // 13. Weather Particle Cloud
  const pCount = biome.weather === 'rain' ? 420 : 260;
  const positions = new Float32Array(pCount * 3);
  const weatherVelocities = new Float32Array(pCount * 3);
  for (let i = 0; i < pCount; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 90;
    positions[i * 3 + 1] = Math.random() * 26;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 90;
    if (biome.weather === 'embers') {
      weatherVelocities[i * 3] = (Math.random() - 0.5) * 0.8;
      weatherVelocities[i * 3 + 1] = 1.4 + Math.random() * 2.1;
      weatherVelocities[i * 3 + 2] = (Math.random() - 0.5) * 0.8;
    } else if (biome.weather === 'rain') {
      weatherVelocities[i * 3] = -1.6;
      weatherVelocities[i * 3 + 1] = -22 - Math.random() * 6;
      weatherVelocities[i * 3 + 2] = 0.6;
    } else if (biome.weather === 'snow') {
      weatherVelocities[i * 3] = -1.1 + Math.random() * 2.2;
      weatherVelocities[i * 3 + 1] = -2.4 - Math.random() * 1.4;
      weatherVelocities[i * 3 + 2] = -0.8 + Math.random() * 1.6;
    } else {
      weatherVelocities[i * 3] = 0.4 + Math.random() * 0.6;
      weatherVelocities[i * 3 + 1] = -0.7 - Math.random() * 0.6;
      weatherVelocities[i * 3 + 2] = (Math.random() - 0.5) * 0.5;
    }
  }
  const weatherGeo = new THREE.BufferGeometry();
  weatherGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const weatherColor =
    biome.weather === 'embers'
      ? '#ff8636'
      : biome.weather === 'spores'
        ? '#9ff0b0'
        : biome.weather === 'snow'
          ? '#eef6ff'
          : biome.weather === 'rain'
            ? '#9bbad4'
            : '#d2cabd';
  const weatherMat = new THREE.PointsMaterial({
    color: weatherColor,
    map: textures.softGlow,
    size: biome.weather === 'rain' ? 0.24 : biome.weather === 'embers' ? 0.34 : 0.28,
    transparent: true,
    opacity: biome.weather === 'rain' ? 0.55 : 0.72,
    depthWrite: false,
    blending: biome.weather === 'embers' || biome.weather === 'spores' ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  const weatherPoints = new THREE.Points(weatherGeo, weatherMat);
  group.add(weatherPoints);

  // Carry a single world-aligned cobblestone grid across every intersecting floor.
  for(const surface of [walkway,bossArenaDisc,spawnDisc]){
    const {position,uv}=surface.geometry.attributes;
    for(let i=0;i<position.count;i++)uv.setXY(i,(position.getX(i)+surface.position.x)/4.8,(position.getY(i)-surface.position.z)/4.8);
  }
  group.traverse(o=>{
    if(!(o instanceof THREE.Mesh)||!o.material||o.material.map!==textures.gothicWallMap)return;
    if(o.geometry instanceof THREE.BoxGeometry || o.geometry instanceof THREE.ExtrudeGeometry)stoneUV(o.geometry,3.5);
    o.receiveShadow=true;
  });
  const dispose = () => {
    sunLight.shadow.dispose();
    group.traverse((obj) => {
      if(obj instanceof THREE.InstancedMesh)obj.dispose();
      if(obj instanceof THREE.Sprite)obj.material.dispose();
      if(obj.userData.libraryGeometry)return;
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
        if (Array.isArray(m.material)) {
          m.material.forEach((mat) => mat.dispose());
        } else {
          m.material?.dispose();
        }
      }
    });
    weatherGeo.dispose();
    weatherMat.dispose();
  };

  return {
    biome,
    group,
    obstacles,
    shrines,
    enemySpawns,
    bonfireLight: bonfire.light,
    lyraPos,
    lyraMesh,
    blacksmithPos,
    blacksmithMesh,
    fogGatePos,
    fogGateMesh,
    animatedShaders,
    weatherPoints,
    weatherVelocities,
    skyMat,
    sunLight,
    hemiLight,
    rimLight,
    dispose,
  };
}

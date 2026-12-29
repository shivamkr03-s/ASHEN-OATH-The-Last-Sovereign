# ASHEN OATH: The Last Sovereign — Forged edition

Public-safe Ashen Realm V6 browser action RPG. Explore five realms, defeat bosses, master dodge/parry/weapon combat, and replay Training, Duel, Survival or Boss Rush. Keyboard/mouse or landscape touch; hardware WebGL2 recommended. The original private release remains separate.

## Forged visuals
- Original Blender 4.3 Python-authored helmet model (GLB with 4 material batches, 7,860 triangles). Its geometry is attached to the existing player/knight head pivot at run time; if unavailable, the original procedural helmet remains.
- Hand-shaped armor and cloth across the player, four enemy archetypes, five bosses and NPCs, with additional knee and elbow bone pivots. Existing combat hit windows and neutral weapon socket preserved.
- Original sculpted eclipse rose and pointed stained-glass lancets, three-point HDR lighting balance, and tapered slash effects.
- Adaptive scenery LOD contains 17,126 triangles instead of 40,677 source triangles across eight CC0 props (58% reduction before instancing), with reversible full-detail mode and throttled dynamic shadow updates when resolution falls. Static original architecture is merged by material without altering its geometry or colliders. With Dynamic resolution on, sustained low cadence at minimum render scale temporarily uses original contact shadows rather than the expensive dynamic shadow pass.
- Eight CC0 world meshes and the existing original texture/audio assets retained; restricted third-party actor pack excluded. See ASSET_LICENSE_MANIFEST.md.
- No paid asset or additional restricted asset license used.
- Optional Rapier WASM physics simulates breakable original clay urns and boss-impact debris with a fixed update step and a 28-object cap. It is cosmetic; movement, damage, and progression unchanged.
- Separate /webgpu-lab.html tests the same GLB with the actual Three.js WebGPU renderer (or clearly labeled WebGL2 fallback); it is not a migration of the full game.

## Development
npm ci
npm run lint
npm test
npm run build

Serve dist/ with a static HTTP server. The checked-in dist/ is a full Vite production rebuild. To recreate the original helmet:
`blender -b -t 2 --python tools/forge_helm.py -- public/assets/forged/oath-helm.glb`

Native CPU scene regression: node --import tsx scripts/scene-check.mjs /tmp/ashen-scenes. This renders the actual game engine and all five boss scenes; it is not a physical-GPU performance benchmark. WebGL2 remains supported; there is no claim of WebGPU or 60 FPS on all devices.

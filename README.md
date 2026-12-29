# ASHEN OATH: The Last Sovereign — Forged edition

Public-safe Ashen Realm V6 browser action RPG. Explore five realms, defeat bosses, master dodge/parry/weapon combat, and replay Training, Duel, Survival or Boss Rush. Keyboard/mouse or landscape touch; hardware WebGL2 recommended. The original private release remains separate.

## Forged visuals
- Original Blender 4.3 Python-authored helmet model (GLB with 4 material batches, 7,860 triangles). Its geometry is attached to the existing player/knight head pivot at run time; if unavailable, the original procedural helmet remains.
- Hand-shaped armor and cloth across the player, four enemy archetypes, five bosses and NPCs, with additional knee and elbow bone pivots. Existing combat hit windows and neutral weapon socket preserved.
- Original sculpted eclipse rose and pointed stained-glass lancets, three-point HDR lighting balance, and tapered slash effects.
- Eight CC0 world meshes and the existing original texture/audio assets retained; restricted third-party actor pack excluded. See ASSET_LICENSE_MANIFEST.md.
- No paid asset or additional restricted license used.

## Development
npm ci
npm run lint
npm test
npm run build

Serve dist/ with a static HTTP server. The checked-in dist/ is a full Vite production rebuild. To recreate the original helmet:
`blender -b -t 2 --python tools/forge_helm.py -- public/assets/forged/oath-helm.glb`

Native CPU scene regression: node --import tsx scripts/scene-check.mjs /tmp/ashen-scenes. This renders the actual game engine and all five boss scenes; it is not a physical-GPU performance benchmark. WebGL2 remains supported; there is no claim of WebGPU or 60 FPS on all devices.

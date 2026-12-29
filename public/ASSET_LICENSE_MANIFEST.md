# ASHEN REALM — Asset License Manifest

## V6 Challenge Edition
The public edition excludes all Bento/Darkplates and Eightfold Archive actor meshes, textures and animations. These are retained only in the owner's original private build. Instead it uses the V6 project's original procedural player, NPC, enemy and boss rigs. The Forged edition upgrades the original actor rigs with hand-shaped radial lofts, beveled armor plates, sculpted boots and cloth, wrist/finger pieces, etched heraldry and original NPC details in src/game/forgedActors.ts. A new original Blender-authored closed sallet helmet is exported to public/assets/forged/oath-helm.glb by tools/forge_helm.py; all geometry is original, no purchased or extracted parts. No third-party character models were introduced; the existing original texture maps are reused. The public archive contains only eight CC0 Poly Haven scenery props: fir, statue, door, stone, fern, cliff, tree and hammer. Poly Haven PBR maps/HDR, original generated title artwork and original Last Vigil soundtrack remain. React, Three.js, fonts and other dependency notices are preserved. No private model archives, screenshots of restricted actors or asset cache are included. Credits: https://polyhaven.com/ and the bundled notices.

## Existing project assets and fallback systems

| Asset | Location | Source / License |
| --- | --- | --- |
| English Voice Acting Pack (16/16 MP3s) | `/public/assets/audio/voice/en/*.mp3` | Original dialogue synthesized via Gemini 3.8 TTS & mastered with `ffmpeg` |
| Hindi Voice Acting Pack (7/16 native MP3s) | `/public/assets/audio/voice/hi/*.mp3` | Original Hindi dialogue synthesized via Gemini 3.8 TTS & mastered with `ffmpeg` (remaining 9 secondary boss/ending lines display Hindi subtitles with English MP3 fallback due to free-tier 10/day TTS quota) |
| Voice Manifest & Timing Metadata | `/src/game/voiceManifest.ts` | Generated from `ffprobe`-measured durations of local MP3 files |
| Cobblestone PBR Albedo | `/src/assets/images/tex_stone_cobble_*.jpg` | Original generated image asset for this project |
| Ruined Masonry PBR Albedo | `/src/assets/images/tex_ruined_masonry_*.jpg` | Original generated image asset for this project |
| Ash Ground PBR Albedo | `/src/assets/images/tex_ash_ground_*.jpg` | Original generated image asset for this project |
| Hammered Plate Steel PBR Albedo | `/src/assets/images/tex_armor_steel_*.jpg` | Original generated image asset for this project |
| Mossy Gothic Stone Wall PBR Albedo | `/src/assets/images/tex_gothic_wall_*.jpg` | Original generated image asset for this project |
| Gnarled Oak Bark PBR Albedo | `/src/assets/images/tex_forest_bark_*.jpg` | Original generated image asset for this project |
| Woven Crimson Wool Cloth PBR Albedo | `/src/assets/images/tex_cloth_banner_*.jpg` | Original generated image asset for this project |
| Normal & Roughness Maps | Runtime offscreen canvas in `/src/game/textures.ts` | Procedural derivation from project albedo maps |
| Fallback characters, throne and shipwrecks | `/src/game/models.ts`, `/src/game/world.ts` | Original procedural Three.js geometry (incl. Lyra, Forgotten Blacksmith, Obsidian Throne, Abyssal shipwrecks, fallen knight relics) |
| GLSL Shaders (Sky, Lava, Ocean, Fire, Mist, Rays) | `/src/game/shaders.ts` | Original project GLSL code |
| Adaptive 5-Bus Score, Ambience & SFX | `/src/game/audio.ts` | Original Web Audio synthesis (master, ducked voice, orchestral score, biome ambience, SFX) |
| UE 5.4 C++ Project Scaffold | `/unreal/AshenRealm/` | Original project source code (Apache-2.0 compatible) |
| Fonts | Google Fonts (`Cinzel`, `Source Serif 4`, `JetBrains Mono`) | Open Font License (OFL) |

## Engine dependencies added in Forged physics pass
@dimforge/rapier3d-compat 0.21.0 (Apache-2.0), official WASM JS bindings. License included at /licenses/rapier3d-compat.txt. New urn geometry and debris are original; no third-party model data added.

## Public scenery LOD
The independently generated scenery-lod.bin stores only simplified triangle indices for the same eight CC0 Poly Haven meshes. tools/build_scenery_lod.mjs regenerates it and tools/scenery-lod-report.json reports the exact counts. Meshoptimizer is MIT licensed. The full original scenery archive remains unchanged.

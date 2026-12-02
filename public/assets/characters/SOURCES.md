# Character assets: sources and licences

## Body kit: KayKit "Character Pack: Adventurers 1.0" (Kay Lousberg)
- Source: https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0 (mirror of https://kaylousberg.itch.io/kaykit-adventurers)
- Licence: Creative Commons Zero (CC0 1.0), stated in the pack's LICENSE.txt: "free to use in personal, educational and commercial projects" (credit appreciated, not required).
- Used: Knight, Mage, Barbarian, Rogue, Rogue_Hooded GLBs (shared Rig_Medium skeleton + bundled animations).
- Quaternius Universal Animation Library / Ultimate Modular packs were NOT used (no direct download link reachable by curl).

## Derived files in this folder (generated, not hand-edited)
Produced by `node src/client/characters/tools/buildCast.mjs <KayKit .../Characters/gltf>`:
- knight.glb, knight_bare.glb, mage.glb, mage_bare.glb, barbarian.glb, barbarian_bare.glb, rogue.glb, rogue_hooded.glb:
  six skinned body parts (+ optional hat/helmet) merged into ONE skinned primitive each; weapons, shields, capes and animations stripped.
- anims.glb: Knight rig with 27 selected animations (Idle, Walking_A/B, Running_A/B, Interact, Use_Item, Hit_A/B, Dodge_*, Sit_Floor_*, Death_*, Cheer, ...).
- Per-character colours are NOT in the files: the palette texture is remapped at runtime (characterFactory.ts) per cast member.

## Procedural (code, no external asset)
Glasses, cap, headband, bow tie and hair bun accessories, name-tag canvas, team marker chevrons, floor glow ring.

## Fonts
Tag text uses `Jua` / `Black Han Sans` when the UI layer has loaded them (OFL, owned by UI), then falls back to system Hangul-capable fonts.

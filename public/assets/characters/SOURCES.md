# Character assets: sources and licences (all CC0)

- **Quaternius "Universal Base Characters" [Standard/free]** (male + female base bodies, 5-6 hairstyles + beard). Page https://quaternius.itch.io/universal-base-characters shows "Asset license: Creative Commons Zero v1.0 Universal"; the pack's License_Standard.txt states CC0 1.0. Used: Superhero_Male/Female (Godot-UE glTF), Hair_Buns/Long/SimpleParted/Buzzed/BuzzedFemale/Beard.
- **Quaternius "Universal Animation Library" 1 and 2 [Standard/free]**. Itch pages list "Creative Commons Zero v1" and each zip's License.txt states CC0 1.0. Used clips: Idle_Loop, Jog_Fwd_Loop, Sprint_Loop, Interact, PickUp_Table, Hit_Chest, Hit_Head, Roll, Sitting_Enter, Sitting_Idle_Loop (UAL1); Walk_Carry_Loop, Idle_Rail_Loop (UAL2).
- Build: `node tools/buildCast2.mjs <UBC dir> <UAL1 dir> <UAL2 dir>` (textures to WebP 1024/512, meshes uncompressed so garment generation sees metric vertices, anims meshopt).
- Outfits (hoodie/tee/pants/shorts/sneakers), accessories (cap, headband, glasses), name tag and carried items are generated in code, no external asset.
- The earlier KayKit Adventurers files were removed.

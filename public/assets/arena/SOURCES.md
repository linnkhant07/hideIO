# Arena assets

The department-store arena ships **no external models or images**. Everything is generated at runtime in
`src/client/render/arena.ts` and `src/client/render/textures.ts`:

- geometry: boxes/cylinders/low-poly ellipsoids merged per material (kit-bashed procedurally),
- textures: canvas-drawn floor tiles, wainscot walls, ceiling tiles, awning stripes, shop-window scenes, floor medallion,
  neon sign atlas (Hangul + Latin text drawn with the page's UI fonts when present, else system fonts).

| Item | Source | License |
|---|---|---|
| All meshes and textures | Procedural, written for this project | Project code |

External CC0 packs (Kenney, Quaternius, ambientCG) were evaluated but not needed; if any are added later, list each file here with URL and license.
No GLB files exist under `public/assets/arena/` yet, so `tools/optimize-assets.mjs` currently finds nothing to process.

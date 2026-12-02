# Environment assets

| File | Source | License |
|---|---|---|
| `colorful_studio_512.hdr` | Poly Haven "Colorful Studio" HDRI, 1k `.hdr` from https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/colorful_studio_1k.hdr (page: https://polyhaven.com/a/colorful_studio) | CC0 1.0 |

Modification: the 1024x512 original (1.67 MB, over the 1.5 MB budget) was box-filtered down 2x to 512x256 and re-encoded as Radiance RGBE (RLE), 0.42 MB. It is only used for diffuse/specular IBL through PMREMGenerator (`src/client/render/environment.ts`, intensity 0.5); it is never shown as a background. If the file is missing, `environment.ts` falls back to three's `RoomEnvironment`.

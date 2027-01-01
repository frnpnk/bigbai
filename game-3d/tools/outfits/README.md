# Outfit build scripts

Run with Blender 4.2 from the game-3d directory. Arguments follow `--`.
Most scripts document their arguments in the first few lines.

1. Generate full-body source meshes with `fullbody_build.py` (output: `/workspace/outfits/regen`).
   `build_cast_realistic_regen.py` is the corresponding realistic cast regeneration script.
2. `build_outfits.py -- <ps1|realistic> <housemate>` builds body_fill and the additional garments.
3. `inflate.py -- <in.blend> <extra> <out.blend>` and `fix_garments.py -- <in.blend> <out.blend>`
   smooth and separate the initial garment layers.
4. `decimate_outfits.py -- <style> <housemate> <in_dir> <out_dir> <fill_tris> <garment_tris> [inflate]`
   reduces the added meshes and transfers shape keys and skin weights.
   PS1 uses 1000 triangles for body_fill and 320 per garment; Realistic uses about 2200 and 700.
   PS1 added meshes remain smooth-shaded to avoid splitting exported vertices.
5. `flatten_fill.py -- <in.blend> <out.blend>` smooths body_fill.
   `cover_chest.py -- <in.blend> <out.blend>` adds a smoothed chest surface.
6. `finish_outfits.py -- <housemate> <in.blend> <out.blend> [top_out] [bot_in]`
   separates overlapping layers and applies the underwear and swimwear colours.
   `offset_layers.py` is the earlier layer-offset utility.
7. Sora only, both styles:
   - `fix_sora_coverage.py -- <in.blend> <out.blend>`
   - `inflate_shoulders.py -- <in.blend> <out.blend> 0.024`
   - `inflate_uw_shoulders.py -- <in.blend> <out.blend> 0.02`
8. `../export_glb.py --in-dir <dir> --out-dir public/models/<style>` exports the models.
9. `../bake_outfit_coverage.py -- <in_dir> <out_dir> [ids...]` adds per-outfit coverage masks
   to body and body_fill. This must be the final step after exporting.

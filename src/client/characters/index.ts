import * as THREE from "three";
import type { AnimState, CharacterApi, PlayerView, RenderApi } from "../api";
import { CharacterAnimator, measureLocomotion, type Locomotion } from "./animator";
import { createCharacterRig, loadCastAssets, pickLook, type CastAssets, type CharacterRig } from "./characterFactory";
import { DroppedTag } from "./droppedTag";
import { Nameplate } from "./nameplate";
import { getSettings } from "../ui/settings";
import { createTagTexture, FlutterTag, makeTagMaterial, TagMesh } from "./tagMesh";

interface Entry {
  rig: CharacterRig;
  anim: CharacterAnimator;
  tex: THREE.CanvasTexture;
  tagMat: THREE.MeshBasicMaterial;
  tag: TagMesh | null;
  tagType: PlayerView["tagType"];
  plate: Nameplate | null;
  plateTeam: number;
  hidden: boolean;
  px: number; pz: number; vLat: number; vFwd: number; // previous position + smoothed local-frame velocity (dodge direction)
  view: PlayerView;
  seenAt: number;
}

export type CharactersModule = CharacterApi & { ready: Promise<void>; stats(): { characters: number; drawCalls: number; loco: Locomotion | null } };

export function createCharacters(render: RenderApi): CharactersModule {
  const scene = render.scene;
  const group = new THREE.Group();
  group.name = "characters";
  scene.add(group);
  const entries = new Map<string, Entry>();
  const dropped = new Map<string, DroppedTag>();
  const flutters: FlutterTag[] = [];
  const hiddenIds = new Set<string>();
  const taken = new Set<string>();
  let assets: CastAssets | null = null;
  let loco: Locomotion | null = null;
  let order = 0;
  let frame = 0;

  const base = (import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? "/";
  const ready = loadCastAssets(base).then((a) => {
    assets = a;
    const probe = createCharacterRig(a, pickLook(0, "", new Set()));
    loco = measureLocomotion(probe.skeletonRoot, a.scale * probe.look.height, a.clips);
    probe.dispose();
  });
  void ready.catch((e) => console.error("[characters] asset load failed", e));

  const applyHidden = (e: Entry) => {
    // hidden = colour-less material: invisible in first person but the mesh still casts its shadow
    e.rig.body.material = e.hidden ? e.rig.shadowOnly : e.rig.bodyMaterial;
    if (e.rig.accessory) e.rig.accessory.material = e.hidden ? e.rig.shadowOnly : (e.rig.accessory.userData.mat as THREE.Material);
    if (e.tag) e.tag.mesh.visible = !e.hidden;
    if (e.plate) e.plate.group.visible = !e.hidden;
  };

  const create = (p: PlayerView): Entry | null => {
    if (!assets || !loco) return null;
    const look = pickLook(order++, p.name, taken);
    taken.add(look.key);
    const rig = createCharacterRig(assets, look);
    const anim = new CharacterAnimator(rig.skeletonRoot, rig.model, assets.clips, loco, p.alive ? p.anim : "out");
    const tex = createTagTexture(p.name, p.tagType);
    const e: Entry = { rig, anim, tex, tagMat: makeTagMaterial(tex), tag: null, tagType: p.tagType, plate: null, plateTeam: -1, hidden: hiddenIds.has(p.id), px: p.x, pz: p.z, vLat: 0, vFwd: 0, view: p, seenAt: frame };
    group.add(rig.root);
    if (e.hidden) applyHidden(e);
    entries.set(p.id, e);
    return e;
  };

  const destroy = (id: string, e: Entry) => {
    taken.delete(e.rig.look.key);
    e.rig.root.removeFromParent();
    e.anim.dispose();
    e.tag?.dispose();
    e.plate?.dispose();
    e.tagMat.dispose();
    e.tex.dispose();
    e.rig.dispose();
    entries.delete(id);
  };

  const sync: CharacterApi["sync"] = (players, dt) => {
    frame++;
    // flutters + dropped always tick
    for (let i = flutters.length - 1; i >= 0; i--) {
      if (!flutters[i].update(dt)) { flutters[i].dispose(); flutters.splice(i, 1); }
    }
    for (const d of dropped.values()) d.update(dt);
    if (!assets || !loco) return;

    let me: PlayerView | undefined;
    for (let i = 0; i < players.length; i++) if (players[i].isMe) { me = players[i]; break; }
    let allyIdx = 0;
    for (const p of players) {
      let e = entries.get(p.id);
      if (!e) {
        e = create(p) ?? undefined;
        if (!e) continue;
      }
      e.seenAt = frame;
      e.view = p;
      const r = e.rig;
      r.root.position.set(p.x, 0, p.z);
      r.root.rotation.y = p.yaw;
      // movement direction in the character's frame (forward = -Z at yaw 0, right = +X): picks left/right dodge clip
      if (dt > 0) {
        const vx = (p.x - e.px) / dt, vz = (p.z - e.pz) / dt;
        const s = Math.sin(p.yaw), c = Math.cos(p.yaw);
        const lat = vx * c - vz * s, fwd = -vx * s - vz * c;
        const k = Math.min(1, dt * 12);
        e.vLat += (lat - e.vLat) * k; e.vFwd += (fwd - e.vFwd) * k;
      }
      e.px = p.x; e.pz = p.z;
      e.anim.update(dt, p.alive ? p.anim : "out", p.speed, e.vLat, e.vFwd);

      // protected: soft pulse (steady glow when the reduce-flashes setting is on; 3.3 Hz flicker is a WCAG risk)
      const pr = p.protectedT > 0 ? (getSettings().reduceFlashes ? 0.3 : 0.25 + 0.2 * Math.sin(frame * 0.35)) : 0;
      r.bodyMaterial.emissive.setRGB(pr, pr, pr * 0.8);

      // tag
      if (p.tagType !== e.tagType) {
        e.tagType = p.tagType;
        e.tex.dispose();
        const nt = createTagTexture(p.name, p.tagType);
        e.tex = nt;
        e.tagMat.map = nt;
        e.tagMat.needsUpdate = true;
      }
      if (p.tagOn) {
        if (!e.tag) {
          e.tag = new TagMesh(e.tagMat);
          r.tagAnchor.add(e.tag.mesh);
          e.tag.mesh.visible = !e.hidden;
        }
        e.tag.setTear(p.tagTear);
      } else if (e.tag) {
        if (!e.hidden) flutters.push(new FlutterTag(e.tag, scene, frame));
        else e.tag.dispose();
        e.tag = null;
      }

      // team marker for allies only
      const ally = !!me && !p.isMe && me.team !== 0 && p.team === me.team && p.alive;
      if (ally && (!e.plate || e.plateTeam !== p.team)) {
        e.plate?.dispose();
        e.plate = new Nameplate(p.team);
        e.plateTeam = p.team;
        r.root.add(e.plate.group);
        e.plate.group.visible = !e.hidden;
      } else if (!ally && e.plate) {
        e.plate.dispose();
        e.plate = null;
      }
      if (e.plate) {
        e.plate.setThroughWalls(allyIdx++ < 5); // keeps 10 characters <= 40 draw calls even if everyone is an ally
        e.plate.update(dt, 1.78 * r.look.height);
      }

      // revive: owner is back -> drop the floor tag
      if (p.alive && p.tagOn && dropped.has(p.id)) { dropped.get(p.id)?.dispose(); dropped.delete(p.id); }
    }
    for (const [id, e] of entries) {
      if (e.seenAt !== frame) {
        destroy(id, e);
        const d = dropped.get(id);
        if (d) { d.dispose(); dropped.delete(id); }
      }
    }
  };

  return {
    ready,
    sync,
    playOneShot(id: string, anim: AnimState) {
      entries.get(id)?.anim.playOneShot(anim);
    },
    setHidden(id: string, hidden: boolean) {
      if (hidden) hiddenIds.add(id); else hiddenIds.delete(id);
      const e = entries.get(id);
      if (e) { e.hidden = hidden; applyHidden(e); }
    },
    spawnDroppedTag(owner: string, x: number, z: number) {
      dropped.get(owner)?.dispose();
      const e = entries.get(owner);
      const d = e ? new DroppedTag(owner, e.tex, x, z) : new DroppedTag(owner, createTagTexture(owner, "normal"), x, z, true);
      scene.add(d.group);
      dropped.set(owner, d);
    },
    stats() {
      return { characters: entries.size, drawCalls: [...entries.values()].reduce((n, e) => n + 1 + (e.rig.accessory ? 1 : 0) + (e.tag ? 1 : 0), 0), loco };
    },
  };
}

import * as THREE from "three";
import type { AnimState, CharacterApi, PlayerView, RenderApi } from "../api";
import { floorY, type FloorId } from "../../shared/level/types";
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
  carryMesh: THREE.Mesh | null;
  carryKey: string;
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
    e.rig.meshes.forEach((m, i) => { m.material = e.hidden ? e.rig.shadowOnly : e.rig.materials[i]; });
    if (e.carryMesh) e.carryMesh.visible = !e.hidden;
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
    const e: Entry = { rig, anim, tex, tagMat: makeTagMaterial(tex), tag: null, tagType: p.tagType, plate: null, plateTeam: -1, hidden: hiddenIds.has(p.id), px: p.x, pz: p.z, vLat: 0, vFwd: 0, view: p, seenAt: frame, carryMesh: null, carryKey: "" };
    group.add(rig.root);
    if (e.hidden) applyHidden(e);
    entries.set(p.id, e);
    return e;
  };

  const destroy = (id: string, e: Entry) => {
    taken.delete(e.rig.look.key);
    e.rig.root.removeFromParent();
    e.anim.dispose();
    e.carryMesh?.geometry.dispose(); (e.carryMesh?.material as THREE.Material | undefined)?.dispose();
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
      r.root.position.set(p.x, p.y ?? 0, p.z);
      // hide bodies on floors that are not rendered (the level only draws the floors session asked for)
      const vf = (render as unknown as { visibleFloors?: readonly FloorId[] }).visibleFloors;
      r.root.visible = !vf || vf.length === 0 || vf.some((f) => Math.abs((p.y ?? 0) - floorY(f)) < 5.2);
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
      e.anim.update(dt, p.alive ? (p.interacting && p.anim === "idle" ? "interact" : p.anim) : "out", p.speed, e.vLat, e.vFwd);

      // protected: soft pulse (steady glow when the reduce-flashes setting is on; 3.3 Hz flicker is a WCAG risk)
      const pr = p.protectedT > 0 ? (getSettings().reduceFlashes ? 0.3 : 0.25 + 0.2 * Math.sin(frame * 0.35)) : 0;
      for (const m of r.materials) m.emissive.setRGB(pr, pr, pr * 0.8);

      // carried item in the right hand (visible to catchers)
      const ck = p.carry ? `${p.carry}:${p.carryColour}` : "";
      if (ck !== e.carryKey) {
        e.carryKey = ck;
        if (e.carryMesh) { e.carryMesh.removeFromParent(); (e.carryMesh.material as THREE.Material).dispose(); e.carryMesh.geometry.dispose(); e.carryMesh = null; }
        if (p.carry) {
          const geo = p.carry === "ball" ? new THREE.SphereGeometry(0.13, 14, 10) : p.carry === "crate" ? new THREE.BoxGeometry(0.34, 0.26, 0.3) : new THREE.BoxGeometry(0.1, 0.03, 0.05);
          const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: p.carryColour, roughness: 0.4, emissive: p.carryColour, emissiveIntensity: 0.2 }));
          mesh.castShadow = true;
          // rig units: the hand bone lives in the unscaled rig, so offsets are divided by the model scale
          const k = 1 / (assets.scale * r.look.height);
          mesh.scale.setScalar(k); mesh.position.set(0, 0.07 * k, 0.1 * k);
          r.handR.add(mesh); e.carryMesh = mesh;
        }
        if (e.carryMesh) e.carryMesh.visible = !e.hidden;
      }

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
      return { characters: entries.size, drawCalls: [...entries.values()].reduce((n, e) => n + 1 + e.rig.meshes.length + (e.tag ? 1 : 0), 0), loco };
    },
  };
}

/**
 * "Rig": YAML parça kimliği → 3D nesne eşlemesi. Eşleştirme yalnızca node adıyla yapılır.
 * Eksik parçalar yer tutucu kutuyla temsil edilir.
 */
import * as THREE from "three";

import type { PartOut } from "../api/types";
import { removalOffset } from "../lib/playback";
import { checkModelNodes, type ModelCheck } from "../lib/validate";

export interface RigPart {
  id: string;
  object: THREE.Object3D;
  base: THREE.Vector3;
  offset: THREE.Vector3;
  materials: THREE.MeshStandardMaterial[];
  placeholder: boolean;
}

export interface Rig {
  parts: Map<string, RigPart>;
  check: ModelCheck;
  /** Sahneye eklenecek kök (GLB sahnesi ve/veya yer tutucular). */
  root: THREE.Group;
}

interface MaterialDefaults {
  emissive: THREE.Color;
  emissiveIntensity: number;
  opacity: number;
  transparent: boolean;
}
const defaults = new WeakMap<THREE.MeshStandardMaterial, MaterialDefaults>();

/** Parçanın kendi mesh'leri (alt parçalar — ör. kapak_tasiyici altındaki kapak — hariç). */
function ownMeshes(object: THREE.Object3D, partIds: Set<string>): THREE.Mesh[] {
  const meshes: THREE.Mesh[] = [];
  // GLTFLoader çok malzemeli bir node'u aynı adlı alt mesh'lere böler; onlar parçanın kendisidir.
  const walk = (o: THREE.Object3D, root: boolean) => {
    if (!root && partIds.has(o.name) && o.name !== object.name) return;
    if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
    o.children.forEach((c) => walk(c, false));
  };
  walk(object, true);
  return meshes;
}

/** Vurgu parça başına olsun diye malzemeler kopyalanır (GLB'de malzemeler paylaşımlı). */
function ownMaterials(meshes: THREE.Mesh[]): THREE.MeshStandardMaterial[] {
  const result: THREE.MeshStandardMaterial[] = [];
  for (const mesh of meshes) {
    const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const cloned = list.map((m) => {
      const source = m as THREE.MeshStandardMaterial;
      const copy = source.clone();
      // Kaynak daha önce kopyalanıp vurgulanmışsa, ilk kaydedilen (vurgusuz) değerler esas alınır.
      const original = defaults.get(source) ?? {
        emissive: source.emissive.clone(),
        emissiveIntensity: source.emissiveIntensity,
        opacity: source.opacity,
        transparent: source.transparent,
      };
      defaults.set(copy, original);
      copy.emissive.copy(original.emissive);
      copy.emissiveIntensity = original.emissiveIntensity;
      copy.opacity = original.opacity;
      copy.transparent = original.transparent;
      result.push(copy);
      return copy;
    });
    mesh.material = Array.isArray(mesh.material) ? cloned : (cloned[0] as THREE.Material);
  }
  return result;
}

function placeholderBox(id: string, size: number, tint: string): THREE.Mesh {
  const material = new THREE.MeshStandardMaterial({
    color: tint,
    roughness: 0.6,
    metalness: 0.1,
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size, size, size), material);
  mesh.name = id;
  return mesh;
}

/**
 * GLB sahnesinden (veya null ise yalnızca kutulardan) rig kurar. Eksikler konsola yazılır.
 */
export function buildRig(
  scene: THREE.Object3D | null,
  parts: PartOut[],
  placeholderTint: string,
): Rig {
  const root = new THREE.Group();
  const ids = parts.map((p) => p.id);
  const names: string[] = [];
  scene?.traverse((o) => {
    if (o.name) names.push(o.name);
  });
  const check = checkModelNodes(ids, names);
  if (check.missing.length > 0) {
    console.warn(
      `[model] GLB'de eksik parça(lar): ${check.missing.join(", ")} — yer tutucu kutuyla gösteriliyor.`,
    );
  }
  if (scene) root.add(scene);

  const idSet = new Set(ids);
  const rigParts = new Map<string, RigPart>();
  const missing = parts.filter((p) => check.missing.includes(p.id));
  missing.forEach((part, i) => {
    const box = placeholderBox(part.id, part.body ? 0.08 : 0.035, placeholderTint);
    // Kutular modelin üstünde bir sıra halinde dizilir.
    const spacing = 0.07;
    box.position.set((i - (missing.length - 1) / 2) * spacing, scene ? 0.18 : 0, 0);
    root.add(box);
  });

  for (const part of parts) {
    const object = root.getObjectByName(part.id);
    if (!object) continue;
    const [x, y, z] = removalOffset(part);
    rigParts.set(part.id, {
      id: part.id,
      object,
      base: object.position.clone(),
      offset: new THREE.Vector3(x, y, z),
      materials: ownMaterials(ownMeshes(object, idSet)),
      placeholder: check.missing.includes(part.id),
    });
  }
  return { parts: rigParts, check, root };
}

export type Highlight = "active" | "ghost";

/** Aktif parça vurgusu (kehribar) ve ihlal hayaleti (yarı saydam, kırmızı). */
export function applyHighlights(
  rig: Rig,
  highlights: Map<string, Highlight>,
  colors: { highlight: string; danger: string },
): void {
  const accent = new THREE.Color(colors.highlight);
  const danger = new THREE.Color(colors.danger);
  for (const part of rig.parts.values()) {
    const mode = highlights.get(part.id);
    for (const m of part.materials) {
      const d = defaults.get(m);
      if (!d) continue;
      if (mode === "active") {
        m.emissive.copy(accent);
        m.emissiveIntensity = 0.45;
        m.transparent = d.transparent;
        m.opacity = d.opacity;
      } else if (mode === "ghost") {
        m.emissive.copy(danger);
        m.emissiveIntensity = 0.5;
        m.transparent = true;
        m.opacity = 0.35;
      } else {
        m.emissive.copy(d.emissive);
        m.emissiveIntensity = d.emissiveIntensity;
        m.transparent = d.transparent;
        m.opacity = d.opacity;
      }
      m.needsUpdate = true;
    }
  }
}

/** Sökülme oranlarına göre konumlar: taban + öteleme × oran (yerel uzayda). */
export function applyFactors(rig: Rig, factors: Map<string, number>): void {
  for (const part of rig.parts.values()) {
    const f = factors.get(part.id) ?? 0;
    part.object.position.copy(part.base).addScaledVector(part.offset, f);
  }
}

/** Bir nesneden yukarı çıkarak ait olduğu parçayı bulur (hover için). */
export function partOf(rig: Rig, object: THREE.Object3D | null): RigPart | null {
  let o: THREE.Object3D | null = object;
  while (o) {
    const part = rig.parts.get(o.name);
    if (part && part.object === o) return part;
    o = o.parent;
  }
  return null;
}

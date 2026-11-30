/**
 * 3D sahne: model sahnenin yıldızıdır. Işıklar ve ortam yansımaları yerelde üretilir
 * (Lightformer); CDN'den HDR, font veya model yüklenmez.
 */
import {
  ContactShadows,
  Environment,
  Html,
  Lightformer,
  OrbitControls,
  useGLTF,
} from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import gsap from "gsap";
import * as THREE from "three";
import { Component, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { DRACO_URL, MODEL_URL } from "../api/client";
import type { HingeOut, PartOut } from "../api/types";
import { activePenalties, partFactors, SEEK_EPSILON, stepAt, type Plan } from "../lib/playback";
import { useAppStore } from "../store/appStore";
import { usePlaybackStore } from "../store/playbackStore";
import { layout, motion, palette } from "../ui/tokens";
import { useReducedMotion } from "../ui/useReducedMotion";
import { DRIFT_PER_SECOND, followFactor, shotDirection, shotDistance, shotFor } from "./cinematic";
import { applyFactors, applyHighlights, buildRig, partOf, type Highlight, type Rig } from "./rig";

interface StageProps {
  parts: PartOut[];
  hinges: HingeOut[];
  partNames: Record<string, string>;
  plan: Plan | null;
  modelFileAvailable: boolean;
  onRig: (rig: Rig) => void;
}

export function Stage({ parts, hinges, partNames, plan, modelFileAvailable, onRig }: StageProps) {
  const shadows = useAppStore((s) => s.shadows);
  const [rig, setRig] = useState<Rig | null>(null);
  const hover = useStableHover();

  const handleRig = (r: Rig) => {
    setRig(r);
    onRig(r);
  };

  usePlaybackDriver(rig, plan);
  useHighlightSync(rig, plan, palette.highlight, palette.danger);

  // Bütün sahne bileşenleri aynı parça listesiyle; liste değişirse (include_body) yeniden kurulur.
  const partsKey = parts.map((p) => p.id).join(",");

  return (
    <Canvas
      camera={{ position: [0.2, 0.18, 1.55], fov: 35, near: 0.01, far: 20 }}
      dpr={[1, 2]}
      gl={{ antialias: true }}
      aria-label="HK417A1 3D modeli"
    >
      <color attach="background" args={[palette.stage]} />
      <ambientLight intensity={0.25} />
      <directionalLight position={[1.5, 2, 2]} intensity={1.4} />
      <directionalLight position={[-2, 1, -1.5]} intensity={0.5} />
      <Environment resolution={128}>
        <Lightformer form="rect" intensity={2.2} position={[0, 2, 1.5]} scale={[4, 1, 1]} />
        <Lightformer form="rect" intensity={1.2} position={[-3, 0.5, -1]} scale={[2, 2, 1]} />
        <Lightformer form="rect" intensity={0.8} position={[3, 0.3, 1]} scale={[2, 1.5, 1]} />
      </Environment>

      <Suspense fallback={null}>
        {modelFileAvailable ? (
          <ModelBoundary
            key={partsKey}
            fallback={
              <WeaponRig
                scene={null}
                parts={parts}
                hinges={hinges}
                tint={palette.placeholder}
                onRig={handleRig}
              />
            }
          >
            <GlbWeapon parts={parts} hinges={hinges} tint={palette.placeholder} onRig={handleRig} />
          </ModelBoundary>
        ) : (
          <WeaponRig
            key={partsKey}
            scene={null}
            parts={parts}
            hinges={hinges}
            tint={palette.placeholder}
            onRig={handleRig}
          />
        )}
      </Suspense>

      {rig && (
        <group
          onPointerMove={(e) => {
            e.stopPropagation();
            hover.point(partOf(rig, e.object)?.id ?? null);
          }}
          onPointerLeave={() => hover.point(null)}
        >
          <primitive object={rig.root} />
        </group>
      )}

      {rig && hover.shown && (
        <HoverLabel rig={rig} id={hover.shown} name={partNames[hover.shown] ?? hover.shown} />
      )}

      {shadows && (
        <ContactShadows
          position={[0, -0.42, 0]}
          opacity={0.55}
          scale={2.6}
          blur={2.4}
          far={0.7}
          resolution={512}
        />
      )}
      <OrbitControls
        makeDefault
        enableDamping
        minDistance={0.35}
        maxDistance={3}
        target={FRAME_TARGET}
      />
      <CameraFit />
      <CinematicCamera rig={rig} plan={plan} />
    </Canvas>
  );
}

/** Patlatılmış görünümün kaplayabileceği alan (m): parçalar bunun dışına çıkmaz. */
const FRAME_HALF_WIDTH = 0.7;
const FRAME_HALF_HEIGHT = 0.42;
const FRAME_TARGET: [number, number, number] = [0, -0.02, 0];
const VIEW_DIRECTION = new THREE.Vector3(0.13, 0.12, 1).normalize();

interface Pose {
  position: THREE.Vector3;
  target: THREE.Vector3;
}

/**
 * Patlatılmış görünümün tamamını gösteren başlangıç pozu. Sunum modunda sağdaki panelin
 * kapladığı yer hariç tutulur: kadraj daralır, görüntü merkezi boş alanın ortasına kayar.
 */
function homePose(
  camera: THREE.PerspectiveCamera,
  width: number,
  height: number,
  presentation: boolean,
): Pose {
  const rail = presentation ? layout.railWidth + layout.railInset : 0;
  const free = Math.max(width - rail, 1);
  const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const aspect = free / height;
  const distance = Math.max(FRAME_HALF_HEIGHT / tan, FRAME_HALF_WIDTH / (tan * aspect)) * 1.05;
  const target = new THREE.Vector3(...FRAME_TARGET);
  return { position: VIEW_DIRECTION.clone().multiplyScalar(distance).add(target), target };
}

/**
 * Görüntüyü yatayda kaydırır (film ofseti): sunum modunda görüntü merkezi, sağdaki panelin
 * dışında kalan boş alanın ortasına gelir. Kameranın en-boy oranına dokunmaz.
 */
function applyViewShift(
  camera: THREE.PerspectiveCamera,
  width: number,
  presentation: boolean,
): void {
  const shiftPx = presentation ? (layout.railWidth + layout.railInset) / 2 : 0;
  const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  camera.filmOffset =
    width > 0 ? (shiftPx / width) * 2 * tan * camera.aspect * camera.getFilmWidth() : 0;
  camera.updateProjectionMatrix();
}

/**
 * Tuval boyutu veya sunum modu değişince kamerayı, patlatılmış görünüm tam sığacak en yakın
 * mesafeye alır. Kullanıcının döndürdüğü açıyı yalnızca bu durumlarda sıfırlar.
 */
function CameraFit() {
  const camera = useThree((s) => s.camera);
  const width = useThree((s) => s.size.width);
  const height = useThree((s) => s.size.height);
  const presentation = useAppStore((s) => s.presentation);
  useEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera) || height === 0) return;
    applyViewShift(camera, width, presentation);
    const pose = homePose(camera, width, height, presentation);
    camera.position.copy(pose.position);
    camera.lookAt(pose.target);
  }, [camera, width, height, presentation]);
  return null;
}

type CinemaMode = "idle" | "follow" | "home";

/** drei OrbitControls'un burada kullanılan kısmı (yalnızca `enabled` iken kendini günceller). */
interface OrbitControlsImpl {
  enabled: boolean;
  target: THREE.Vector3;
}

/**
 * Sinematik kamera (sunum modu + "Sinematik" açıkken, oynarken): her adımda kamera sökülen
 * parçayı (ve onun açtığı menteşeyi) kendi açısından çerçeveler, adım boyunca yavaşça döner ve
 * parçayı yumuşakça takip eder. Sıra bitince ya da kapatılınca geniş plana döner. Duraklatınca
 * kontrol kullanıcıya geçer. Hareket azaltma açıksa kayma yerine kesme geçişler kullanılır.
 */
function CinematicCamera({ rig, plan }: { rig: Rig | null; plan: Plan | null }) {
  const presentation = useAppStore((s) => s.presentation);
  const cinematic = usePlaybackStore((s) => s.cinematic);
  const reduced = useReducedMotion();
  const get = useThree((s) => s.get);
  const state = useRef({ mode: "idle" as CinemaMode, step: -1, stepStart: 0 });
  const scratch = useMemo(
    () => ({
      box: new THREE.Box3(),
      sphere: new THREE.Sphere(),
      position: new THREE.Vector3(),
      direction: new THREE.Vector3(),
    }),
    [],
  );

  useFrame(({ camera, clock, size, controls: raw }, dt) => {
    const controls = raw as unknown as OrbitControlsImpl | null;
    if (!controls || !(camera instanceof THREE.PerspectiveCamera)) return;
    const s = state.current;
    const playback = usePlaybackStore.getState();
    const active = presentation && cinematic && rig !== null && plan !== null;
    const step = plan?.steps[playback.stepIndex];

    if (active && playback.playing && step && !playback.finished) {
      s.mode = "follow";
    } else if (s.mode === "follow") {
      // Sıra bitti ya da sinematik kapandı: geniş plana dön. Duraklatıldıysa kontrol kullanıcıda.
      s.mode = active && !playback.finished && playback.playing === false && step ? "idle" : "home";
    }
    controls.enabled = s.mode === "idle";
    if (s.mode === "idle") return;

    let cut = false;
    if (s.mode === "follow" && step && rig) {
      if (s.step !== step.index) {
        s.step = step.index;
        s.stepStart = clock.elapsedTime;
        cut = reduced;
      }
      // Çerçevelenecek nesneler: parça (çocuklarıyla) ve bu adımda dönen/ayrılan gövde kısmı.
      scratch.box.makeEmpty();
      const part = rig.parts.get(step.part);
      if (part) scratch.box.expandByObject(part.object);
      for (const hinge of rig.hinges) {
        if (hinge.opensWith === step.part || hinge.detachesWith === step.part) {
          scratch.box.expandByObject(hinge.object);
        }
      }
      if (scratch.box.isEmpty()) return;
      scratch.box.getBoundingSphere(scratch.sphere);
      const drift = reduced ? 0 : (clock.elapsedTime - s.stepStart) * DRIFT_PER_SECOND;
      const [x, y, z] = shotDirection(shotFor(step.index), drift);
      scratch.direction.set(x, y, z);
      scratch.position
        .copy(scratch.direction)
        .multiplyScalar(shotDistance(scratch.sphere.radius, camera.fov))
        .add(scratch.sphere.center);
      moveCamera(
        camera,
        controls,
        scratch.position,
        scratch.sphere.center,
        cut ? 1 : followFactor(dt),
      );
      return;
    }

    // Geniş plana dönüş.
    s.step = -1;
    const home = homePose(camera, size.width, size.height, presentation);
    const k = reduced ? 1 : followFactor(dt, 1.6);
    moveCamera(camera, controls, home.position, home.target, k);
    if (camera.position.distanceTo(home.position) < 0.002) {
      s.mode = "idle";
      controls.enabled = true;
    }
  });

  // Bileşen kalkarsa kontrol kullanıcıya geri verilir.
  useEffect(
    () => () => {
      const controls = get().controls as unknown as OrbitControlsImpl | null;
      if (controls) controls.enabled = true;
    },
    [get],
  );
  return null;
}

function moveCamera(
  camera: THREE.PerspectiveCamera,
  controls: OrbitControlsImpl,
  position: THREE.Vector3,
  target: THREE.Vector3,
  k: number,
): void {
  camera.position.lerp(position, k);
  controls.target.lerp(target, k);
  camera.lookAt(controls.target);
}

function GlbWeapon({
  parts,
  hinges,
  tint,
  onRig,
}: {
  parts: PartOut[];
  hinges: HingeOut[];
  tint: string;
  onRig: (rig: Rig) => void;
}) {
  const { scene } = useGLTF(MODEL_URL, DRACO_URL);
  return <WeaponRig scene={scene} parts={parts} hinges={hinges} tint={tint} onRig={onRig} />;
}

function WeaponRig({
  scene,
  parts,
  hinges,
  tint,
  onRig,
}: {
  scene: THREE.Object3D | null;
  parts: PartOut[];
  hinges: HingeOut[];
  tint: string;
  onRig: (rig: Rig) => void;
}) {
  const built = useRef(false);
  useEffect(() => {
    if (built.current) return;
    built.current = true;
    onRig(buildRig(scene, parts, hinges, tint));
  }, [scene, parts, hinges, tint, onRig]);
  return null;
}

/**
 * Parça etiketi titremesin diye üzerine gelme kısa bir gecikmeyle uygulanır: fare aynı parçanın
 * alt yüzeyleri arasında gezinirken ya da modelin üstünden hızla geçerken etiket yanıp sönmez.
 */
function useStableHover(): { shown: string | null; point: (id: string | null) => void } {
  const [shown, setShown] = useState<string | null>(null);
  const shownRef = useRef<string | null>(null);
  const pending = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const point = (id: string | null) => {
    if (id === pending.current) return;
    pending.current = id;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (id === shownRef.current) return; // aynı parçaya geri dönüldü: etiket zaten açık
    timer.current = setTimeout(
      () => {
        shownRef.current = id;
        setShown(id);
      },
      id === null ? motion.hoverOutMs : motion.hoverInMs,
    );
  };
  return { shown, point };
}

/** GLB yüklenemezse uygulama çökmez; kutularla devam eder. */
class ModelBoundary extends Component<
  { children: ReactNode; fallback: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.warn("[model] GLB yüklenemedi; parçalar kutu olarak gösteriliyor.", error);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function HoverLabel({ rig, id, name }: { rig: Rig; id: string; name: string }) {
  const part = rig.parts.get(id);
  if (!part) return null;
  const world = part.object.getWorldPosition(new THREE.Vector3());
  return (
    <Html position={world} center zIndexRange={[20, 0]} pointerEvents="none">
      <div className="pointer-events-none -translate-y-8 rounded-control bg-raised px-2 py-1 whitespace-nowrap shadow-none">
        <span className="text-body text-primary">{name}</span>
        <span className="ml-2 text-caption text-tertiary">{id}</span>
      </div>
    </Html>
  );
}

/**
 * Tek bir zaman değerini GSAP ile oynatır; parça konumları `partFactors(plan, t)` ile hesaplanır.
 * Böylece ileri/geri atlama, hız ve duraklatma her zaman tutarlıdır.
 */
function usePlaybackDriver(rig: Rig | null, plan: Plan | null): void {
  const playing = usePlaybackStore((s) => s.playing);
  const speed = usePlaybackStore((s) => s.speed);
  const seek = usePlaybackStore((s) => s.seek);
  const tweenRef = useRef<gsap.core.Tween | null>(null);

  useEffect(() => {
    if (!rig) return;
    if (!plan || plan.steps.length === 0) {
      applyFactors(rig, new Map());
      usePlaybackStore.getState().report(-1, [], false, false);
      return;
    }
    const proxy = { t: 0 };
    const render = () => {
      applyFactors(rig, partFactors(plan, proxy.t));
      const finished = proxy.t >= plan.duration - 1e-6;
      // t = 0: henüz hiçbir adım başlamadı (ilk parça vurgulanmaz). Adıma atlama küçük bir
      // pay (SEEK_EPSILON) ekler, böylece 1. adıma gidildiğinde vurgu görünür.
      if (proxy.t <= 0) {
        usePlaybackStore.getState().report(-1, [], false, false);
        return;
      }
      const index = stepAt(plan, proxy.t);
      const midStep = proxy.t - (plan.steps[index]?.penaltyStart ?? 0) > MID_STEP_S;
      usePlaybackStore.getState().report(index, activePenalties(plan, proxy.t), finished, midStep);
    };
    const tween = gsap.to(proxy, {
      t: plan.duration,
      duration: plan.duration,
      ease: "none",
      paused: true,
      onUpdate: render,
      onComplete: () => usePlaybackStore.getState().setPlaying(false),
    });
    tween.timeScale(usePlaybackStore.getState().speed);
    tweenRef.current = tween;
    render();
    return () => {
      tween.kill();
      tweenRef.current = null;
      applyFactors(rig, new Map());
    };
  }, [rig, plan]);

  useEffect(() => {
    const tween = tweenRef.current;
    if (!tween || !plan) return;
    if (playing) {
      if (tween.progress() >= 1) tween.seek(0);
      tween.play();
    } else {
      tween.pause();
    }
  }, [playing, plan]);

  useEffect(() => {
    tweenRef.current?.timeScale(speed);
  }, [speed]);

  useEffect(() => {
    const tween = tweenRef.current;
    if (!tween || !plan || !seek) return;
    const step = plan.steps[seek.index];
    if (!step) return;
    // Adım sınırına tam oturmak için küçük bir pay: yuvarlama önceki adıma düşürmesin.
    tween.seek(step.penaltyStart + SEEK_EPSILON, false);
  }, [seek, plan]);
}

/** Adımın başından bu kadar (sn) sonrası "adımın ortası" sayılır: ← önce adımın başına döner. */
const MID_STEP_S = 0.15;

/** Aktif adımın parçası kehribar; kuralı çiğneyen adımda yarı saydam kırmızı "hayalet". */
function useHighlightSync(
  rig: Rig | null,
  plan: Plan | null,
  highlight: string,
  danger: string,
): void {
  const stepIndex = usePlaybackStore((s) => s.stepIndex);
  const finished = usePlaybackStore((s) => s.finished);
  const highlights = useMemo(() => {
    const map = new Map<string, Highlight>();
    const step = plan?.steps[stepIndex];
    if (step && !finished) map.set(step.part, step.violated ? "ghost" : "active");
    return map;
  }, [plan, stepIndex, finished]);

  useEffect(() => {
    if (rig) applyHighlights(rig, highlights, { highlight, danger });
  }, [rig, highlights, highlight, danger]);
}

useGLTF.setDecoderPath(DRACO_URL);

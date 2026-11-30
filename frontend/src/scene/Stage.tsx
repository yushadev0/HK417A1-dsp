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
import { Canvas, useThree } from "@react-three/fiber";
import gsap from "gsap";
import * as THREE from "three";
import { Component, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { DRACO_URL, MODEL_URL } from "../api/client";
import type { PartOut } from "../api/types";
import { activePenalties, partFactors, SEEK_EPSILON, stepAt, type Plan } from "../lib/playback";
import { useAppStore } from "../store/appStore";
import { usePlaybackStore } from "../store/playbackStore";
import { motion } from "../ui/tokens";
import { usePalette } from "../ui/usePalette";
import { applyFactors, applyHighlights, buildRig, partOf, type Highlight, type Rig } from "./rig";

interface StageProps {
  parts: PartOut[];
  partNames: Record<string, string>;
  plan: Plan | null;
  modelFileAvailable: boolean;
  onRig: (rig: Rig) => void;
}

export function Stage({ parts, partNames, plan, modelFileAvailable, onRig }: StageProps) {
  const shadows = useAppStore((s) => s.shadows);
  const palette = usePalette();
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
              <WeaponRig scene={null} parts={parts} tint={palette.placeholder} onRig={handleRig} />
            }
          >
            <GlbWeapon parts={parts} tint={palette.placeholder} onRig={handleRig} />
          </ModelBoundary>
        ) : (
          <WeaponRig
            key={partsKey}
            scene={null}
            parts={parts}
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
    </Canvas>
  );
}

/** Patlatılmış görünümün kaplayabileceği alan (m): parçalar bunun dışına çıkmaz. */
const FRAME_HALF_WIDTH = 0.7;
const FRAME_HALF_HEIGHT = 0.42;
const FRAME_TARGET: [number, number, number] = [0, -0.02, 0];
const VIEW_DIRECTION = new THREE.Vector3(0.13, 0.12, 1).normalize();

/**
 * Tuval boyutu değişince kamerayı, patlatılmış görünüm tam sığacak en yakın mesafeye alır.
 * Yalnızca boyut değişiminde çalışır; kullanıcının döndürdüğü açıyı bozmaz.
 */
function CameraFit() {
  const camera = useThree((s) => s.camera);
  const width = useThree((s) => s.size.width);
  const height = useThree((s) => s.size.height);
  useEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera) || height === 0) return;
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const aspect = width / height;
    const distance = Math.max(FRAME_HALF_HEIGHT / tan, FRAME_HALF_WIDTH / (tan * aspect)) * 1.05;
    camera.position
      .copy(VIEW_DIRECTION)
      .multiplyScalar(distance)
      .add(new THREE.Vector3(...FRAME_TARGET));
    camera.lookAt(...FRAME_TARGET);
  }, [camera, width, height]);
  return null;
}

function GlbWeapon({
  parts,
  tint,
  onRig,
}: {
  parts: PartOut[];
  tint: string;
  onRig: (rig: Rig) => void;
}) {
  const { scene } = useGLTF(MODEL_URL, DRACO_URL);
  return <WeaponRig scene={scene} parts={parts} tint={tint} onRig={onRig} />;
}

function WeaponRig({
  scene,
  parts,
  tint,
  onRig,
}: {
  scene: THREE.Object3D | null;
  parts: PartOut[];
  tint: string;
  onRig: (rig: Rig) => void;
}) {
  const built = useRef(false);
  useEffect(() => {
    if (built.current) return;
    built.current = true;
    onRig(buildRig(scene, parts, tint));
  }, [scene, parts, tint, onRig]);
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

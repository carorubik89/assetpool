import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { BookOpen, Box, Crosshair, Info, Orbit, PanelRightOpen, RotateCcw, Search, Tag, Waypoints, X } from 'lucide-react';
import { AssetCategory, AssetTrend, EnrichedAsset } from '../types/asset';
import {
  TREND_COLORS,
  TREND_LEGEND_GRADIENT_CSS,
  resolveTrendAccentHex,
  resolveTrendTrailStartHex,
} from '../constants/trendColors';
import {
  ResolvedAssetTrajectory,
  ResolvedConstellationTrajectory,
  TrajectoryHistoryFile,
} from '../types/trajectory';
import { formatChangePercent, formatPriceUsd, getAssetTrend } from '../utils/formatters';
import { SphereNode, buildSphereNodes } from '../utils/geometryCoords';
import {
  TrajectoryForecastResult,
  computeAssetForecast,
  computeConstellationForecast,
  forecastToWorldOffsets,
} from '../utils/trajectoryForecast';
import {
  isWeeklySyncNeeded,
  loadLocalTrajectoryHistory,
  resolveAssetTrajectory,
  resolveConstellationTrajectory,
  saveLocalTrajectoryHistory,
  syncWeeklyTrajectoryFromBinance,
} from '../services/trajectoryService';
import {
  CaroRubikGrid,
  CubeSubdivision,
  GRID_CELLS,
  HALF_WORLD,
  WORLD_SIZE,
  cellToWorld,
} from './CaroRubikGrid';
import { ClusterScope, ClusterScopeOption, ConstellationPanel } from './ConstellationPanel';
import { IndicatorGuideModal } from './IndicatorGuideModal';
import { NeighborCorrelation, TrajectoryPanel } from './TrajectoryPanel';

export interface DarkGeometryViewProps {
  assets: EnrichedAsset[];
  selectedAssetId: string | null;
  onSelectAsset: (assetId: string | null) => void;
  onOpenDetail: (assetId: string) => void;
}

type HighlightMetric = 'ps' | 'liquidity';

const CATEGORY_ORDER: AssetCategory[] = [
  AssetCategory.CRYPTO,
  AssetCategory.DEFI,
  AssetCategory.TRADFI,
];

const SUB_CLUSTER_THEME: Record<
  AssetCategory,
  {
    label: string;
    start: string;
    mid: string;
    end: string;
    dot: string;
    labelBg: string;
    labelBorder: string;
    labelText: string;
  }
> = {
  [AssetCategory.CRYPTO]: {
    label: 'Crypto',
    start: '#0369a1',
    mid: '#38bdf8',
    end: '#bae6fd',
    dot: '#38bdf8',
    labelBg: 'rgba(8, 28, 48, 0.94)',
    labelBorder: 'rgba(56, 189, 248, 0.85)',
    labelText: '#bae6fd',
  },
  [AssetCategory.DEFI]: {
    label: 'DeFi',
    start: '#6d28d9',
    mid: '#a78bfa',
    end: '#ddd6fe',
    dot: '#a78bfa',
    labelBg: 'rgba(29, 16, 56, 0.94)',
    labelBorder: 'rgba(167, 139, 250, 0.85)',
    labelText: '#ddd6fe',
  },
  [AssetCategory.TRADFI]: {
    label: 'TradFi',
    start: '#0f766e',
    mid: '#2dd4bf',
    end: '#99f6e4',
    dot: '#2dd4bf',
    labelBg: 'rgba(8, 36, 35, 0.94)',
    labelBorder: 'rgba(45, 212, 191, 0.85)',
    labelText: '#99f6e4',
  },
};

const DEFAULT_CAMERA_POS = new THREE.Vector3(74, 48, 92);
const DEFAULT_CAMERA_TARGET = new THREE.Vector3(0, 0, 0);

const TEMP_TARGET_POS = new THREE.Vector3();
const TEMP_CAM_POS = new THREE.Vector3();
const CONSTELLATION_START_COLOR = new THREE.Color('#f97316');
const CONSTELLATION_MID_COLOR = new THREE.Color('#fbbf24');
const CONSTELLATION_END_COLOR = new THREE.Color('#38bdf8');
const TEMP_TRAIL_START = new THREE.Color();
const TEMP_TRAIL_MID = new THREE.Color();
const TEMP_TRAIL_COLOR = new THREE.Color();

interface LabelSpriteProps {
  text: string;
  position: [number, number, number];
  bg?: string;
  border?: string;
  color?: string;
  height?: number;
  renderOrder?: number;
  /** Optional world-space Y coordinate directly below position to draw a faint vertical leader stem */
  stemToY?: number;
  stemColor?: string;
}

/**
 * Pure WebGL CanvasTexture sprite label — zero nested React roots, completely eliminating
 * React 19 synchronous unmount race conditions caused by @react-three/drei <Html>.
 * When bg === 'transparent', renders clean floating text with dark stroke halo so it never
 * obscures trajectory curves behind it.
 */
function LabelSprite({
  text,
  position,
  bg = 'rgba(7, 12, 22, 0.92)',
  border = 'rgba(100, 116, 139, 0.72)',
  color = '#e2e8f0',
  height = 2.0,
  renderOrder = 20,
  stemToY,
  stemColor,
}: LabelSpriteProps) {
  const isTransparent = bg === 'transparent';

  const { texture, width } = useMemo(() => {
    const fontSize = 30;
    const padX = isTransparent ? 14 : 22;
    const canvasHeight = 56;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const font = `700 ${fontSize}px "JetBrains Mono", ui-monospace, SFMono-Regular, monospace`;

    let measured = 120;
    if (ctx) {
      ctx.font = font;
      measured = Math.ceil(ctx.measureText(text).width);
    }

    const canvasWidth = Math.max(88, measured + padX * 2);
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;

    if (ctx) {
      ctx.clearRect(0, 0, canvasWidth, canvasHeight);

      if (!isTransparent) {
        const r = 10;
        const x = 2;
        const y = 2;
        const w = canvasWidth - 4;
        const h = canvasHeight - 4;

        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();

        ctx.fillStyle = bg;
        ctx.fill();
        if (border && border !== 'transparent') {
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = border;
          ctx.stroke();
        }
      }

      ctx.font = font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      if (isTransparent) {
        ctx.lineJoin = 'round';
        ctx.miterLimit = 2;
        ctx.lineWidth = 7;
        ctx.strokeStyle = 'rgba(5, 8, 15, 0.88)';
        ctx.strokeText(text, canvasWidth / 2, canvasHeight / 2 + 1);
      }

      ctx.fillStyle = color;
      ctx.fillText(text, canvasWidth / 2, canvasHeight / 2 + 1);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.needsUpdate = true;

    return {
      texture: tex,
      width: height * (canvasWidth / canvasHeight),
    };
  }, [text, bg, border, color, height, isTransparent]);

  const stemGeo = useMemo(() => {
    if (stemToY === undefined) return null;
    const gap = Math.max(0.4, height * 0.52);
    const topY = position[1] - gap;
    if (topY <= stemToY + 0.25) return null;
    const pts = new Float32Array([position[0], stemToY, position[2], position[0], topY, position[2]]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
    return geo;
  }, [position[0], position[1], position[2], stemToY, height]);

  useEffect(() => {
    return () => {
      texture.dispose();
    };
  }, [texture]);

  useEffect(() => {
    return () => {
      stemGeo?.dispose();
    };
  }, [stemGeo]);

  return (
    <group>
      {stemGeo && (
        <lineSegments geometry={stemGeo} renderOrder={Math.max(1, renderOrder - 2)}>
          <lineBasicMaterial
            color={stemColor ?? color}
            transparent
            opacity={0.42}
            depthWrite={false}
          />
        </lineSegments>
      )}
      <sprite position={position} scale={[width, height, 1]} renderOrder={renderOrder}>
        <spriteMaterial
          map={texture}
          transparent
          depthTest={false}
          depthWrite={false}
        />
      </sprite>
    </group>
  );
}

function detectWebGLSupport(): { supported: boolean; isSoftwareGl: boolean } {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { supported: false, isSoftwareGl: true };
  }
  try {
    const canvas = document.createElement('canvas');
    const gl =
      canvas.getContext('webgl2', { powerPreference: 'high-performance' }) ||
      canvas.getContext('webgl');
    if (!gl) return { supported: false, isSoftwareGl: true };
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = debugInfo
      ? String(gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) || '')
      : '';
    const isSoftwareGl = /swiftshader|llvmpipe|software|mesa offscreen/i.test(renderer);
    return { supported: true, isSoftwareGl };
  } catch {
    return { supported: false, isSoftwareGl: true };
  }
}

const HALO_VERTEX_SHADER = /* glsl */ `
  out vec3 vNormalView;
  out vec3 vViewPos;

  void main() {
    vNormalView = normalize(normalMatrix * normal);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vViewPos = mvPosition.xyz;
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const HALO_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  in vec3 vNormalView;
  in vec3 vViewPos;

  uniform vec3 uColor;
  uniform float uIntensity;

  out vec4 fragColor;

  void main() {
    vec3 viewDir = normalize(-vViewPos);
    float rim = 1.0 - max(0.0, abs(dot(viewDir, vNormalView)));
    float glow = pow(rim, 2.2) * uIntensity;
    fragColor = vec4(uColor, clamp(glow, 0.0, 0.85));
  }
`;

function ProceduralEnvironment() {
  const { gl, scene } = useThree();

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const envTarget = pmrem.fromScene(room, 0.04);
    scene.environment = envTarget.texture;
    room.dispose();
    pmrem.dispose();

    return () => {
      scene.environment = null;
      envTarget.dispose();
    };
  }, [gl, scene]);

  return null;
}

interface CameraRigProps {
  controlsRef: React.RefObject<OrbitControlsImpl | null>;
  focusGoal: { position: THREE.Vector3; target: THREE.Vector3 } | null;
  onGoalComplete: () => void;
  reducedMotion: boolean;
}

function CameraRig({ controlsRef, focusGoal, onGoalComplete, reducedMotion }: CameraRigProps) {
  const { camera } = useThree();
  const activeGoalRef = useRef<{ position: THREE.Vector3; target: THREE.Vector3 } | null>(null);

  useEffect(() => {
    activeGoalRef.current = focusGoal;
    if (focusGoal && reducedMotion && controlsRef.current) {
      camera.position.copy(focusGoal.position);
      controlsRef.current.target.copy(focusGoal.target);
      controlsRef.current.update();
      activeGoalRef.current = null;
      onGoalComplete();
    }
  }, [focusGoal, reducedMotion, camera, controlsRef, onGoalComplete]);

  useFrame((_, delta) => {
    const goal = activeGoalRef.current;
    const controls = controlsRef.current;
    if (!goal || !controls) return;

    const alpha = 1 - Math.exp(-Math.min(delta, 0.05) * 6.5);
    camera.position.lerp(goal.position, alpha);
    controls.target.lerp(goal.target, alpha);
    controls.update();

    if (
      camera.position.distanceTo(goal.position) < 0.2 &&
      controls.target.distanceTo(goal.target) < 0.2
    ) {
      camera.position.copy(goal.position);
      controls.target.copy(goal.target);
      controls.update();
      activeGoalRef.current = null;
      onGoalComplete();
    }
  });

  return null;
}

/** Orthogonal X/Y/Z axis projection rays connecting the active sphere to the Rubik cube faces */
function AxisProjectionRays({ node }: { node: SphereNode }) {
  const rayGeometry = useMemo(() => {
    const pts = [
      node.x, node.y, node.z, -HALF_WORLD, node.y, node.z,
      node.x, node.y, node.z, node.x, -HALF_WORLD, node.z,
      node.x, node.y, node.z, node.x, node.y, -HALF_WORLD,
    ];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return geo;
  }, [node.x, node.y, node.z]);

  useEffect(() => {
    return () => {
      rayGeometry.dispose();
    };
  }, [rayGeometry]);

  return (
    <group name="active_axis_rays">
      <lineSegments geometry={rayGeometry}>
        <lineBasicMaterial color="#38bdf8" transparent opacity={0.62} depthWrite={false} />
      </lineSegments>

      <mesh position={[-HALF_WORLD + 0.05, node.y, node.z]} rotation={[0, Math.PI / 2, 0]}>
        <ringGeometry args={[0.45, 0.78, 24]} />
        <meshBasicMaterial color="#38bdf8" side={THREE.DoubleSide} transparent opacity={0.82} />
      </mesh>
      <mesh position={[node.x, -HALF_WORLD + 0.06, node.z]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.45, Math.max(0.95, node.radius * 0.65), 24]} />
        <meshBasicMaterial color="#38bdf8" side={THREE.DoubleSide} transparent opacity={0.82} />
      </mesh>
      <mesh position={[node.x, node.y, -HALF_WORLD + 0.05]}>
        <ringGeometry args={[0.45, 0.78, 24]} />
        <meshBasicMaterial color="#38bdf8" side={THREE.DoubleSide} transparent opacity={0.82} />
      </mesh>
    </group>
  );
}

/**
 * Bold pure-white +12-week forecast trajectory tube + glow sheath + weekly beads
 * + rotating target octahedron beacon (+ optional predicted spread ring).
 * Shared across individual stars, sub-clusters, and the full constellation.
 */
function ForecastWhiteTrail3D({
  forecast,
  liveWorldX,
  liveWorldY,
  liveWorldZ,
  tubeRadius,
  beadRadius,
  tipLabel,
  tipLabelHeight = 1.8,
  tipLabelOffsetY = 5.4,
  showSpreadRing = false,
  reducedMotion = false,
  renderOrderBase = 7,
}: {
  forecast: TrajectoryForecastResult;
  liveWorldX: number;
  liveWorldY: number;
  liveWorldZ: number;
  tubeRadius: number;
  beadRadius: number;
  tipLabel: string;
  tipLabelHeight?: number;
  tipLabelOffsetY?: number;
  showSpreadRing?: boolean;
  reducedMotion?: boolean;
  renderOrderBase?: number;
}) {
  const tipBeaconRef = useRef<THREE.Group>(null);

  const worldOffsets = useMemo(
    () => forecastToWorldOffsets(forecast, liveWorldX, liveWorldY, liveWorldZ),
    [forecast, liveWorldX, liveWorldY, liveWorldZ]
  );

  const tubePack = useMemo(() => {
    if (worldOffsets.length < 2) return null;
    const pts = worldOffsets.map((p) => new THREE.Vector3(p.x, p.y, p.z));
    const unique: THREE.Vector3[] = [pts[0]];
    for (let i = 1; i < pts.length; i += 1) {
      if (pts[i].distanceToSquared(unique[unique.length - 1]) > 0.008) {
        unique.push(pts[i]);
      }
    }
    if (unique.length < 2) return null;

    const curve = new THREE.CatmullRomCurve3(unique, false, 'catmullrom', 0.32);
    const tubularSegments = Math.min(120, Math.max(28, unique.length * 6));
    const coreGeo = new THREE.TubeGeometry(curve, tubularSegments, tubeRadius, 8, false);
    const glowGeo = new THREE.TubeGeometry(curve, tubularSegments, tubeRadius * 1.9, 8, false);
    return { coreGeo, glowGeo, tip: unique[unique.length - 1], pts };
  }, [worldOffsets, tubeRadius]);

  const beadGeo = useMemo(() => new THREE.SphereGeometry(beadRadius, 10, 8), [beadRadius]);
  const tipOctGeo = useMemo(
    () => new THREE.OctahedronGeometry(Math.max(beadRadius * 2.1, tubeRadius * 2.4), 0),
    [beadRadius, tubeRadius]
  );

  useEffect(() => {
    return () => {
      tubePack?.coreGeo.dispose();
      tubePack?.glowGeo.dispose();
    };
  }, [tubePack]);

  useEffect(() => {
    return () => {
      beadGeo.dispose();
      tipOctGeo.dispose();
    };
  }, [beadGeo, tipOctGeo]);

  useFrame(({ clock }) => {
    if (reducedMotion || !tipBeaconRef.current) return;
    const t = clock.getElapsedTime();
    tipBeaconRef.current.rotation.y = t * 1.1;
    const pulse = 1 + Math.sin(t * 2.8) * 0.1;
    tipBeaconRef.current.scale.setScalar(pulse);
  });

  if (!tubePack) return null;

  const predSpreadWorld =
    showSpreadRing && forecast.target.spreadRadius !== undefined
      ? Math.max(
          3.0,
          Math.min(HALF_WORLD * 0.85, (forecast.target.spreadRadius / GRID_CELLS) * WORLD_SIZE)
        )
      : 0;

  return (
    <group name="forecast_white_trail_12w">
      {/* Luminous outer white glow sheath */}
      <mesh geometry={tubePack.glowGeo} renderOrder={renderOrderBase}>
        <meshBasicMaterial
          color="#ffffff"
          transparent
          opacity={0.22}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </mesh>

      {/* Bold solid white +12W trajectory core */}
      <mesh geometry={tubePack.coreGeo} renderOrder={renderOrderBase + 1}>
        <meshBasicMaterial
          color="#ffffff"
          transparent
          opacity={0.98}
          depthWrite={false}
        />
      </mesh>

      {/* Weekly white milestone beads (+1T .. +11T) */}
      {worldOffsets.slice(1, -1).map((pt) => {
        const isQuarter = pt.weekOffset % 4 === 0;
        const s = isQuarter ? 1.45 : 0.78;
        return (
          <mesh
            key={`fc-bead-${pt.weekOffset}`}
            geometry={beadGeo}
            position={[pt.x, pt.y, pt.z]}
            scale={[s, s, s]}
            renderOrder={renderOrderBase + 2}
          >
            <meshBasicMaterial
              color="#ffffff"
              transparent
              opacity={isQuarter ? 0.98 : 0.78}
              depthWrite={false}
            />
          </mesh>
        );
      })}

      {/* Rotating white octahedron target beacon at +12T */}
      <group
        ref={tipBeaconRef}
        position={[tubePack.tip.x, tubePack.tip.y, tubePack.tip.z]}
      >
        <mesh geometry={tipOctGeo} renderOrder={renderOrderBase + 3}>
          <meshBasicMaterial color="#ffffff" />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]} renderOrder={renderOrderBase + 2}>
          <ringGeometry
            args={[
              Math.max(beadRadius * 2.9, tubeRadius * 3.2),
              Math.max(beadRadius * 3.6, tubeRadius * 4.0),
              32,
            ]}
          />
          <meshBasicMaterial
            color="#ffffff"
            side={THREE.DoubleSide}
            transparent
            opacity={0.85}
            depthWrite={false}
          />
        </mesh>
      </group>

      {/* Optional predicted spread-diameter ring at +12T for clusters & constellation */}
      {predSpreadWorld > 0 && (
        <mesh
          position={[tubePack.tip.x, tubePack.tip.y, tubePack.tip.z]}
          rotation={[Math.PI / 2, 0, 0]}
          renderOrder={renderOrderBase}
        >
          <ringGeometry args={[predSpreadWorld - 0.14, predSpreadWorld + 0.14, 72]} />
          <meshBasicMaterial
            color="#ffffff"
            side={THREE.DoubleSide}
            transparent
            opacity={0.42}
            depthWrite={false}
          />
        </mesh>
      )}

      <LabelSprite
        text={tipLabel}
        position={[
          tubePack.tip.x,
          tubePack.tip.y + tipLabelOffsetY,
          tubePack.tip.z,
        ]}
        bg="transparent"
        border="transparent"
        color="#ffffff"
        height={tipLabelHeight}
        stemToY={tubePack.tip.y + Math.max(beadRadius * 2.1, tubeRadius * 2.4)}
        stemColor="#ffffff"
        renderOrder={renderOrderBase + 24}
      />
    </group>
  );
}

/** Smooth 3D weekly trajectory tube + milestone beads + bold white +12W forecast scaled proportionally to node.radius */
function TrajectoryTrail3D({
  node,
  trajectory,
  forecast,
  currentColorHex,
  reducedMotion,
}: {
  node: SphereNode;
  trajectory: ResolvedAssetTrajectory;
  forecast: TrajectoryForecastResult;
  currentColorHex: string;
  reducedMotion: boolean;
}) {
  // Reference midpoint sphere radius is ~2.0 (spheres range from 1.05 to 3.65)
  const sizeScale = Math.max(0.45, Math.min(2.0, node.radius / 2.0));
  const tubeRadius = 0.125 * sizeScale;
  const baseBeadRadius = 0.22 * sizeScale;

  const worldPoints = useMemo(() => {
    const pts = trajectory.points;
    return pts.map((pt, idx) =>
      idx === pts.length - 1
        ? new THREE.Vector3(node.x, node.y, node.z)
        : new THREE.Vector3(cellToWorld(pt.col), cellToWorld(pt.layer), cellToWorld(pt.row))
    );
  }, [trajectory.points, node.x, node.y, node.z]);

  const tubeData = useMemo(() => {
    if (worldPoints.length < 2) return null;
    const unique: THREE.Vector3[] = [worldPoints[0]];
    for (let i = 1; i < worldPoints.length; i += 1) {
      if (worldPoints[i].distanceToSquared(unique[unique.length - 1]) > 0.02) {
        unique.push(worldPoints[i]);
      }
    }
    if (unique.length < 2) return null;

    const curve = new THREE.CatmullRomCurve3(unique, false, 'catmullrom', 0.32);
    const tubularSegments = Math.min(180, Math.max(32, unique.length * 8));
    const geometry = new THREE.TubeGeometry(curve, tubularSegments, tubeRadius, 8, false);

    TEMP_TRAIL_START.set(resolveTrendTrailStartHex(node.asset.change24h));
    TEMP_TRAIL_MID.set(resolveTrendAccentHex(node.asset.change24h));
    const endColor = new THREE.Color(currentColorHex);
    const posAttr = geometry.getAttribute('position');
    const colors = new Float32Array(posAttr.count * 3);
    const radialSegmentsPlusOne = 9;

    for (let i = 0; i < posAttr.count; i += 1) {
      const segIdx = Math.floor(i / radialSegmentsPlusOne);
      const t = Math.min(1, segIdx / Math.max(1, tubularSegments));
      if (t < 0.5) {
        TEMP_TRAIL_COLOR.copy(TEMP_TRAIL_START).lerp(TEMP_TRAIL_MID, t * 2);
      } else {
        TEMP_TRAIL_COLOR.copy(TEMP_TRAIL_MID).lerp(endColor, (t - 0.5) * 2);
      }
      colors[i * 3] = TEMP_TRAIL_COLOR.r;
      colors[i * 3 + 1] = TEMP_TRAIL_COLOR.g;
      colors[i * 3 + 2] = TEMP_TRAIL_COLOR.b;
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    return { geometry, unique };
  }, [worldPoints, currentColorHex, node.asset.change24h, tubeRadius]);

  const beadGeometry = useMemo(
    () => new THREE.SphereGeometry(baseBeadRadius, 10, 8),
    [baseBeadRadius]
  );

  useEffect(() => {
    return () => {
      tubeData?.geometry.dispose();
    };
  }, [tubeData]);

  useEffect(() => {
    return () => {
      beadGeometry.dispose();
    };
  }, [beadGeometry]);

  if (!tubeData) return null;

  const origin = tubeData.unique[0];
  const labelHeight = Math.max(1.5, Math.min(2.25, 1.45 + sizeScale * 0.4));
  const labelOffsetY = Math.max(1.3, node.radius * 0.68 + 0.85);

  return (
    <group name="asset_trajectory_3d_weekly">
      <mesh geometry={tubeData.geometry} renderOrder={6}>
        <meshBasicMaterial vertexColors transparent opacity={0.95} depthWrite={false} />
      </mesh>

      {tubeData.unique.slice(0, -1).map((pt, idx) => {
        const progress = idx / Math.max(1, tubeData.unique.length - 1);
        const beadColor = idx === 0 ? '#a78bfa' : '#38bdf8';
        const scale = idx === 0 ? 1.55 : 0.65 + progress * 0.42;
        return (
          <mesh
            key={`wp-${idx}`}
            geometry={beadGeometry}
            position={[pt.x, pt.y, pt.z]}
            scale={[scale, scale, scale]}
          >
            <meshBasicMaterial
              color={beadColor}
              transparent
              opacity={0.42 + progress * 0.52}
              depthWrite={false}
            />
          </mesh>
        );
      })}

      <LabelSprite
        text={`Đầu kỳ (${trajectory.points.length}T)`}
        position={[origin.x, origin.y + Math.max(4.0, labelOffsetY + 2.5), origin.z]}
        bg="transparent"
        border="transparent"
        color="#ddd6fe"
        height={labelHeight}
        stemToY={origin.y + baseBeadRadius * 1.6}
        stemColor="#a78bfa"
        renderOrder={18}
      />

      <ForecastWhiteTrail3D
        forecast={forecast}
        liveWorldX={node.x}
        liveWorldY={node.y}
        liveWorldZ={node.z}
        tubeRadius={tubeRadius * 1.48}
        beadRadius={baseBeadRadius * 0.92}
        tipLabel={`Dự báo +12T [${forecast.target.col},${forecast.target.layer},${forecast.target.row}]`}
        tipLabelHeight={Math.max(1.55, Math.min(2.2, 1.45 + sizeScale * 0.38))}
        tipLabelOffsetY={4.8 + sizeScale * 1.3}
        reducedMotion={reducedMotion}
        renderOrderBase={8}
      />
    </group>
  );
}

/** Delicate correlation beams linking the selected sphere to its 3 closest neighbors in the 256³ cube */
function NeighborCorrelationBeams({
  node,
  neighbors,
}: {
  node: SphereNode;
  neighbors: NeighborCorrelation[];
}) {
  const beamGeometry = useMemo(() => {
    const pts: number[] = [];
    for (const nb of neighbors) {
      pts.push(node.x, node.y, node.z, nb.node.x, nb.node.y, nb.node.z);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return geo;
  }, [node.x, node.y, node.z, neighbors]);

  useEffect(() => {
    return () => {
      beamGeometry.dispose();
    };
  }, [beamGeometry]);

  if (neighbors.length === 0) return null;

  return (
    <lineSegments geometry={beamGeometry}>
      <lineBasicMaterial color="#a78bfa" transparent opacity={0.48} depthWrite={false} />
    </lineSegments>
  );
}

/** 3D aggregate constellation centroid ribbon + pulsing golden orb + bold white +12W forecast */
function ConstellationTrail3D({
  trajectory,
  forecast,
  nodes,
  reducedMotion,
}: {
  trajectory: ResolvedConstellationTrajectory;
  forecast: TrajectoryForecastResult;
  nodes: SphereNode[];
  reducedMotion: boolean;
}) {
  const coreGroupRef = useRef<THREE.Group>(null);
  const outerCompassRef = useRef<THREE.Group>(null);
  const tiltedGyroRef = useRef<THREE.Mesh>(null);

  const worldPoints = useMemo(() => {
    const pts = trajectory.points;
    const liveX = nodes.length > 0 ? nodes.reduce((s, n) => s + n.x, 0) / nodes.length : 0;
    const liveY = nodes.length > 0 ? nodes.reduce((s, n) => s + n.y, 0) / nodes.length : 0;
    const liveZ = nodes.length > 0 ? nodes.reduce((s, n) => s + n.z, 0) / nodes.length : 0;
    return pts.map((pt, idx) =>
      idx === pts.length - 1
        ? new THREE.Vector3(liveX, liveY, liveZ)
        : new THREE.Vector3(cellToWorld(pt.col), cellToWorld(pt.layer), cellToWorld(pt.row))
    );
  }, [trajectory.points, nodes]);

  const latestPt = trajectory.points[trajectory.points.length - 1];
  const latestWorld = worldPoints[worldPoints.length - 1] ?? new THREE.Vector3(0, 0, 0);

  const tubeData = useMemo(() => {
    if (worldPoints.length < 2) return null;
    const unique: THREE.Vector3[] = [worldPoints[0]];
    for (let i = 1; i < worldPoints.length; i += 1) {
      if (worldPoints[i].distanceToSquared(unique[unique.length - 1]) > 0.01) {
        unique.push(worldPoints[i]);
      }
    }
    if (unique.length < 2) return null;

    const curve = new THREE.CatmullRomCurve3(unique, false, 'catmullrom', 0.35);
    const tubularSegments = Math.min(200, Math.max(36, unique.length * 8));
    const geometry = new THREE.TubeGeometry(curve, tubularSegments, 0.21, 10, false);

    const posAttr = geometry.getAttribute('position');
    const colors = new Float32Array(posAttr.count * 3);
    const radialSegmentsPlusOne = 11;

    for (let i = 0; i < posAttr.count; i += 1) {
      const segIdx = Math.floor(i / radialSegmentsPlusOne);
      const t = Math.min(1, segIdx / Math.max(1, tubularSegments));
      if (t < 0.5) {
        TEMP_TRAIL_COLOR.copy(CONSTELLATION_START_COLOR).lerp(CONSTELLATION_MID_COLOR, t * 2);
      } else {
        TEMP_TRAIL_COLOR.copy(CONSTELLATION_MID_COLOR).lerp(CONSTELLATION_END_COLOR, (t - 0.5) * 2);
      }
      colors[i * 3] = TEMP_TRAIL_COLOR.r;
      colors[i * 3 + 1] = TEMP_TRAIL_COLOR.g;
      colors[i * 3 + 2] = TEMP_TRAIL_COLOR.b;
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return { geometry, unique };
  }, [worldPoints]);

  const categoryTetherGeo = useMemo(() => {
    const pts: number[] = [];
    const cats: AssetCategory[] = [AssetCategory.CRYPTO, AssetCategory.DEFI, AssetCategory.TRADFI];
    for (const cat of cats) {
      const list = nodes.filter((n) => n.asset.category === cat);
      if (list.length === 0) continue;
      const cx = list.reduce((s, n) => s + n.x, 0) / list.length;
      const cy = list.reduce((s, n) => s + n.y, 0) / list.length;
      const cz = list.reduce((s, n) => s + n.z, 0) / list.length;
      pts.push(latestWorld.x, latestWorld.y, latestWorld.z, cx, cy, cz);
    }
    // Orthogonal drop line to bottom floor plane
    pts.push(latestWorld.x, latestWorld.y, latestWorld.z, latestWorld.x, -HALF_WORLD, latestWorld.z);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return geo;
  }, [nodes, latestWorld.x, latestWorld.y, latestWorld.z]);

  const beadGeometry = useMemo(() => new THREE.SphereGeometry(0.3, 10, 8), []);

  const spreadWorldRadius = Math.max(
    4.5,
    Math.min(HALF_WORLD * 0.9, (latestPt.spreadRadius / GRID_CELLS) * WORLD_SIZE)
  );

  const compassTicksGeo = useMemo(() => {
    const pts: number[] = [];
    const tickCount = 24;
    const innerR = spreadWorldRadius + 0.35;
    const outerMajorR = spreadWorldRadius + 1.55;
    const outerMinorR = spreadWorldRadius + 0.95;

    for (let i = 0; i < tickCount; i += 1) {
      const angle = (i / tickCount) * Math.PI * 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const outerR = i % 6 === 0 ? outerMajorR : outerMinorR;
      pts.push(cos * innerR, 0, sin * innerR, cos * outerR, 0, sin * outerR);
    }
    // Diameter axis chord connecting the two orbiting satellite beacons across the centroid
    pts.push(-spreadWorldRadius, 0, 0, spreadWorldRadius, 0, 0);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return geo;
  }, [spreadWorldRadius]);

  useEffect(() => {
    return () => {
      tubeData?.geometry.dispose();
    };
  }, [tubeData]);

  useEffect(() => {
    return () => {
      categoryTetherGeo.dispose();
      beadGeometry.dispose();
      compassTicksGeo.dispose();
    };
  }, [categoryTetherGeo, beadGeometry, compassTicksGeo]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (!reducedMotion && coreGroupRef.current) {
      const s = 1 + Math.sin(t * 2.4) * 0.08;
      coreGroupRef.current.scale.set(s, s, s);
    }
    if (!reducedMotion && outerCompassRef.current) {
      outerCompassRef.current.rotation.y = t * 0.32;
    }
    if (!reducedMotion && tiltedGyroRef.current) {
      tiltedGyroRef.current.rotation.z = -t * 0.24;
    }
  });

  const origin = tubeData?.unique[0] ?? null;

  return (
    <group name="constellation_trajectory_3d">
      {/* Aggregate Centroid Tube */}
      {tubeData && (
        <>
          <mesh geometry={tubeData.geometry} renderOrder={6}>
            <meshBasicMaterial vertexColors transparent opacity={0.96} depthWrite={false} />
          </mesh>
          {tubeData.unique.slice(0, -1).map((pt, idx) => {
            const progress = idx / Math.max(1, tubeData.unique.length - 1);
            const scale = idx === 0 ? 1.5 : 0.65 + progress * 0.45;
            return (
              <mesh
                key={`cwp-${idx}`}
                geometry={beadGeometry}
                position={[pt.x, pt.y, pt.z]}
                scale={[scale, scale, scale]}
                renderOrder={6}
              >
                <meshBasicMaterial
                  color={idx === 0 ? '#f97316' : '#fbbf24'}
                  transparent
                  opacity={0.45 + progress * 0.48}
                  depthWrite={false}
                />
              </mesh>
            );
          })}
          {origin && (
            <LabelSprite
              text={`Đầu kỳ (${trajectory.points.length}T)`}
              position={[origin.x, origin.y + 5.6, origin.z]}
              bg="transparent"
              border="transparent"
              color="#fed7aa"
              height={1.95}
              stemToY={origin.y + 0.6}
              stemColor="#fb923c"
              renderOrder={22}
            />
          )}
        </>
      )}

      {/* Tethers to Crypto / DeFi / TradFi sub-centroids & floor shadow */}
      <lineSegments geometry={categoryTetherGeo} renderOrder={3}>
        <lineBasicMaterial color="#fbbf24" transparent opacity={0.38} depthWrite={false} />
      </lineSegments>

      {/* Floor projection ring at centroid X, Z */}
      <mesh
        position={[latestWorld.x, -HALF_WORLD + 0.08, latestWorld.z]}
        rotation={[-Math.PI / 2, 0, 0]}
        renderOrder={3}
      >
        <ringGeometry args={[0.9, 1.45, 32]} />
        <meshBasicMaterial color="#fbbf24" side={THREE.DoubleSide} transparent opacity={0.8} />
      </mesh>

      {/* Bold Primary Equatorial Diameter Ring + Rotating Orbital Compass & Gyro */}
      <group position={[latestWorld.x, latestWorld.y, latestWorld.z]}>
        {/* Outer soft additive glow halo */}
        <mesh rotation={[Math.PI / 2, 0, 0]} renderOrder={3}>
          <ringGeometry args={[spreadWorldRadius - 0.72, spreadWorldRadius + 0.72, 96]} />
          <meshBasicMaterial
            color="#f59e0b"
            side={THREE.DoubleSide}
            transparent
            opacity={0.24}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>

        {/* Bold solid primary diameter ring */}
        <mesh rotation={[Math.PI / 2, 0, 0]} renderOrder={5}>
          <ringGeometry args={[spreadWorldRadius - 0.24, spreadWorldRadius + 0.24, 96]} />
          <meshBasicMaterial
            color="#fbbf24"
            side={THREE.DoubleSide}
            transparent
            opacity={0.9}
            depthWrite={false}
          />
        </mesh>

        {/* Rotating orbital compass arcs + 24 radial ticks + opposite diameter beacons */}
        <group ref={outerCompassRef}>
          {[0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].map((startAngle, idx) => (
            <mesh
              key={`arc-${idx}`}
              rotation={[Math.PI / 2, 0, startAngle]}
              renderOrder={5}
            >
              <ringGeometry
                args={[spreadWorldRadius + 0.65, spreadWorldRadius + 1.05, 36, 1, 0, Math.PI * 0.42]}
              />
              <meshBasicMaterial
                color="#fde047"
                side={THREE.DoubleSide}
                transparent
                opacity={0.88}
                depthWrite={false}
              />
            </mesh>
          ))}

          <lineSegments geometry={compassTicksGeo} renderOrder={5}>
            <lineBasicMaterial color="#fcd34d" transparent opacity={0.78} depthWrite={false} />
          </lineSegments>

          <mesh position={[spreadWorldRadius, 0, 0]} renderOrder={6}>
            <sphereGeometry args={[0.52, 14, 12]} />
            <meshBasicMaterial color="#fef08a" />
          </mesh>
          <mesh position={[-spreadWorldRadius, 0, 0]} renderOrder={6}>
            <sphereGeometry args={[0.52, 14, 12]} />
            <meshBasicMaterial color="#38bdf8" />
          </mesh>
        </group>

        {/* Subtle counter-rotating tilted gyroscopic inner ring for rich 3D depth */}
        <mesh
          ref={tiltedGyroRef}
          rotation={[Math.PI / 2 - 0.32, 0.22, 0]}
          renderOrder={4}
        >
          <ringGeometry args={[spreadWorldRadius * 0.86 - 0.14, spreadWorldRadius * 0.86 + 0.14, 84]} />
          <meshBasicMaterial
            color="#38bdf8"
            side={THREE.DoubleSide}
            transparent
            opacity={0.44}
            depthWrite={false}
          />
        </mesh>
      </group>

      {/* Live Centroid Orb */}
      <group ref={coreGroupRef} position={[latestWorld.x, latestWorld.y, latestWorld.z]}>
        <mesh>
          <sphereGeometry args={[1.05, 24, 20]} />
          <meshBasicMaterial color="#fef08a" />
        </mesh>
        <mesh>
          <sphereGeometry args={[2.15, 24, 20]} />
          <meshBasicMaterial color="#f59e0b" transparent opacity={0.34} depthWrite={false} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <ringGeometry args={[2.7, 3.1, 48]} />
          <meshBasicMaterial color="#fbbf24" side={THREE.DoubleSide} transparent opacity={0.88} />
        </mesh>
      </group>

      <LabelSprite
        text={`Tâm chùm sao [${latestPt.col},${latestPt.layer},${latestPt.row}]`}
        position={[latestWorld.x, latestWorld.y + 8.6, latestWorld.z]}
        bg="transparent"
        border="transparent"
        color="#fef08a"
        height={2.3}
        stemToY={latestWorld.y + 2.2}
        stemColor="#fbbf24"
        renderOrder={32}
      />

      <ForecastWhiteTrail3D
        forecast={forecast}
        liveWorldX={latestWorld.x}
        liveWorldY={latestWorld.y}
        liveWorldZ={latestWorld.z}
        tubeRadius={0.34}
        beadRadius={0.34}
        tipLabel={`Dự báo tâm +12T [${forecast.target.col},${forecast.target.layer},${forecast.target.row}]`}
        tipLabelHeight={2.1}
        tipLabelOffsetY={9.2}
        showSpreadRing
        reducedMotion={reducedMotion}
        renderOrderBase={9}
      />
    </group>
  );
}

interface SubClusterTrajectoryItem {
  category: AssetCategory;
  nodes: SphereNode[];
  trajectory: ResolvedConstellationTrajectory;
  forecast: TrajectoryForecastResult;
}

/** Slim 3D trajectory ribbon, live beacon, rotating spread-diameter compass & bold white +12W forecast for a sub-cluster */
function SubClusterTrail3D({
  category,
  nodes,
  trajectory,
  forecast,
  reducedMotion,
  onSelectCluster,
}: SubClusterTrajectoryItem & {
  reducedMotion: boolean;
  onSelectCluster?: (category: AssetCategory) => void;
}) {
  const theme = SUB_CLUSTER_THEME[category];
  const beaconRef = useRef<THREE.Group | null>(null);
  const compassRef = useRef<THREE.Group | null>(null);
  const gyroRef = useRef<THREE.Mesh | null>(null);

  const liveWorld = useMemo(() => {
    if (nodes.length === 0) return new THREE.Vector3(0, 0, 0);
    let sx = 0;
    let sy = 0;
    let sz = 0;
    for (const n of nodes) {
      sx += n.x;
      sy += n.y;
      sz += n.z;
    }
    const inv = 1 / nodes.length;
    return new THREE.Vector3(sx * inv, sy * inv, sz * inv);
  }, [nodes]);

  const worldPoints = useMemo(() => {
    const pts = trajectory.points.map(
      (pt) => new THREE.Vector3(cellToWorld(pt.col), cellToWorld(pt.layer), cellToWorld(pt.row))
    );
    if (pts.length > 0 && nodes.length > 0) {
      pts[pts.length - 1].copy(liveWorld);
    }
    return pts;
  }, [trajectory.points, nodes.length, liveWorld]);

  const latestPt = trajectory.points[trajectory.points.length - 1];

  // Match ConstellationTrail3D spread scale so sub-cluster rings accurately reflect operating range
  const spreadWorldRadius = useMemo(() => {
    if (nodes.length === 0) return 3.2;
    if (nodes.length === 1) return Math.max(3.2, nodes[0].radius * 1.9);
    let sumDistSq = 0;
    for (const n of nodes) {
      const dx = n.x - liveWorld.x;
      const dy = n.y - liveWorld.y;
      const dz = n.z - liveWorld.z;
      sumDistSq += dx * dx + dy * dy + dz * dz;
    }
    const rmsWorld = Math.sqrt(sumDistSq / nodes.length);
    const cellSpreadWorld = latestPt
      ? (latestPt.spreadRadius / GRID_CELLS) * WORLD_SIZE
      : rmsWorld;
    return Math.max(3.2, Math.min(HALF_WORLD * 0.78, Math.max(rmsWorld, cellSpreadWorld)));
  }, [nodes, liveWorld, latestPt]);

  const compassTicksGeo = useMemo(() => {
    const pts: number[] = [];
    const tickCount = 12;
    const innerR = spreadWorldRadius + 0.22;
    const outerMajorR = spreadWorldRadius + 1.05;
    const outerMinorR = spreadWorldRadius + 0.62;

    for (let i = 0; i < tickCount; i += 1) {
      const angle = (i / tickCount) * Math.PI * 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const outerR = i % 3 === 0 ? outerMajorR : outerMinorR;
      pts.push(cos * innerR, 0, sin * innerR, cos * outerR, 0, sin * outerR);
    }
    // Subtle diameter chord linking opposite beacons across sub-cluster centroid
    pts.push(-spreadWorldRadius, 0, 0, spreadWorldRadius, 0, 0);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return geo;
  }, [spreadWorldRadius]);

  const tubeGeometry = useMemo(() => {
    if (worldPoints.length < 2) return null;
    const curve = new THREE.CatmullRomCurve3(worldPoints, false, 'catmullrom', 0.32);
    const tubularSegments = Math.max(24, worldPoints.length * 6);
    const geo = new THREE.TubeGeometry(curve, tubularSegments, 0.145, 8, false);
    const posAttr = geo.attributes.position;
    const count = posAttr.count;
    const colors = new Float32Array(count * 3);
    const startCol = new THREE.Color(theme.start);
    const midCol = new THREE.Color(theme.mid);
    const endCol = new THREE.Color(theme.end);
    const c = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const segIdx = Math.floor(i / 9);
      const t = Math.min(1, Math.max(0, segIdx / tubularSegments));
      if (t < 0.5) {
        c.copy(startCol).lerp(midCol, t * 2);
      } else {
        c.copy(midCol).lerp(endCol, (t - 0.5) * 2);
      }
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geo;
  }, [worldPoints, theme.start, theme.mid, theme.end]);

  const beadGeometry = useMemo(() => new THREE.SphereGeometry(0.21, 10, 8), []);

  useEffect(() => {
    return () => {
      tubeGeometry?.dispose();
    };
  }, [tubeGeometry]);

  useEffect(() => {
    return () => {
      beadGeometry.dispose();
      compassTicksGeo.dispose();
    };
  }, [beadGeometry, compassTicksGeo]);

  // Distinct rotation speeds/directions per sub-cluster for easy visual separation
  const compassSpeed =
    category === AssetCategory.CRYPTO
      ? 0.42
      : category === AssetCategory.DEFI
      ? -0.36
      : 0.28;
  const gyroTiltX =
    category === AssetCategory.CRYPTO
      ? Math.PI / 2 - 0.26
      : category === AssetCategory.DEFI
      ? Math.PI / 2 + 0.3
      : Math.PI / 2 - 0.18;
  const gyroTiltY =
    category === AssetCategory.CRYPTO
      ? 0.18
      : category === AssetCategory.DEFI
      ? -0.24
      : 0.28;

  useFrame(({ clock }) => {
    if (reducedMotion) return;
    const t = clock.getElapsedTime();
    if (beaconRef.current) {
      const pulse = 1 + Math.sin(t * 2.1 + worldPoints.length) * 0.09;
      beaconRef.current.scale.setScalar(pulse);
    }
    if (compassRef.current) {
      compassRef.current.rotation.y = t * compassSpeed;
    }
    if (gyroRef.current) {
      gyroRef.current.rotation.z = -t * compassSpeed * 0.72;
    }
  });

  if (nodes.length === 0 || trajectory.points.length === 0) return null;

  return (
    <group name={`sub_cluster_trail_${category}`}>
      {tubeGeometry && (
        <mesh geometry={tubeGeometry} renderOrder={5}>
          <meshBasicMaterial
            vertexColors
            transparent
            opacity={0.9}
            depthWrite={false}
          />
        </mesh>
      )}

      {worldPoints.length >= 2 &&
        worldPoints.slice(0, -1).map((pt, idx) => {
          const progress = idx / Math.max(1, worldPoints.length - 1);
          return (
            <mesh
              key={`sub-bead-${category}-${idx}`}
              geometry={beadGeometry}
              position={[pt.x, pt.y, pt.z]}
              renderOrder={5}
            >
              <meshBasicMaterial
                color={idx === 0 ? theme.start : theme.mid}
                transparent
                opacity={0.38 + progress * 0.5}
                depthWrite={false}
              />
            </mesh>
          );
        })}

      {/* Rotating Sub-Cluster Operating-Range Diameter Ring */}
      <group position={[liveWorld.x, liveWorld.y, liveWorld.z]}>
        {/* Outer soft additive glow halo */}
        <mesh rotation={[Math.PI / 2, 0, 0]} renderOrder={3}>
          <ringGeometry args={[spreadWorldRadius - 0.42, spreadWorldRadius + 0.42, 72]} />
          <meshBasicMaterial
            color={theme.mid}
            side={THREE.DoubleSide}
            transparent
            opacity={0.16}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </mesh>

        {/* Primary equatorial diameter ring */}
        <mesh rotation={[Math.PI / 2, 0, 0]} renderOrder={4}>
          <ringGeometry args={[spreadWorldRadius - 0.14, spreadWorldRadius + 0.14, 72]} />
          <meshBasicMaterial
            color={theme.dot}
            side={THREE.DoubleSide}
            transparent
            opacity={0.82}
            depthWrite={false}
          />
        </mesh>

        {/* Rotating orbital compass arcs + radial ticks + opposite diameter beacons */}
        <group ref={compassRef}>
          {[0, (Math.PI * 2) / 3, (Math.PI * 4) / 3].map((startAngle, idx) => (
            <mesh
              key={`sub-arc-${category}-${idx}`}
              rotation={[Math.PI / 2, 0, startAngle]}
              renderOrder={4}
            >
              <ringGeometry
                args={[spreadWorldRadius + 0.34, spreadWorldRadius + 0.6, 28, 1, 0, Math.PI * 0.42]}
              />
              <meshBasicMaterial
                color={theme.end}
                side={THREE.DoubleSide}
                transparent
                opacity={0.78}
                depthWrite={false}
              />
            </mesh>
          ))}

          <lineSegments geometry={compassTicksGeo} renderOrder={4}>
            <lineBasicMaterial color={theme.dot} transparent opacity={0.62} depthWrite={false} />
          </lineSegments>

          <mesh position={[spreadWorldRadius, 0, 0]} renderOrder={5}>
            <sphereGeometry args={[0.32, 12, 10]} />
            <meshBasicMaterial color={theme.end} />
          </mesh>
          <mesh position={[-spreadWorldRadius, 0, 0]} renderOrder={5}>
            <sphereGeometry args={[0.32, 12, 10]} />
            <meshBasicMaterial color={theme.mid} />
          </mesh>
        </group>

        {/* Subtle counter-rotating tilted inner gyro ring */}
        <mesh
          ref={gyroRef}
          rotation={[gyroTiltX, gyroTiltY, 0]}
          renderOrder={3}
        >
          <ringGeometry args={[spreadWorldRadius * 0.88 - 0.09, spreadWorldRadius * 0.88 + 0.09, 64]} />
          <meshBasicMaterial
            color={theme.dot}
            side={THREE.DoubleSide}
            transparent
            opacity={0.32}
            depthWrite={false}
          />
        </mesh>
      </group>

      <group
        ref={beaconRef}
        position={[liveWorld.x, liveWorld.y, liveWorld.z]}
        onClick={(e) => {
          e.stopPropagation();
          onSelectCluster?.(category);
        }}
        onPointerOver={(e) => {
          e.stopPropagation();
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = 'auto';
        }}
      >
        <mesh renderOrder={6}>
          <sphereGeometry args={[0.62, 18, 14]} />
          <meshBasicMaterial color={theme.end} />
        </mesh>
        <mesh renderOrder={5}>
          <sphereGeometry args={[1.18, 16, 12]} />
          <meshBasicMaterial
            color={theme.mid}
            transparent
            opacity={0.28}
            depthWrite={false}
          />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]} renderOrder={5}>
          <ringGeometry args={[1.3, 1.56, 40]} />
          <meshBasicMaterial
            color={theme.dot}
            side={THREE.DoubleSide}
            transparent
            opacity={0.85}
            depthWrite={false}
          />
        </mesh>
      </group>

      <LabelSprite
        text={`${theme.label} [${latestPt.col},${latestPt.layer},${latestPt.row}]`}
        position={[liveWorld.x, liveWorld.y + 6.6, liveWorld.z]}
        bg="transparent"
        border="transparent"
        color={theme.labelText}
        height={1.9}
        stemToY={liveWorld.y + 1.4}
        stemColor={theme.dot}
        renderOrder={24}
      />

      <ForecastWhiteTrail3D
        forecast={forecast}
        liveWorldX={liveWorld.x}
        liveWorldY={liveWorld.y}
        liveWorldZ={liveWorld.z}
        tubeRadius={0.24}
        beadRadius={0.24}
        tipLabel={`${theme.label} +12T`}
        tipLabelHeight={1.75}
        tipLabelOffsetY={7.2}
        showSpreadRing
        reducedMotion={reducedMotion}
        renderOrderBase={7}
      />
    </group>
  );
}

/**
 * Single-draw-call merged tapered 3D trajectory tubes + bold white +12W forecast tubes
 * and instanced white tip beacons for ALL visible assets simultaneously.
 * Each asset's tube thickness scales proportionally to its sphere radius (node.radius).
 */
function AllAssetTrails3D({
  nodes,
  trajectoriesById,
  forecastsById,
  visibleIds,
  selectedAssetId,
}: {
  nodes: SphereNode[];
  trajectoriesById: Map<string, ResolvedAssetTrajectory>;
  forecastsById: Map<string, TrajectoryForecastResult>;
  visibleIds: Set<string>;
  selectedAssetId: string | null;
}) {
  const tipMeshRef = useRef<THREE.InstancedMesh>(null);
  const mergedGeometry = useMemo(() => {
    const positions: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];

    const sides = 5;
    const baseColor = new THREE.Color();
    const startColor = new THREE.Color();
    const segColor = new THREE.Color();
    const tangent = new THREE.Vector3();
    const prevTangent = new THREE.Vector3();
    const normal = new THREE.Vector3();
    const binormal = new THREE.Vector3();
    const upRef = new THREE.Vector3();
    const qRot = new THREE.Quaternion();

    let vertexOffset = 0;

    for (const node of nodes) {
      if (!visibleIds.has(node.asset.id)) continue;
      if (node.asset.id === selectedAssetId) continue; // Avoid double-draw with highlighted TrajectoryTrail3D
      const traj = trajectoriesById.get(node.asset.id);
      if (!traj || traj.points.length < 2) continue;

      const rawPts = traj.points.map((p, idx) =>
        idx === traj.points.length - 1
          ? new THREE.Vector3(node.x, node.y, node.z)
          : new THREE.Vector3(cellToWorld(p.col), cellToWorld(p.layer), cellToWorld(p.row))
      );

      // Deduplicate near-identical consecutive points
      const uniquePts: THREE.Vector3[] = [rawPts[0]];
      for (let i = 1; i < rawPts.length; i += 1) {
        if (rawPts[i].distanceToSquared(uniquePts[uniquePts.length - 1]) > 0.015) {
          uniquePts.push(rawPts[i]);
        }
      }
      if (uniquePts.length < 2) continue;

      const curve = new THREE.CatmullRomCurve3(uniquePts, false, 'catmullrom', 0.3);
      const sampleCount = Math.min(28, Math.max(10, uniquePts.length * 2));
      const sampled = curve.getPoints(sampleCount);
      // Pin final vertex to exact sphere center to prevent any floating disconnection
      sampled[sampled.length - 1].set(node.x, node.y, node.z);

      // Proportional tube thickness scaled to sphere size (midpoint reference radius = 2.0)
      const sizeScale = Math.max(0.45, Math.min(2.0, node.radius / 2.0));
      const baseTubeRadius = 0.085 * sizeScale;

      baseColor.set(node.colorHex);
      startColor.set(resolveTrendTrailStartHex(node.asset.change24h));

      const ringDenom = Math.max(1, sampled.length - 1);

      for (let i = 0; i < sampled.length; i += 1) {
        const pt = sampled[i];
        if (i === 0) {
          tangent.subVectors(sampled[1], sampled[0]).normalize();
        } else if (i === sampled.length - 1) {
          tangent.subVectors(sampled[i], sampled[i - 1]).normalize();
        } else {
          tangent.subVectors(sampled[i + 1], sampled[i - 1]).normalize();
        }
        if (tangent.lengthSq() < 0.0001) tangent.set(0, 1, 0);

        if (i === 0) {
          upRef.set(Math.abs(tangent.y) < 0.9 ? 0 : 1, Math.abs(tangent.y) < 0.9 ? 1 : 0, 0);
          normal.crossVectors(tangent, upRef).normalize();
          binormal.crossVectors(tangent, normal).normalize();
        } else {
          qRot.setFromUnitVectors(prevTangent, tangent);
          normal.applyQuaternion(qRot).normalize();
          binormal.crossVectors(tangent, normal).normalize();
        }
        prevTangent.copy(tangent);

        const t = i / ringDenom;
        // Taper gracefully from oldest tail (0.55×) up to live sphere center (1.15×)
        const r = baseTubeRadius * (0.55 + t * 0.6);
        segColor.copy(startColor).lerp(baseColor, t);

        for (let s = 0; s < sides; s += 1) {
          const theta = (s / sides) * Math.PI * 2;
          const cos = Math.cos(theta);
          const sin = Math.sin(theta);
          positions.push(
            pt.x + (normal.x * cos + binormal.x * sin) * r,
            pt.y + (normal.y * cos + binormal.y * sin) * r,
            pt.z + (normal.z * cos + binormal.z * sin) * r
          );
          colors.push(segColor.r, segColor.g, segColor.b);
        }
      }

      for (let i = 0; i < sampled.length - 1; i += 1) {
        const ringA = vertexOffset + i * sides;
        const ringB = vertexOffset + (i + 1) * sides;
        for (let s = 0; s < sides; s += 1) {
          const next = (s + 1) % sides;
          const a = ringA + s;
          const b = ringA + next;
          const c = ringB + s;
          const d = ringB + next;
          indices.push(a, c, b, b, c, d);
        }
      }

      vertexOffset += sampled.length * sides;
    }

    if (positions.length === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    return geo;
  }, [nodes, trajectoriesById, visibleIds, selectedAssetId]);

  const forecastPack = useMemo(() => {
    const positions: number[] = [];
    const indices: number[] = [];
    const tipTransforms: Array<{ x: number; y: number; z: number; scale: number }> = [];

    const sides = 5;
    const tangent = new THREE.Vector3();
    const prevTangent = new THREE.Vector3();
    const normal = new THREE.Vector3();
    const binormal = new THREE.Vector3();
    const upRef = new THREE.Vector3();
    const qRot = new THREE.Quaternion();

    let vertexOffset = 0;

    for (const node of nodes) {
      if (!visibleIds.has(node.asset.id)) continue;
      if (node.asset.id === selectedAssetId) continue; // Selected star draws its own detailed ForecastWhiteTrail3D
      const fc = forecastsById.get(node.asset.id);
      if (!fc || fc.steps.length < 2) continue;

      const worldPts = forecastToWorldOffsets(fc, node.x, node.y, node.z).map(
        (p) => new THREE.Vector3(p.x, p.y, p.z)
      );
      const uniquePts: THREE.Vector3[] = [worldPts[0]];
      for (let i = 1; i < worldPts.length; i += 1) {
        if (worldPts[i].distanceToSquared(uniquePts[uniquePts.length - 1]) > 0.01) {
          uniquePts.push(worldPts[i]);
        }
      }
      if (uniquePts.length < 2) continue;

      const curve = new THREE.CatmullRomCurve3(uniquePts, false, 'catmullrom', 0.3);
      const sampleCount = Math.min(20, Math.max(8, uniquePts.length * 2));
      const sampled = curve.getPoints(sampleCount);
      sampled[0].set(node.x, node.y, node.z);

      const sizeScale = Math.max(0.45, Math.min(2.0, node.radius / 2.0));
      const baseTubeRadius = 0.128 * sizeScale;

      for (let i = 0; i < sampled.length; i += 1) {
        const pt = sampled[i];
        if (i === 0) {
          tangent.subVectors(sampled[1], sampled[0]).normalize();
        } else if (i === sampled.length - 1) {
          tangent.subVectors(sampled[i], sampled[i - 1]).normalize();
        } else {
          tangent.subVectors(sampled[i + 1], sampled[i - 1]).normalize();
        }
        if (tangent.lengthSq() < 0.0001) tangent.set(0, 1, 0);

        if (i === 0) {
          upRef.set(Math.abs(tangent.y) < 0.9 ? 0 : 1, Math.abs(tangent.y) < 0.9 ? 1 : 0, 0);
          normal.crossVectors(tangent, upRef).normalize();
          binormal.crossVectors(tangent, normal).normalize();
        } else {
          qRot.setFromUnitVectors(prevTangent, tangent);
          normal.applyQuaternion(qRot).normalize();
          binormal.crossVectors(tangent, normal).normalize();
        }
        prevTangent.copy(tangent);

        // Bold white tube stays thick and crisp out to the +12W tip
        const r = baseTubeRadius * (0.95 + (i / Math.max(1, sampled.length - 1)) * 0.15);

        for (let s = 0; s < sides; s += 1) {
          const theta = (s / sides) * Math.PI * 2;
          const cos = Math.cos(theta);
          const sin = Math.sin(theta);
          positions.push(
            pt.x + (normal.x * cos + binormal.x * sin) * r,
            pt.y + (normal.y * cos + binormal.y * sin) * r,
            pt.z + (normal.z * cos + binormal.z * sin) * r
          );
        }
      }

      for (let i = 0; i < sampled.length - 1; i += 1) {
        const ringA = vertexOffset + i * sides;
        const ringB = vertexOffset + (i + 1) * sides;
        for (let s = 0; s < sides; s += 1) {
          const next = (s + 1) % sides;
          const a = ringA + s;
          const b = ringA + next;
          const c = ringB + s;
          const d = ringB + next;
          indices.push(a, c, b, b, c, d);
        }
      }

      const tip = sampled[sampled.length - 1];
      tipTransforms.push({ x: tip.x, y: tip.y, z: tip.z, scale: 0.28 * sizeScale });
      vertexOffset += sampled.length * sides;
    }

    if (positions.length === 0) return null;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setIndex(indices);
    return { geo, tipTransforms };
  }, [nodes, forecastsById, visibleIds, selectedAssetId]);

  const tipOctGeo = useMemo(() => new THREE.OctahedronGeometry(1, 0), []);

  useEffect(() => {
    const mesh = tipMeshRef.current;
    if (!mesh || !forecastPack) return;
    const dummy = new THREE.Object3D();
    for (let i = 0; i < forecastPack.tipTransforms.length; i += 1) {
      const tr = forecastPack.tipTransforms[i];
      dummy.position.set(tr.x, tr.y, tr.z);
      dummy.scale.setScalar(tr.scale);
      dummy.rotation.set(0, Math.PI / 4, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [forecastPack]);

  useEffect(() => {
    return () => {
      mergedGeometry?.dispose();
    };
  }, [mergedGeometry]);

  useEffect(() => {
    return () => {
      forecastPack?.geo.dispose();
    };
  }, [forecastPack]);

  useEffect(() => {
    return () => {
      tipOctGeo.dispose();
    };
  }, [tipOctGeo]);

  if (!mergedGeometry && !forecastPack) return null;

  return (
    <group name="all_assets_trajectories_3d_group">
      {mergedGeometry && (
        <mesh geometry={mergedGeometry} name="all_assets_trajectories_3d" renderOrder={2}>
          <meshBasicMaterial
            vertexColors
            transparent
            opacity={selectedAssetId ? 0.24 : 0.72}
            side={THREE.DoubleSide}
            depthWrite={false}
          />
        </mesh>
      )}

      {forecastPack && (
        <>
          <mesh geometry={forecastPack.geo} name="all_assets_forecast_12w_white" renderOrder={6}>
            <meshBasicMaterial
              color="#ffffff"
              transparent
              opacity={selectedAssetId ? 0.32 : 0.94}
              side={THREE.DoubleSide}
              depthWrite={false}
            />
          </mesh>
          <instancedMesh
            key={forecastPack.tipTransforms.length}
            ref={tipMeshRef}
            args={[tipOctGeo, undefined, forecastPack.tipTransforms.length]}
            frustumCulled={false}
            renderOrder={7}
          >
            <meshBasicMaterial
              color="#ffffff"
              transparent
              opacity={selectedAssetId ? 0.38 : 0.98}
              depthWrite={false}
            />
          </instancedMesh>
        </>
      )}
    </group>
  );
}

interface AssetSphereMeshProps {
  node: SphereNode;
  isSelected: boolean;
  isHovered: boolean;
  isNeighbor: boolean;
  isDimmed: boolean;
  freezeBob: boolean;
  showLabel: boolean;
  reducedMotion: boolean;
  sphereGeometry: THREE.SphereGeometry;
  haloGeometry: THREE.SphereGeometry;
  ringGeometry: THREE.RingGeometry;
  tetherGeometry: THREE.CylinderGeometry;
  onHover: (id: string | null) => void;
  onClick: (node: SphereNode) => void;
}

function AssetSphereMesh({
  node,
  isSelected,
  isHovered,
  isNeighbor,
  isDimmed,
  freezeBob,
  showLabel,
  reducedMotion,
  sphereGeometry,
  haloGeometry,
  ringGeometry,
  tetherGeometry,
  onHover,
  onClick,
}: AssetSphereMeshProps) {
  const groupRef = useRef<THREE.Group>(null);
  const haloMatRef = useRef<THREE.ShaderMaterial | null>(null);

  const haloMaterial = useMemo(() => {
    if (node.haloStrength <= 0 && !isSelected && !isNeighbor) return null;
    const auraColor = isSelected
      ? '#38bdf8'
      : isNeighbor
      ? '#a78bfa'
      : node.haloColorHex;
    const auraStrength = isSelected
      ? 0.9
      : isNeighbor
      ? 0.55
      : node.haloStrength * 0.7;

    return new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: HALO_VERTEX_SHADER,
      fragmentShader: HALO_FRAGMENT_SHADER,
      uniforms: {
        uColor: { value: new THREE.Color(auraColor) },
        uIntensity: { value: auraStrength },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.FrontSide,
    });
  }, [node.haloStrength, node.haloColorHex, isSelected, isNeighbor]);

  useEffect(() => {
    haloMatRef.current = haloMaterial;
    return () => {
      haloMaterial?.dispose();
    };
  }, [haloMaterial]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (groupRef.current && !reducedMotion && !freezeBob) {
      const bob = Math.sin(t * 1.15 + node.phaseOffset) * 0.22;
      groupRef.current.position.y = node.y + bob;
    } else if (groupRef.current) {
      groupRef.current.position.y = node.y;
    }

    if (haloMatRef.current && !reducedMotion && node.haloStrength > 0) {
      const pulse = 0.86 + 0.14 * Math.sin(t * 2.1 + node.phaseOffset);
      const base = isSelected ? 0.9 : isNeighbor ? 0.55 : node.haloStrength * 0.7;
      haloMatRef.current.uniforms.uIntensity.value = isDimmed ? base * 0.18 : base * pulse;
    }
  });

  const activeScale = isSelected ? 1.14 : isHovered ? 1.08 : isNeighbor ? 1.04 : 1;
  const shellOpacity = isDimmed ? 0.12 : isSelected ? 0.56 : 0.4;
  const dropHeight = Math.max(0.2, node.y - -HALF_WORLD - node.radius * 0.72);
  const dropCenterY = -HALF_WORLD + dropHeight / 2 + 0.04;

  return (
    <group>
      {!isSelected && !isHovered && !isDimmed && (
        <>
          <mesh
            geometry={ringGeometry}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[node.x, -HALF_WORLD + 0.05, node.z]}
            scale={[node.radius * 0.65, node.radius * 0.65, 1]}
          >
            <meshBasicMaterial color={node.colorHex} transparent opacity={0.28} depthWrite={false} />
          </mesh>
          <mesh
            geometry={tetherGeometry}
            position={[node.x, dropCenterY, node.z]}
            scale={[0.7, dropHeight, 0.7]}
          >
            <meshBasicMaterial color={node.colorHex} transparent opacity={0.14} depthWrite={false} />
          </mesh>
        </>
      )}

      <group
        ref={groupRef}
        position={[node.x, node.y, node.z]}
        scale={[activeScale, activeScale, activeScale]}
      >
        {/* Crisp opaque nucleus core dot so every sphere stays visible above dense Waypoint lines */}
        <mesh
          geometry={sphereGeometry}
          scale={[
            node.radius * (isDimmed ? 0.22 : 0.29),
            node.radius * (isDimmed ? 0.22 : 0.29),
            node.radius * (isDimmed ? 0.22 : 0.29),
          ]}
          renderOrder={5}
        >
          {isDimmed ? (
            <meshBasicMaterial key="core-dim" color={node.colorHex} transparent opacity={0.35} depthWrite={false} />
          ) : (
            <meshBasicMaterial key="core-solid" color={node.colorHex} depthWrite />
          )}
        </mesh>

        <mesh
          geometry={sphereGeometry}
          scale={[node.radius, node.radius, node.radius]}
          renderOrder={4}
          onPointerOver={(e) => {
            e.stopPropagation();
            onHover(node.asset.id);
            document.body.style.cursor = 'pointer';
          }}
          onPointerOut={(e) => {
            e.stopPropagation();
            onHover(null);
            document.body.style.cursor = 'auto';
          }}
          onClick={(e) => {
            if (e.delta > 5) return;
            e.stopPropagation();
            onClick(node);
          }}
        >
          <meshPhysicalMaterial
            color={node.colorHex}
            roughness={0.14}
            metalness={0.16}
            clearcoat={0.75}
            clearcoatRoughness={0.12}
            emissive={node.colorHex}
            emissiveIntensity={
              isDimmed
                ? 0.08
                : isSelected
                ? node.emissiveIntensity + 0.55
                : isHovered
                ? node.emissiveIntensity + 0.35
                : node.emissiveIntensity
            }
            transparent
            opacity={shellOpacity}
            depthWrite={false}
          />
        </mesh>

        {haloMaterial && (
          <mesh
            geometry={haloGeometry}
            material={haloMaterial}
            scale={[node.radius * 1.42, node.radius * 1.42, node.radius * 1.42]}
            renderOrder={4}
          />
        )}

        {isSelected && (
          <mesh rotation={[Math.PI / 2, 0, 0]} scale={[node.radius * 1.52, node.radius * 1.52, 1]}>
            <ringGeometry args={[0.93, 1.0, 48]} />
            <meshBasicMaterial color="#38bdf8" side={THREE.DoubleSide} transparent opacity={0.92} />
          </mesh>
        )}

        {(showLabel || isHovered || isSelected || isNeighbor) && !isDimmed && (
          <LabelSprite
            text={
              isHovered || isSelected
                ? `${node.asset.symbol} [${node.col},${node.layer},${node.row}]`
                : node.asset.symbol
            }
            position={[0, node.radius + 1.75, 0]}
            bg={
              isSelected
                ? 'rgba(11, 23, 41, 0.95)'
                : isNeighbor
                ? 'rgba(22, 16, 41, 0.94)'
                : isHovered
                ? 'rgba(11, 18, 32, 0.95)'
                : 'rgba(7, 12, 22, 0.90)'
            }
            border={
              isSelected
                ? 'rgba(56, 189, 248, 0.95)'
                : isNeighbor
                ? 'rgba(167, 139, 250, 0.85)'
                : isHovered
                ? 'rgba(148, 163, 184, 0.90)'
                : 'rgba(71, 85, 105, 0.72)'
            }
            color={
              isSelected
                ? '#7dd3fc'
                : isNeighbor
                ? '#ddd6fe'
                : '#f1f5f9'
            }
            height={isSelected || isHovered ? 2.25 : 1.9}
            renderOrder={isSelected ? 30 : isHovered ? 26 : 20}
          />
        )}
      </group>
    </group>
  );
}

interface DarkGeometrySceneProps {
  nodes: SphereNode[];
  visibleIds: Set<string>;
  highlightMetric: HighlightMetric;
  subdivisions: CubeSubdivision;
  showInteriorGrid: boolean;
  selectedAssetId: string | null;
  hoveredAssetId: string | null;
  activeTrajectory: ResolvedAssetTrajectory | null;
  activeForecast: TrajectoryForecastResult | null;
  activeNeighbors: NeighborCorrelation[];
  showConstellation: boolean;
  showAllTrajectories: boolean;
  showSubClusterTrails: boolean;
  subClusterTrajectories: SubClusterTrajectoryItem[];
  allTrajectoriesById: Map<string, ResolvedAssetTrajectory>;
  allForecastsById: Map<string, TrajectoryForecastResult>;
  constellationTrajectory: ResolvedConstellationTrajectory;
  constellationForecast: TrajectoryForecastResult;
  showAllLabels: boolean;
  isSoftwareGl: boolean;
  reducedMotion: boolean;
  focusGoal: { position: THREE.Vector3; target: THREE.Vector3 } | null;
  onGoalComplete: () => void;
  onCancelGoal: () => void;
  onHover: (id: string | null) => void;
  onSphereClick: (node: SphereNode) => void;
  onSelectCluster: (category: AssetCategory) => void;
}

function DarkGeometryScene({
  nodes,
  visibleIds,
  highlightMetric,
  subdivisions,
  showInteriorGrid,
  selectedAssetId,
  hoveredAssetId,
  activeTrajectory,
  activeForecast,
  activeNeighbors,
  showConstellation,
  showAllTrajectories,
  showSubClusterTrails,
  subClusterTrajectories,
  allTrajectoriesById,
  allForecastsById,
  constellationTrajectory,
  constellationForecast,
  showAllLabels,
  isSoftwareGl,
  reducedMotion,
  focusGoal,
  onGoalComplete,
  onCancelGoal,
  onHover,
  onSphereClick,
  onSelectCluster,
}: DarkGeometrySceneProps) {
  const controlsRef = useRef<OrbitControlsImpl | null>(null);

  const sharedGeometries = useMemo(() => {
    return {
      sphere: new THREE.SphereGeometry(1, 24, 20),
      halo: new THREE.SphereGeometry(1, 18, 14),
      ring: new THREE.RingGeometry(0.84, 1.0, 32),
      tether: new THREE.CylinderGeometry(0.04, 0.04, 1, 6),
    };
  }, []);

  useEffect(() => {
    return () => {
      sharedGeometries.sphere.dispose();
      sharedGeometries.halo.dispose();
      sharedGeometries.ring.dispose();
      sharedGeometries.tether.dispose();
    };
  }, [sharedGeometries]);

  const topIds = useMemo(() => {
    const filtered = nodes.filter((n) => visibleIds.has(n.asset.id));
    const sorted = [...filtered].sort((a, b) =>
      highlightMetric === 'ps'
        ? b.asset.sv.ps - a.asset.sv.ps
        : b.asset.liquidityUsd - a.asset.liquidityUsd
    );
    return new Set(sorted.slice(0, 5).map((n) => n.asset.id));
  }, [nodes, visibleIds, highlightMetric]);

  const neighborIds = useMemo(
    () => new Set(activeNeighbors.map((nb) => nb.node.asset.id)),
    [activeNeighbors]
  );

  const activeNode = useMemo(() => {
    const id = selectedAssetId ?? hoveredAssetId;
    if (!id) return null;
    return nodes.find((n) => n.asset.id === id) ?? null;
  }, [nodes, selectedAssetId, hoveredAssetId]);

  const selectedNode = useMemo(() => {
    if (!selectedAssetId) return null;
    return nodes.find((n) => n.asset.id === selectedAssetId) ?? null;
  }, [nodes, selectedAssetId]);

  return (
    <>
      <color attach="background" args={['#05080f']} />
      <fogExp2 attach="fog" args={['#05080f', 0.003]} />

      <ProceduralEnvironment />

      <hemisphereLight args={['#c2dcf7', '#0f172a', 0.85]} />
      <directionalLight position={[65, 85, 60]} intensity={2.4} color="#ffffff" />
      <directionalLight position={[-65, -35, -60]} intensity={1.15} color="#38bdf8" />
      <pointLight position={[0, 14, 0]} intensity={1.6} distance={115} color="#818cf8" />

      <CaroRubikGrid subdivisions={subdivisions} showInteriorGrid={showInteriorGrid} />

      {activeNode && <AxisProjectionRays node={activeNode} />}

      {/* When Waypoints is OFF, render individual crystal trails; when Waypoints is ON, hide them to focus on spheres, sub-clusters, and constellation */}
      {!showAllTrajectories && (
        <AllAssetTrails3D
          nodes={nodes}
          trajectoriesById={allTrajectoriesById}
          forecastsById={allForecastsById}
          visibleIds={visibleIds}
          selectedAssetId={selectedAssetId}
        />
      )}
      {!showAllTrajectories && selectedNode && activeTrajectory && activeForecast && (
        <TrajectoryTrail3D
          node={selectedNode}
          trajectory={activeTrajectory}
          forecast={activeForecast}
          currentColorHex={selectedNode.colorHex}
          reducedMotion={reducedMotion}
        />
      )}
      {selectedNode && activeNeighbors.length > 0 && (
        <NeighborCorrelationBeams node={selectedNode} neighbors={activeNeighbors} />
      )}
      {showSubClusterTrails &&
        subClusterTrajectories.map((item) => (
          <SubClusterTrail3D
            key={item.category}
            category={item.category}
            nodes={item.nodes}
            trajectory={item.trajectory}
            forecast={item.forecast}
            reducedMotion={reducedMotion}
            onSelectCluster={onSelectCluster}
          />
        ))}
      {showConstellation && (
        <ConstellationTrail3D
          trajectory={constellationTrajectory}
          forecast={constellationForecast}
          nodes={nodes}
          reducedMotion={reducedMotion}
        />
      )}

      <group name="asset_spheres_volume">
        {nodes.map((node) => {
          const isVisible = visibleIds.has(node.asset.id);
          const isSelected = selectedAssetId === node.asset.id;
          const isHovered = hoveredAssetId === node.asset.id;
          const isNeighbor = selectedAssetId !== null && neighborIds.has(node.asset.id);
          return (
            <AssetSphereMesh
              key={node.asset.id}
              node={node}
              isSelected={isSelected}
              isHovered={isHovered}
              isNeighbor={isNeighbor}
              isDimmed={!isVisible}
              freezeBob={!showAllTrajectories || isSelected}
              showLabel={showAllLabels || topIds.has(node.asset.id)}
              reducedMotion={reducedMotion}
              sphereGeometry={sharedGeometries.sphere}
              haloGeometry={sharedGeometries.halo}
              ringGeometry={sharedGeometries.ring}
              tetherGeometry={sharedGeometries.tether}
              onHover={onHover}
              onClick={onSphereClick}
            />
          );
        })}
      </group>

      <OrbitControls
        ref={controlsRef}
        makeDefault
        enableDamping={!isSoftwareGl && !reducedMotion}
        dampingFactor={0.06}
        enablePan
        enableZoom
        enableRotate
        minDistance={12}
        maxDistance={220}
        minPolarAngle={0.08}
        maxPolarAngle={Math.PI - 0.08}
        target={[DEFAULT_CAMERA_TARGET.x, DEFAULT_CAMERA_TARGET.y, DEFAULT_CAMERA_TARGET.z]}
        onStart={onCancelGoal}
      />

      <CameraRig
        controlsRef={controlsRef}
        focusGoal={focusGoal}
        onGoalComplete={onGoalComplete}
        reducedMotion={reducedMotion}
      />
    </>
  );
}

export function DarkGeometryView({
  assets,
  selectedAssetId,
  onSelectAsset,
  onOpenDetail,
}: DarkGeometryViewProps) {
  const [glInfo] = useState(() => detectWebGLSupport());
  const [contextLost, setContextLost] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [hoveredAssetId, setHoveredAssetId] = useState<string | null>(null);
  const [showAllLabels, setShowAllLabels] = useState(false);
  const [showInteriorGrid, setShowInteriorGrid] = useState(true);
  const [subdivisions, setSubdivisions] = useState<CubeSubdivision>(8);
  const [enabledCategories, setEnabledCategories] = useState<Record<AssetCategory, boolean>>({
    [AssetCategory.CRYPTO]: true,
    [AssetCategory.DEFI]: true,
    [AssetCategory.TRADFI]: true,
  });
  const [showSubClusterTrails, setShowSubClusterTrails] = useState(false);
  const [showIndicatorGuide, setShowIndicatorGuide] = useState(false);
  const [deepDataOnly, setDeepDataOnly] = useState(false);
  const [highlightMetric, setHighlightMetric] = useState<HighlightMetric>('ps');
  const [panelCollapsed, setPanelCollapsed] = useState(false);
  const [showConstellation, setShowConstellation] = useState(false);
  const [showAllTrajectories, setShowAllTrajectories] = useState(false);
  const [constellationCollapsed, setConstellationCollapsed] = useState(false);
  const [panelScope, setPanelScope] = useState<ClusterScope>('ALL');
  const [assetSearch, setAssetSearch] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [historyFile, setHistoryFile] = useState<TrajectoryHistoryFile>(() =>
    loadLocalTrajectoryHistory()
  );
  const [isSyncingWeekly, setIsSyncingWeekly] = useState(false);
  const [historySyncNote, setHistorySyncNote] = useState<string | null>(null);
  const [focusGoal, setFocusGoal] = useState<{
    position: THREE.Vector3;
    target: THREE.Vector3;
  } | null>(null);

  const weeklySyncInFlightRef = useRef(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  useEffect(() => {
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, []);

  const nodes = useMemo(() => buildSphereNodes(assets), [assets]);

  const searchMatches = useMemo(() => {
    const q = assetSearch.trim().toLowerCase();
    if (!q) return [];
    const matched = nodes.filter((node) => {
      const a = node.asset;
      return (
        a.symbol.toLowerCase().includes(q) ||
        a.name.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q) ||
        (a.layer ?? '').toLowerCase().includes(q)
      );
    });
    matched.sort((a, b) => {
      const aSym = a.asset.symbol.toLowerCase();
      const bSym = b.asset.symbol.toLowerCase();
      const aExact = aSym === q ? 0 : aSym.startsWith(q) ? 1 : 2;
      const bExact = bSym === q ? 0 : bSym.startsWith(q) ? 1 : 2;
      if (aExact !== bExact) return aExact - bExact;
      return b.asset.sv.ps - a.asset.sv.ps;
    });
    return matched.slice(0, 8);
  }, [nodes, assetSearch]);

  // Sync weekly (1w) klines from Binance API Free strictly ONCE per UTC week (Monday 00:00)
  const triggerWeeklySync = useCallback(
    async (force = false) => {
      if (weeklySyncInFlightRef.current || nodes.length === 0) return;
      if (!force && !isWeeklySyncNeeded(historyFile)) return;

      weeklySyncInFlightRef.current = true;
      setIsSyncingWeekly(true);
      try {
        const result = await syncWeeklyTrajectoryFromBinance(historyFile, nodes, { force });
        if (!result.skipped) {
          setHistoryFile(result.history);
          saveLocalTrajectoryHistory(result.history);
          if (result.fetchedBinanceCount > 0) {
            setHistorySyncNote(
              `Đã cập nhật nến tuần (1w) cho ${result.fetchedBinanceCount} mã Binance.`
            );
          }
        }
      } finally {
        setIsSyncingWeekly(false);
        weeklySyncInFlightRef.current = false;
      }
    },
    [historyFile, nodes]
  );

  // Trigger initial weekly Binance sync once live assets are ready (runs once every Monday UTC)
  const autoSyncedOnceRef = useRef(false);
  useEffect(() => {
    if (autoSyncedOnceRef.current || nodes.length === 0) return;
    const hasBinanceNodes = nodes.some((n) => n.asset.binanceSymbol);
    if (!hasBinanceNodes) return;
    autoSyncedOnceRef.current = true;
    if (isWeeklySyncNeeded(historyFile)) {
      void triggerWeeklySync(false);
    }
  }, [nodes, historyFile, triggerWeeklySync]);

  const categoryCounts = useMemo(() => {
    const counts: Record<AssetCategory, number> = {
      [AssetCategory.CRYPTO]: 0,
      [AssetCategory.DEFI]: 0,
      [AssetCategory.TRADFI]: 0,
    };
    for (const node of nodes) {
      counts[node.asset.category] += 1;
    }
    return counts;
  }, [nodes]);

  const activeUniverseNodes = useMemo(
    () => nodes.filter((node) => enabledCategories[node.asset.category]),
    [nodes, enabledCategories]
  );

  const visibleIds = useMemo(() => {
    const ids = new Set<string>();
    for (const node of activeUniverseNodes) {
      if (deepDataOnly && !node.asset.sv.isDeepData) continue;
      ids.add(node.asset.id);
    }
    return ids;
  }, [activeUniverseNodes, deepDataOnly]);

  const activeNode = useMemo(() => {
    const targetId = hoveredAssetId ?? selectedAssetId;
    if (!targetId) return null;
    return activeUniverseNodes.find((n) => n.asset.id === targetId) ?? null;
  }, [activeUniverseNodes, hoveredAssetId, selectedAssetId]);

  const selectedNode = useMemo(
    () =>
      selectedAssetId
        ? activeUniverseNodes.find((n) => n.asset.id === selectedAssetId) ?? null
        : null,
    [activeUniverseNodes, selectedAssetId]
  );

  const activeTrajectory = useMemo(() => {
    if (!selectedNode) return null;
    return resolveAssetTrajectory(selectedNode, historyFile);
  }, [selectedNode, historyFile]);

  const allTrajectoriesById = useMemo(() => {
    const map = new Map<string, ResolvedAssetTrajectory>();
    for (const node of activeUniverseNodes) {
      map.set(node.asset.id, resolveAssetTrajectory(node, historyFile));
    }
    return map;
  }, [activeUniverseNodes, historyFile]);

  const allForecastsById = useMemo(() => {
    const map = new Map<string, TrajectoryForecastResult>();
    for (const node of activeUniverseNodes) {
      const traj = allTrajectoriesById.get(node.asset.id);
      map.set(
        node.asset.id,
        computeAssetForecast(
          traj?.points ?? [],
          { col: node.col, layer: node.layer, row: node.row },
          {
            ps: node.asset.sv.ps,
            kappa: node.asset.sv.kappa,
            hamiltonian: node.asset.sv.hamiltonian,
            fAsset: node.asset.sv.fAsset,
            mDir: node.asset.sv.mDir,
          }
        )
      );
    }
    return map;
  }, [activeUniverseNodes, allTrajectoriesById]);

  const activeForecast = useMemo(() => {
    if (!selectedNode) return null;
    return allForecastsById.get(selectedNode.asset.id) ?? null;
  }, [selectedNode, allForecastsById]);

  const constellationTrajectory = useMemo(
    () => resolveConstellationTrajectory(activeUniverseNodes, historyFile),
    [activeUniverseNodes, historyFile]
  );

  const constellationForecast = useMemo(
    () => computeConstellationForecast(constellationTrajectory.points, { isSubCluster: false }),
    [constellationTrajectory.points]
  );

  const subClusterTrajectories = useMemo<SubClusterTrajectoryItem[]>(() => {
    const list: SubClusterTrajectoryItem[] = [];
    for (const cat of CATEGORY_ORDER) {
      if (!enabledCategories[cat]) continue;
      const catNodes = activeUniverseNodes.filter((n) => n.asset.category === cat);
      if (catNodes.length === 0) continue;
      const trajectory = resolveConstellationTrajectory(catNodes, historyFile);
      list.push({
        category: cat,
        nodes: catNodes,
        trajectory,
        forecast: computeConstellationForecast(trajectory.points, { isSubCluster: true }),
      });
    }
    return list;
  }, [activeUniverseNodes, enabledCategories, historyFile]);

  const activeNeighbors = useMemo<NeighborCorrelation[]>(() => {
    if (!selectedNode) return [];
    const list: NeighborCorrelation[] = [];
    for (const other of activeUniverseNodes) {
      if (other.asset.id === selectedNode.asset.id) continue;
      const dx = other.col - selectedNode.col;
      const dy = other.layer - selectedNode.layer;
      const dz = other.row - selectedNode.row;
      const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
      list.push({
        node: other,
        distance,
        deltaPs: other.asset.sv.ps - selectedNode.asset.sv.ps,
        sameCategory: other.asset.category === selectedNode.asset.category,
      });
    }
    list.sort((a, b) => a.distance - b.distance);
    return list.slice(0, 3);
  }, [activeUniverseNodes, selectedNode]);

  const marketStats = useMemo(() => {
    if (nodes.length === 0) {
      return { avgPs: 0, fMkt: 0, psRanks: new Map<string, number>(), liqRanks: new Map<string, number>() };
    }
    const avgPs = nodes.reduce((s, n) => s + n.asset.sv.ps, 0) / nodes.length;
    const fMkt = nodes.reduce((s, n) => s + n.asset.sv.fAsset, 0) / nodes.length;

    const byPs = [...nodes].sort((a, b) => b.asset.sv.ps - a.asset.sv.ps);
    const byLiq = [...nodes].sort((a, b) => b.asset.liquidityUsd - a.asset.liquidityUsd);

    const psRanks = new Map<string, number>();
    const liqRanks = new Map<string, number>();
    byPs.forEach((n, idx) => psRanks.set(n.asset.id, idx + 1));
    byLiq.forEach((n, idx) => liqRanks.set(n.asset.id, idx + 1));

    return { avgPs, fMkt, psRanks, liqRanks };
  }, [nodes]);

  const handleResetView = useCallback(() => {
    setFocusGoal({
      position: DEFAULT_CAMERA_POS.clone(),
      target: DEFAULT_CAMERA_TARGET.clone(),
    });
  }, []);

  const handleFocusSelected = useCallback(() => {
    if (!selectedNode) return;
    TEMP_TARGET_POS.set(selectedNode.x, selectedNode.y, selectedNode.z);
    TEMP_CAM_POS.set(selectedNode.x + 22, selectedNode.y + 14, selectedNode.z + 28);
    setFocusGoal({
      position: TEMP_CAM_POS.clone(),
      target: TEMP_TARGET_POS.clone(),
    });
  }, [selectedNode]);

  const availableScopes = useMemo<ClusterScopeOption[]>(() => {
    const scopes: ClusterScopeOption[] = [];
    if (showConstellation || showAllTrajectories || subClusterTrajectories.length > 1) {
      scopes.push({
        scope: 'ALL',
        label: 'Chùm sao',
        count: activeUniverseNodes.length,
        dotColor: '#fbbf24',
      });
    }
    for (const item of subClusterTrajectories) {
      scopes.push({
        scope: item.category,
        label: SUB_CLUSTER_THEME[item.category].label,
        count: item.nodes.length,
        dotColor: SUB_CLUSTER_THEME[item.category].dot,
      });
    }
    return scopes;
  }, [activeUniverseNodes.length, showAllTrajectories, showConstellation, subClusterTrajectories]);

  const effectivePanelScope = useMemo<ClusterScope>(() => {
    if (panelScope === 'ALL') {
      if (
        !showConstellation &&
        !showAllTrajectories &&
        subClusterTrajectories.length === 1
      ) {
        return subClusterTrajectories[0].category;
      }
      return 'ALL';
    }
    const stillExists = subClusterTrajectories.some((item) => item.category === panelScope);
    if (stillExists) return panelScope;
    return 'ALL';
  }, [panelScope, showAllTrajectories, showConstellation, subClusterTrajectories]);

  const activeClusterPanelData = useMemo(() => {
    if (effectivePanelScope !== 'ALL') {
      const matched = subClusterTrajectories.find((item) => item.category === effectivePanelScope);
      if (matched) {
        return {
          nodes: matched.nodes,
          trajectory: matched.trajectory,
          forecast: matched.forecast,
        };
      }
    }
    return {
      nodes: activeUniverseNodes,
      trajectory: constellationTrajectory,
      forecast: constellationForecast,
    };
  }, [
    activeUniverseNodes,
    constellationForecast,
    constellationTrajectory,
    effectivePanelScope,
    subClusterTrajectories,
  ]);

  const handleToggleCategory = useCallback(
    (category: AssetCategory) => {
      setEnabledCategories((prev) => {
        const nextVal = !prev[category];
        if (!nextVal) {
          if (selectedAssetId) {
            const selected = nodes.find((n) => n.asset.id === selectedAssetId);
            if (selected && selected.asset.category === category) {
              onSelectAsset(null);
              setPanelCollapsed(false);
            }
          }
          if (panelScope === category) {
            setPanelScope('ALL');
          }
        }
        return { ...prev, [category]: nextVal };
      });
    },
    [nodes, onSelectAsset, panelScope, selectedAssetId]
  );

  const handleSelectSubCluster = useCallback(
    (category: AssetCategory) => {
      setEnabledCategories((prev) =>
        prev[category] ? prev : { ...prev, [category]: true }
      );
      setShowSubClusterTrails(true);
      onSelectAsset(null);
      setPanelCollapsed(false);
      setPanelScope(category);
      setConstellationCollapsed(false);

      const catNodes = nodes.filter((n) => n.asset.category === category);
      if (catNodes.length > 0) {
        let sx = 0;
        let sy = 0;
        let sz = 0;
        for (const n of catNodes) {
          sx += n.x;
          sy += n.y;
          sz += n.z;
        }
        const inv = 1 / catNodes.length;
        TEMP_TARGET_POS.set(sx * inv, sy * inv, sz * inv);
        TEMP_CAM_POS.set(sx * inv + 48, sy * inv + 34, sz * inv + 66);
        setFocusGoal({
          position: TEMP_CAM_POS.clone(),
          target: TEMP_TARGET_POS.clone(),
        });
      }
    },
    [nodes, onSelectAsset]
  );

  const handleSphereClick = useCallback(
    (node: SphereNode) => {
      setEnabledCategories((prev) =>
        prev[node.asset.category] ? prev : { ...prev, [node.asset.category]: true }
      );
      setShowAllTrajectories(false);
      onSelectAsset(node.asset.id);
      setPanelCollapsed(false);
      TEMP_TARGET_POS.set(node.x, node.y, node.z);
      TEMP_CAM_POS.set(node.x + 28, node.y + 18, node.z + 36);
      setFocusGoal({
        position: TEMP_CAM_POS.clone(),
        target: TEMP_TARGET_POS.clone(),
      });
    },
    [onSelectAsset]
  );

  const handleToggleWaypoints = useCallback(() => {
    const next = !showAllTrajectories;
    setShowAllTrajectories(next);
    if (next) {
      setShowConstellation(true);
      setShowSubClusterTrails(true);
      setPanelScope('ALL');
      onSelectAsset(null);
      setPanelCollapsed(false);
      setConstellationCollapsed(false);
      setFocusGoal({
        position: DEFAULT_CAMERA_POS.clone(),
        target: DEFAULT_CAMERA_TARGET.clone(),
      });
    }
  }, [onSelectAsset, showAllTrajectories]);

  const handleToggleConstellation = useCallback(() => {
    if (showAllTrajectories) {
      // Exit Waypoints (restore individual crystal trajectories) and keep Constellation + Panel active
      setShowAllTrajectories(false);
      setShowConstellation(true);
      setPanelScope('ALL');
      onSelectAsset(null);
      setPanelCollapsed(false);
      setConstellationCollapsed(false);
      setFocusGoal({
        position: DEFAULT_CAMERA_POS.clone(),
        target: DEFAULT_CAMERA_TARGET.clone(),
      });
      return;
    }

    const next = !showConstellation;
    setShowConstellation(next);
    if (next) {
      setPanelScope('ALL');
      onSelectAsset(null);
      setPanelCollapsed(false);
      setConstellationCollapsed(false);
      setFocusGoal({
        position: DEFAULT_CAMERA_POS.clone(),
        target: DEFAULT_CAMERA_TARGET.clone(),
      });
    } else if (!showSubClusterTrails) {
      setConstellationCollapsed(false);
    } else if (panelScope === 'ALL' && subClusterTrajectories.length > 0) {
      setPanelScope(subClusterTrajectories[0].category);
    }
  }, [
    onSelectAsset,
    panelScope,
    showAllTrajectories,
    showConstellation,
    showSubClusterTrails,
    subClusterTrajectories,
  ]);

  const handleToggleSubClusterTrails = useCallback(() => {
    const next = !showSubClusterTrails;
    setShowSubClusterTrails(next);
    if (next) {
      onSelectAsset(null);
      setPanelCollapsed(false);
      setConstellationCollapsed(false);
      if (!showConstellation && panelScope === 'ALL' && subClusterTrajectories.length > 0) {
        setPanelScope(subClusterTrajectories[0].category);
      }
    } else if (panelScope !== 'ALL') {
      setPanelScope('ALL');
    }
  }, [
    onSelectAsset,
    panelScope,
    showConstellation,
    showSubClusterTrails,
    subClusterTrajectories,
  ]);

  const handleClearSelection = useCallback(() => {
    setPanelCollapsed(false);
    onSelectAsset(null);
  }, [onSelectAsset]);

  const handleCloseConstellation = useCallback(() => {
    setShowConstellation(false);
    setShowAllTrajectories(false);
    setShowSubClusterTrails(false);
    setPanelScope('ALL');
    setConstellationCollapsed(false);
  }, []);

  const handleSelectNeighbor = useCallback(
    (assetId: string) => {
      const target = nodes.find((n) => n.asset.id === assetId);
      if (target) handleSphereClick(target);
    },
    [nodes, handleSphereClick]
  );

  const handleCancelGoal = useCallback(() => {
    setFocusGoal(null);
  }, []);

  const handleCreated = useCallback(({ gl }: { gl: THREE.WebGLRenderer }) => {
    const canvas = gl.domElement;
    const onLost = (e: Event) => {
      e.preventDefault();
      setContextLost(true);
    };
    const onRestored = () => {
      setContextLost(false);
    };
    canvas.addEventListener('webglcontextlost', onLost, false);
    canvas.addEventListener('webglcontextrestored', onRestored, false);
  }, []);

  const totalHistoryPoints = selectedNode
    ? (historyFile.assets[selectedNode.asset.id]?.length ?? 0)
    : 0;
  const hasSelection = selectedNode !== null && activeTrajectory !== null;
  const hasClusterPanelSource =
    (showConstellation || showSubClusterTrails || showAllTrajectories) &&
    activeClusterPanelData.nodes.length > 0;
  const showExpandedPanel = hasSelection && !panelCollapsed;
  const showExpandedConstellationPanel =
    hasClusterPanelSource && !hasSelection && !constellationCollapsed;
  const anyRightPanelOpen = showExpandedPanel || showExpandedConstellationPanel;
  const activeScopeChipLabel =
    effectivePanelScope === 'ALL'
      ? 'Chùm sao'
      : `Cụm ${SUB_CLUSTER_THEME[effectivePanelScope].label}`;

  if (!glInfo.supported) {
    return (
      <div className="rounded-2xl bg-[#070c16] border border-slate-800 text-slate-200 p-10 text-center space-y-2">
        <p className="text-sm font-semibold">Trình duyệt chưa hỗ trợ WebGL 3D</p>
        <p className="text-xs text-slate-400">
          Vui lòng bật tăng tốc phần cứng (Hardware Acceleration) hoặc sử dụng trình duyệt hiện đại để xem không gian Hình học tối.
        </p>
      </div>
    );
  }

  return (
    <section
      aria-label="Không gian 3D Hình học tối 256x256x256"
      className="relative w-full h-[calc(100vh-11.5rem)] min-h-[560px] max-h-[840px] rounded-2xl overflow-hidden border border-slate-800 bg-[#05080f] shadow-lg"
    >
      {contextLost ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#05080f] text-slate-200 p-6 text-center space-y-3 z-30">
          <p className="text-sm font-semibold">Kết nối WebGL tạm gián đoạn</p>
          <p className="text-xs text-slate-400 max-w-sm">
            Đồ họa 3D đã bị tạm dừng bởi trình duyệt. Vui lòng thử tải lại khung hình.
          </p>
          <button
            type="button"
            onClick={() => setContextLost(false)}
            className="px-4 py-2 rounded-lg bg-slate-100 text-slate-900 text-xs font-medium cursor-pointer"
          >
            Khôi phục 3D
          </button>
        </div>
      ) : (
        <Canvas
          role="img"
          aria-label="Biểu đồ 3D các tinh cầu trong suốt phân bố trong khối Rubik 256×256×256"
          dpr={glInfo.isSoftwareGl ? 1 : [1, 2]}
          camera={{
            position: [DEFAULT_CAMERA_POS.x, DEFAULT_CAMERA_POS.y, DEFAULT_CAMERA_POS.z],
            fov: 42,
            near: 0.5,
            far: 520,
          }}
          gl={{
            antialias: !glInfo.isSoftwareGl,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.12,
          }}
          onCreated={handleCreated}
        >
          <DarkGeometryScene
            nodes={activeUniverseNodes}
            visibleIds={visibleIds}
            highlightMetric={highlightMetric}
            subdivisions={subdivisions}
            showInteriorGrid={showInteriorGrid}
            selectedAssetId={selectedAssetId}
            hoveredAssetId={hoveredAssetId}
            activeTrajectory={hasSelection ? activeTrajectory : null}
            activeForecast={hasSelection ? activeForecast : null}
            activeNeighbors={hasSelection ? activeNeighbors : []}
            showConstellation={showConstellation && activeUniverseNodes.length > 0}
            showAllTrajectories={showAllTrajectories}
            showSubClusterTrails={showSubClusterTrails}
            subClusterTrajectories={subClusterTrajectories}
            allTrajectoriesById={allTrajectoriesById}
            allForecastsById={allForecastsById}
            constellationTrajectory={constellationTrajectory}
            constellationForecast={constellationForecast}
            showAllLabels={showAllLabels}
            isSoftwareGl={glInfo.isSoftwareGl}
            reducedMotion={reducedMotion}
            focusGoal={focusGoal}
            onGoalComplete={handleCancelGoal}
            onCancelGoal={handleCancelGoal}
            onHover={setHoveredAssetId}
            onSphereClick={handleSphereClick}
            onSelectCluster={handleSelectSubCluster}
          />
        </Canvas>
      )}

      {/* Top-Left Asset Search & Hover Readout Stack (idle Rubik summary text removed per user request) */}
      <div className="pointer-events-none absolute top-4 left-4 z-20 flex flex-col gap-2 w-[264px] sm:w-[296px] max-w-[calc(100vw-3rem)]">
        {/* Asset Search Input & Dropdown */}
        <div className="pointer-events-auto relative">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
            <input
              type="text"
              value={assetSearch}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => {
                window.setTimeout(() => setSearchFocused(false), 120);
              }}
              onChange={(e) => {
                setAssetSearch(e.target.value);
                setSearchFocused(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setAssetSearch('');
                  setSearchFocused(false);
                } else if (e.key === 'Enter' && searchMatches.length > 0) {
                  e.preventDefault();
                  const first = searchMatches[0];
                  handleSphereClick(first);
                  setAssetSearch('');
                  setSearchFocused(false);
                }
              }}
              placeholder="Tìm mã / tên tài sản..."
              aria-label="Tìm tài sản trong khối 3D"
              className="w-full pl-8 pr-8 py-2 rounded-xl bg-[#070c16]/94 border border-slate-700/80 text-xs text-slate-100 placeholder:text-slate-400 focus:border-sky-400 focus:outline-none focus:ring-1 focus:ring-sky-400/40"
            />
            {assetSearch && (
              <button
                type="button"
                onClick={() => {
                  setAssetSearch('');
                  setSearchFocused(false);
                }}
                aria-label="Xóa tìm kiếm tài sản"
                className="absolute right-2.5 p-0.5 rounded text-slate-400 hover:text-slate-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {searchFocused && assetSearch.trim().length > 0 && (
            <div className="mt-1.5 rounded-xl bg-[#070c16]/98 border border-slate-700/85 shadow-2xl overflow-hidden max-h-64 overflow-y-auto">
              {searchMatches.length === 0 ? (
                <div className="px-3 py-2.5 text-[11px] text-slate-400">
                  Không tìm thấy tài sản phù hợp.
                </div>
              ) : (
                <ul role="listbox" aria-label="Kết quả tìm kiếm tài sản">
                  {searchMatches.map((match) => (
                    <li key={match.asset.id}>
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleSphereClick(match);
                          setAssetSearch('');
                          setSearchFocused(false);
                        }}
                        className="w-full text-left px-3 py-2 hover:bg-slate-800/90 border-b border-slate-800/70 last:border-b-0 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-baseline gap-1.5 min-w-0">
                            <span className="text-xs font-semibold text-slate-100">
                              {match.asset.symbol}
                            </span>
                            <span className="text-[10px] text-slate-400 truncate">
                              {match.asset.name}
                            </span>
                          </div>
                          <span className="font-mono text-[10px] text-sky-300 tabular-nums shrink-0">
                            PS {match.asset.sv.ps.toFixed(1)}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center justify-between text-[10px] text-slate-500 font-mono tabular-nums">
                          <span>{match.asset.category}</span>
                          <span>
                            Ô [{match.col},{match.layer},{match.row}]
                          </span>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Show compact readout only when actively hovering or selecting a sphere */}
        {activeNode && (
          <div className="rounded-xl bg-[#070c16]/92 border border-slate-700/75 px-3.5 py-2.5 text-slate-100 space-y-1.5">
            <div className="flex items-baseline justify-between gap-3">
              <div className="flex items-baseline gap-2">
                <span className="text-sm font-bold tracking-tight">{activeNode.asset.symbol}</span>
                <span className="text-[11px] text-slate-400 truncate max-w-[120px]">
                  {activeNode.asset.category}
                </span>
              </div>
              <span
                className={`font-mono text-xs font-semibold tabular-nums ${
                  getAssetTrend(activeNode.asset.change24h) === AssetTrend.UP
                    ? 'text-emerald-400'
                    : getAssetTrend(activeNode.asset.change24h) === AssetTrend.DOWN
                    ? 'text-rose-400'
                    : 'text-slate-400'
                }`}
              >
                {formatChangePercent(activeNode.asset.change24h)}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-x-3 gap-y-1 font-mono text-[11px] tabular-nums text-slate-300 border-t border-slate-800 pt-1.5">
              <div>
                <span className="block text-[9px] uppercase text-slate-500">Giá</span>
                {formatPriceUsd(activeNode.asset.price)}
              </div>
              <div>
                <span className="block text-[9px] uppercase text-slate-500">PS</span>
                {activeNode.asset.sv.ps.toFixed(1)}
              </div>
              <div>
                <span className="block text-[9px] uppercase text-slate-500">κ / ℋ</span>
                {activeNode.asset.sv.kappa.toFixed(2)} / {activeNode.asset.sv.hamiltonian.toFixed(2)}
              </div>
            </div>
            <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 pt-0.5 tabular-nums">
              <span>
                Ô [{activeNode.col}, {activeNode.layer}, {activeNode.row}]
              </span>
              <span>TT: {activeNode.asset.liquidity24h}</span>
            </div>
          </div>
        )}
      </div>

      {/* Reopen Chip when TrajectoryPanel is temporarily collapsed — keeps 3D trajectory completely unobstructed */}
      {hasSelection && panelCollapsed && selectedNode && (
        <div className="absolute top-4 right-4 z-30 flex items-center gap-1.5 rounded-xl bg-[#070c16]/94 border border-sky-400/55 px-2 py-1.5 text-slate-100 shadow-lg">
          <button
            type="button"
            onClick={() => setPanelCollapsed(false)}
            className="px-2 py-0.5 rounded-lg hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <PanelRightOpen className="w-3.5 h-3.5 text-sky-300" />
            <span>Mở bảng {selectedNode.asset.symbol}</span>
          </button>
          <button
            type="button"
            onClick={handleClearSelection}
            aria-label="Bỏ chọn và ẩn quỹ đạo"
            title="Ẩn quỹ đạo"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Reopen Chip when Constellation / Sub-Cluster Panel is temporarily collapsed */}
      {hasClusterPanelSource && !hasSelection && constellationCollapsed && (
        <div
          className={`absolute top-4 right-4 z-30 flex items-center gap-1.5 rounded-xl bg-[#070c16]/94 px-2 py-1.5 text-slate-100 shadow-lg border ${
            effectivePanelScope === AssetCategory.CRYPTO
              ? 'border-sky-400/55'
              : effectivePanelScope === AssetCategory.DEFI
              ? 'border-violet-400/55'
              : effectivePanelScope === AssetCategory.TRADFI
              ? 'border-teal-400/55'
              : 'border-amber-400/55'
          }`}
        >
          <button
            type="button"
            onClick={() => setConstellationCollapsed(false)}
            className="px-2 py-0.5 rounded-lg hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Orbit
              className={`w-3.5 h-3.5 ${
                effectivePanelScope === AssetCategory.CRYPTO
                  ? 'text-sky-300'
                  : effectivePanelScope === AssetCategory.DEFI
                  ? 'text-violet-300'
                  : effectivePanelScope === AssetCategory.TRADFI
                  ? 'text-teal-300'
                  : 'text-amber-300'
              }`}
            />
            <span>Mở bảng {activeScopeChipLabel}</span>
          </button>
          <button
            type="button"
            onClick={handleCloseConstellation}
            aria-label="Đóng bảng và tắt lớp chùm/cụm sao"
            title="Đóng bảng & tắt lớp chùm/cụm sao"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Expanded Trajectory & Correlation Side Panel */}
      {showExpandedPanel && selectedNode && activeTrajectory && (
        <TrajectoryPanel
          node={selectedNode}
          allNodes={nodes}
          trajectory={activeTrajectory}
          forecast={activeForecast ?? undefined}
          neighbors={activeNeighbors}
          totalAssets={nodes.length}
          psRank={marketStats.psRanks.get(selectedNode.asset.id) ?? 1}
          liqRank={marketStats.liqRanks.get(selectedNode.asset.id) ?? 1}
          marketAvgPs={marketStats.avgPs}
          marketFMkt={marketStats.fMkt}
          historyCount={totalHistoryPoints}
          syncNote={historySyncNote}
          isSyncingWeekly={isSyncingWeekly}
          onCollapse={() => setPanelCollapsed(true)}
          onClose={handleClearSelection}
          onSelectNeighbor={handleSelectNeighbor}
          onOpenFullDetail={(assetId) => onOpenDetail(assetId)}
          onRefreshWeekly={() => void triggerWeeklySync(true)}
          onOpenGuide={() => setShowIndicatorGuide(true)}
        />
      )}

      {/* Expanded Aggregate Constellation / Sub-Cluster Side Panel */}
      {showExpandedConstellationPanel && (
        <ConstellationPanel
          nodes={activeClusterPanelData.nodes}
          trajectory={activeClusterPanelData.trajectory}
          forecast={activeClusterPanelData.forecast}
          scope={effectivePanelScope}
          availableScopes={availableScopes}
          onScopeChange={(nextScope) => {
            setPanelScope(nextScope);
            if (nextScope === 'ALL') {
              setShowConstellation(true);
            } else {
              setShowSubClusterTrails(true);
            }
          }}
          isSyncingWeekly={isSyncingWeekly}
          onCollapse={() => setConstellationCollapsed(true)}
          onClose={handleCloseConstellation}
          onSelectAsset={handleSelectNeighbor}
          onRefreshWeekly={() => void triggerWeeklySync(true)}
          onOpenGuide={() => setShowIndicatorGuide(true)}
        />
      )}

      {/* Bottom-Left Compact Legend */}
      <div
        className={`pointer-events-none ${
          anyRightPanelOpen ? 'hidden xl:flex' : 'hidden md:flex'
        } flex-col gap-1.5 absolute bottom-4 left-4 z-20 rounded-xl bg-[#070c16]/90 border border-slate-800 px-3 py-2 text-[10px] text-slate-400`}
      >
        <div className="flex items-center gap-2">
          <span
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: TREND_COLORS[AssetTrend.DOWN].orbVividHex }}
          />
          <span>Giảm</span>
          <span
            className="h-[3px] w-12 rounded-full"
            style={{ background: TREND_LEGEND_GRADIENT_CSS }}
          />
          <span
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: TREND_COLORS[AssetTrend.UP].orbVividHex }}
          />
          <span>Tăng (24H) · Trong suốt 0.4</span>
        </div>
        <div className="flex items-center gap-2.5 text-slate-400">
          <span>Trục X/Z: Nhóm & xu hướng</span>
          <span aria-hidden="true" className="text-slate-700">·</span>
          <span>Trục Y: PS / κ</span>
          <span aria-hidden="true" className="text-slate-700">·</span>
          <span className="inline-flex items-center gap-1.5 text-white font-medium">
            <span className="inline-block w-4 h-[3px] rounded-full bg-white shadow-[0_0_6px_rgba(255,255,255,0.85)]" />
            <span>Dự báo +12T</span>
          </span>
        </div>
      </div>

      {/* Bottom-Right Always-Visible Responsive Transparent Toolbar */}
      <div
        className={`absolute bottom-2.5 sm:bottom-4 z-20 transition-[right,left] duration-200 left-2.5 sm:left-auto ${
          anyRightPanelOpen
            ? 'right-2.5 sm:right-[372px] sm:max-w-[calc(100%-388px)]'
            : 'right-2.5 sm:right-4 sm:max-w-[calc(100%-2rem)] md:max-w-[calc(100%-22rem)] xl:max-w-[calc(100%-24rem)]'
        }`}
      >
        <div className="bg-transparent flex flex-col gap-1 sm:gap-1.5 text-slate-100">
          {/* Row 1: View Modes & Sub-Cluster Filters/Info */}
          <div className="flex flex-wrap items-center justify-end gap-1 sm:gap-1.5">
            <button
              type="button"
              onClick={handleToggleWaypoints}
              aria-pressed={showAllTrajectories}
              aria-label="Chế độ H-trajectory (historical trajectory): ẩn quỹ đạo từng tinh thể, chỉ xem tinh thể, cụm sao và chùm sao"
              title="H-trajectory (historical trajectory): ẩn quỹ đạo từng tinh thể, giữ tinh thể + cụm sao + chùm sao"
              className={`h-6 sm:h-[26px] lg:h-7 px-1.5 sm:px-2 lg:px-2.5 rounded-lg border inline-flex items-center gap-1 sm:gap-1.5 text-[9.5px] sm:text-[10px] lg:text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer [text-shadow:0_1px_2px_rgba(0,0,0,0.85)] ${
                showAllTrajectories
                  ? 'bg-sky-400/20 border-sky-400/75 text-sky-200'
                  : 'bg-slate-950/20 hover:bg-slate-800/35 border-slate-400/30 hover:border-sky-300/50 text-slate-100/90 hover:text-sky-100'
              }`}
            >
              <Waypoints className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span>H-trajectory</span>
            </button>

            <button
              type="button"
              onClick={handleToggleConstellation}
              aria-pressed={showConstellation && !showAllTrajectories}
              aria-label="Bật hoặc tắt quỹ đạo và bảng thông tin chùm sao"
              title="Quỹ đạo & đường kính chùm sao"
              className={`h-6 sm:h-[26px] lg:h-7 px-1.5 sm:px-2 lg:px-2.5 rounded-lg border inline-flex items-center gap-1 sm:gap-1.5 text-[9.5px] sm:text-[10px] lg:text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer [text-shadow:0_1px_2px_rgba(0,0,0,0.85)] ${
                showConstellation
                  ? 'bg-amber-400/20 border-amber-400/75 text-amber-200'
                  : 'bg-slate-950/20 hover:bg-slate-800/35 border-slate-400/30 hover:border-amber-300/50 text-slate-100/90 hover:text-amber-100'
              }`}
            >
              <Orbit className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span>Chùm sao</span>
            </button>

            <label
              className={`h-6 sm:h-[26px] lg:h-7 inline-flex items-center gap-1 sm:gap-1.5 px-1.5 sm:px-2 lg:px-2.5 rounded-lg border text-[9.5px] sm:text-[10px] lg:text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer select-none [text-shadow:0_1px_2px_rgba(0,0,0,0.85)] ${
                showSubClusterTrails
                  ? 'bg-amber-400/18 border-amber-400/60 text-amber-200'
                  : 'bg-slate-950/20 hover:bg-slate-800/35 border-slate-400/30 text-slate-100/85 hover:text-slate-50'
              }`}
              title="Bật/tắt đường quỹ đạo và vòng đường kính cho từng cụm Crypto, DeFi, TradFi"
            >
              <input
                type="checkbox"
                checked={showSubClusterTrails}
                onChange={handleToggleSubClusterTrails}
                className="sr-only"
              />
              <span
                aria-hidden="true"
                className={`w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-[3px] flex items-center justify-center border shrink-0 ${
                  showSubClusterTrails
                    ? 'border-amber-300 bg-amber-400/25'
                    : 'border-slate-400/60 bg-transparent'
                }`}
              >
                {showSubClusterTrails && (
                  <span className="w-1.5 h-1.5 rounded-[1px] bg-amber-300" />
                )}
              </span>
              <span>Quỹ đạo nhóm</span>
            </label>

            <span aria-hidden="true" className="hidden lg:inline-block h-4 w-px bg-slate-400/25 mx-0.5" />

            {CATEGORY_ORDER.map((cat) => {
              const theme = SUB_CLUSTER_THEME[cat];
              const checked = enabledCategories[cat];
              const isInspecting =
                showExpandedConstellationPanel && effectivePanelScope === cat;
              return (
                <div
                  key={cat}
                  className={`h-6 sm:h-[26px] lg:h-7 inline-flex items-center rounded-lg border whitespace-nowrap transition-colors [text-shadow:0_1px_2px_rgba(0,0,0,0.85)] ${
                    isInspecting
                      ? 'bg-sky-400/18 border-sky-400/75'
                      : checked
                      ? 'bg-slate-950/20 hover:bg-slate-800/35 border-slate-400/35'
                      : 'bg-transparent border-slate-500/25 opacity-60 hover:opacity-85'
                  }`}
                >
                  <label
                    className={`inline-flex items-center gap-1 sm:gap-1.5 pl-1.5 sm:pl-2 pr-0.5 sm:pr-1 h-full text-[9.5px] sm:text-[10px] lg:text-[11px] font-medium cursor-pointer select-none ${
                      checked ? 'text-slate-100/95' : 'text-slate-400 hover:text-slate-200'
                    }`}
                    title={`Ẩn/hiện nhóm tinh cầu ${theme.label}`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => handleToggleCategory(cat)}
                      className="sr-only"
                    />
                    <span
                      aria-hidden="true"
                      className="w-2.5 h-2.5 sm:w-3 sm:h-3 rounded-[3px] flex items-center justify-center border shrink-0 transition-colors"
                      style={{
                        borderColor: checked ? theme.dot : '#64748b',
                        backgroundColor: checked ? `${theme.dot}30` : 'transparent',
                      }}
                    >
                      {checked && (
                        <span
                          className="w-1.5 h-1.5 rounded-[1px]"
                          style={{ backgroundColor: theme.dot }}
                        />
                      )}
                    </span>
                    <span>{theme.label}</span>
                    <span className="font-mono text-[9px] sm:text-[10px] text-slate-300/80 tabular-nums">
                      ({categoryCounts[cat]})
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={() => handleSelectSubCluster(cat)}
                    disabled={categoryCounts[cat] === 0}
                    aria-label={`Xem bảng thông tin cụm ${theme.label}`}
                    title={`Mở bảng thông tin cụm ${theme.label}`}
                    className={`pr-1.5 pl-0.5 h-full inline-flex items-center transition-colors cursor-pointer disabled:opacity-35 ${
                      isInspecting
                        ? 'text-sky-200'
                        : 'text-slate-300/80 hover:text-white'
                    }`}
                  >
                    <Info className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                  </button>
                </div>
              );
            })}
          </div>

          {/* Row 2: Camera, Display, Rubik Grid, Filters & Guide */}
          <div className="flex flex-wrap items-center justify-end gap-1 sm:gap-1.5">
            <button
              type="button"
              onClick={handleResetView}
              className="h-6 sm:h-[26px] lg:h-7 px-1.5 sm:px-2 lg:px-2.5 rounded-lg border bg-slate-950/20 hover:bg-slate-800/35 border-slate-400/25 hover:border-slate-300/45 text-slate-100/90 inline-flex items-center gap-1 text-[9.5px] sm:text-[10px] lg:text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer [text-shadow:0_1px_2px_rgba(0,0,0,0.85)]"
              title="Đặt lại góc nhìn mặc định"
            >
              <RotateCcw className="w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0" />
              <span>Đặt lại góc</span>
            </button>
            <button
              type="button"
              onClick={handleFocusSelected}
              disabled={!selectedNode}
              className="h-6 sm:h-[26px] lg:h-7 px-1.5 sm:px-2 lg:px-2.5 rounded-lg border bg-slate-950/20 hover:bg-slate-800/35 border-slate-400/25 hover:border-slate-300/45 disabled:opacity-35 text-slate-100/90 inline-flex items-center gap-1 text-[9.5px] sm:text-[10px] lg:text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer [text-shadow:0_1px_2px_rgba(0,0,0,0.85)]"
              title="Zoom vào tinh cầu đang chọn"
            >
              <Crosshair className="w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0" />
              <span>Tập trung</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAllLabels((v) => !v)}
              className={`h-6 sm:h-[26px] lg:h-7 px-1.5 sm:px-2 lg:px-2.5 rounded-lg border inline-flex items-center gap-1 text-[9.5px] sm:text-[10px] lg:text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer [text-shadow:0_1px_2px_rgba(0,0,0,0.85)] ${
                showAllLabels
                  ? 'bg-sky-400/20 text-sky-200 border-sky-400/65'
                  : 'bg-slate-950/20 hover:bg-slate-800/35 text-slate-100/90 border-slate-400/25 hover:border-slate-300/45'
              }`}
              title="Ẩn/hiện toàn bộ nhãn mã tài sản"
            >
              <Tag className="w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0" />
              <span>Nhãn</span>
            </button>
            <button
              type="button"
              onClick={() => setShowInteriorGrid((v) => !v)}
              className={`h-6 sm:h-[26px] lg:h-7 px-1.5 sm:px-2 lg:px-2.5 rounded-lg border inline-flex items-center gap-1 text-[9.5px] sm:text-[10px] lg:text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer [text-shadow:0_1px_2px_rgba(0,0,0,0.85)] ${
                showInteriorGrid
                  ? 'bg-indigo-400/20 text-indigo-200 border-indigo-400/65'
                  : 'bg-slate-950/20 hover:bg-slate-800/35 text-slate-100/90 border-slate-400/25 hover:border-slate-300/45'
              }`}
              title="Ẩn/hiện lưới khối Rubik"
            >
              <Box className="w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0" />
              <span>Lưới khối</span>
            </button>

            <div className="inline-flex items-center gap-0.5 sm:gap-1 pl-1 border-l border-slate-400/25">
              {([
                { value: 4, label: '4³' },
                { value: 8, label: '8³' },
                { value: 16, label: '16³' },
              ] as const).map((opt) => {
                const active = subdivisions === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setSubdivisions(opt.value)}
                    disabled={!showInteriorGrid}
                    title={`Độ chia cube con ${opt.label}`}
                    className={`h-6 sm:h-[26px] lg:h-7 min-w-[24px] sm:min-w-[28px] px-1.5 rounded-lg border text-[9px] sm:text-[10px] font-mono tabular-nums whitespace-nowrap transition-colors cursor-pointer disabled:opacity-35 [text-shadow:0_1px_2px_rgba(0,0,0,0.85)] ${
                      active
                        ? 'bg-sky-400/20 text-sky-200 border-sky-400/65'
                        : 'bg-slate-950/15 text-slate-300/85 hover:text-white hover:bg-slate-800/35 border-slate-400/20'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setDeepDataOnly((v) => !v)}
              className={`h-6 sm:h-[26px] lg:h-7 px-1.5 sm:px-2 lg:px-2.5 rounded-lg border text-[9.5px] sm:text-[10px] lg:text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer [text-shadow:0_1px_2px_rgba(0,0,0,0.85)] ${
                deepDataOnly
                  ? 'bg-emerald-400/20 text-emerald-200 border-emerald-400/65'
                  : 'bg-slate-950/20 text-slate-200/85 hover:text-white hover:bg-slate-800/35 border-slate-400/25'
              }`}
              title="Chỉ làm nổi bật tài sản có dữ liệu lịch sử sâu ≥20 nến"
            >
              ≥20 nến
            </button>

            <select
              value={highlightMetric}
              onChange={(e) => setHighlightMetric(e.target.value as HighlightMetric)}
              aria-label="Ưu tiên hiển thị nhãn top 5"
              className="h-6 sm:h-[26px] lg:h-7 px-1.5 sm:px-2 rounded-lg bg-slate-950/25 hover:bg-slate-800/35 border border-slate-400/30 text-[9.5px] sm:text-[10px] lg:text-[11px] text-slate-100/95 focus:outline-none focus:border-sky-400/75 cursor-pointer [text-shadow:0_1px_2px_rgba(0,0,0,0.85)]"
            >
              <option value="ps" className="bg-[#0b1220] text-slate-100">
                Top 5: PS
              </option>
              <option value="liquidity" className="bg-[#0b1220] text-slate-100">
                Top 5: Thanh khoản
              </option>
            </select>

            <button
              type="button"
              onClick={() => setShowIndicatorGuide(true)}
              aria-label="Mở giải thích chỉ số và công thức KaTeX"
              title="Giải thích chỉ số & công thức"
              className="h-6 w-6 sm:h-[26px] sm:w-[26px] lg:h-7 lg:w-7 rounded-lg border bg-slate-950/20 hover:bg-slate-800/35 border-slate-400/30 hover:border-sky-400/70 text-slate-100/90 hover:text-sky-200 inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <BookOpen className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            </button>
          </div>
        </div>
      </div>

      <IndicatorGuideModal
        isOpen={showIndicatorGuide}
        onClose={() => setShowIndicatorGuide(false)}
      />
    </section>
  );
}

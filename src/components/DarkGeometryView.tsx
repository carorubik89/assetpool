import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Box, ChevronDown, ChevronUp, Crosshair, PanelRightOpen, RotateCcw, Tag, X } from 'lucide-react';
import { AssetCategory, EnrichedAsset } from '../types/asset';
import { ResolvedAssetTrajectory, TrajectoryHistoryFile } from '../types/trajectory';
import { formatChangePercent, formatPriceUsd } from '../utils/formatters';
import { SphereNode, buildSphereNodes } from '../utils/geometryCoords';
import {
  isWeeklySyncNeeded,
  loadLocalTrajectoryHistory,
  resolveAssetTrajectory,
  saveLocalTrajectoryHistory,
  syncWeeklyTrajectoryFromBinance,
} from '../services/trajectoryService';
import {
  CaroRubikGrid,
  CubeSubdivision,
  GRID_CELLS,
  HALF_WORLD,
  cellToWorld,
} from './CaroRubikGrid';
import { NeighborCorrelation, TrajectoryPanel } from './TrajectoryPanel';

export interface DarkGeometryViewProps {
  assets: EnrichedAsset[];
  selectedAssetId: string | null;
  onSelectAsset: (assetId: string | null) => void;
  onOpenDetail: (assetId: string) => void;
}

type CategoryFilter = 'ALL' | AssetCategory;
type HighlightMetric = 'ps' | 'liquidity';

const DEFAULT_CAMERA_POS = new THREE.Vector3(74, 48, 92);
const DEFAULT_CAMERA_TARGET = new THREE.Vector3(0, 0, 0);

const TEMP_TARGET_POS = new THREE.Vector3();
const TEMP_CAM_POS = new THREE.Vector3();
const TRAIL_START_COLOR = new THREE.Color('#7c3aed');
const TRAIL_MID_COLOR = new THREE.Color('#22d3ee');
const TEMP_TRAIL_COLOR = new THREE.Color();

interface LabelSpriteProps {
  text: string;
  position: [number, number, number];
  bg?: string;
  border?: string;
  color?: string;
  height?: number;
  renderOrder?: number;
}

/**
 * Pure WebGL CanvasTexture sprite label — zero nested React roots, completely eliminating
 * React 19 synchronous unmount race conditions caused by @react-three/drei <Html>.
 */
function LabelSprite({
  text,
  position,
  bg = 'rgba(7, 12, 22, 0.92)',
  border = 'rgba(100, 116, 139, 0.72)',
  color = '#e2e8f0',
  height = 2.0,
  renderOrder = 20,
}: LabelSpriteProps) {
  const { texture, width } = useMemo(() => {
    const fontSize = 28;
    const padX = 22;
    const canvasHeight = 52;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const font = `600 ${fontSize}px "JetBrains Mono", ui-monospace, SFMono-Regular, monospace`;

    let measured = 120;
    if (ctx) {
      ctx.font = font;
      measured = Math.ceil(ctx.measureText(text).width);
    }

    const canvasWidth = Math.max(88, measured + padX * 2);
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;

    if (ctx) {
      const r = 10;
      const x = 2;
      const y = 2;
      const w = canvasWidth - 4;
      const h = canvasHeight - 4;

      ctx.clearRect(0, 0, canvasWidth, canvasHeight);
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
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = border;
      ctx.stroke();

      ctx.font = font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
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
  }, [text, bg, border, color, height]);

  useEffect(() => {
    return () => {
      texture.dispose();
    };
  }, [texture]);

  return (
    <sprite position={position} scale={[width, height, 1]} renderOrder={renderOrder}>
      <spriteMaterial
        map={texture}
        transparent
        depthTest={false}
        depthWrite={false}
      />
    </sprite>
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

/** Smooth 3D weekly trajectory tube + milestone beads inside the 256³ Rubik cube */
function TrajectoryTrail3D({
  trajectory,
  currentColorHex,
}: {
  trajectory: ResolvedAssetTrajectory;
  currentColorHex: string;
}) {
  const worldPoints = useMemo(() => {
    return trajectory.points.map(
      (pt) => new THREE.Vector3(cellToWorld(pt.col), cellToWorld(pt.layer), cellToWorld(pt.row))
    );
  }, [trajectory.points]);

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
    const geometry = new THREE.TubeGeometry(curve, tubularSegments, 0.25, 8, false);

    const endColor = new THREE.Color(currentColorHex);
    const posAttr = geometry.getAttribute('position');
    const colors = new Float32Array(posAttr.count * 3);
    const radialSegmentsPlusOne = 9;

    for (let i = 0; i < posAttr.count; i += 1) {
      const segIdx = Math.floor(i / radialSegmentsPlusOne);
      const t = Math.min(1, segIdx / Math.max(1, tubularSegments));
      if (t < 0.5) {
        TEMP_TRAIL_COLOR.copy(TRAIL_START_COLOR).lerp(TRAIL_MID_COLOR, t * 2);
      } else {
        TEMP_TRAIL_COLOR.copy(TRAIL_MID_COLOR).lerp(endColor, (t - 0.5) * 2);
      }
      colors[i * 3] = TEMP_TRAIL_COLOR.r;
      colors[i * 3 + 1] = TEMP_TRAIL_COLOR.g;
      colors[i * 3 + 2] = TEMP_TRAIL_COLOR.b;
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    return { geometry, unique };
  }, [worldPoints, currentColorHex]);

  const beadGeometry = useMemo(() => new THREE.SphereGeometry(0.42, 12, 10), []);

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

  return (
    <group name="asset_trajectory_3d_weekly">
      <mesh geometry={tubeData.geometry}>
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
        position={[origin.x, origin.y + 1.85, origin.z]}
        bg="rgba(20, 13, 40, 0.94)"
        border="rgba(167, 139, 250, 0.85)"
        color="#ddd6fe"
        height={1.85}
        renderOrder={18}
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

interface AssetSphereMeshProps {
  node: SphereNode;
  isSelected: boolean;
  isHovered: boolean;
  isNeighbor: boolean;
  isDimmed: boolean;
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
    if (groupRef.current && !reducedMotion) {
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
        <mesh
          geometry={sphereGeometry}
          scale={[node.radius * 0.24, node.radius * 0.24, node.radius * 0.24]}
        >
          <meshBasicMaterial
            color={node.colorHex}
            transparent
            opacity={isDimmed ? 0.12 : isSelected ? 0.96 : 0.76}
            depthWrite={false}
          />
        </mesh>

        <mesh
          geometry={sphereGeometry}
          scale={[node.radius, node.radius, node.radius]}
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
  activeNeighbors: NeighborCorrelation[];
  showAllLabels: boolean;
  isSoftwareGl: boolean;
  reducedMotion: boolean;
  focusGoal: { position: THREE.Vector3; target: THREE.Vector3 } | null;
  onGoalComplete: () => void;
  onCancelGoal: () => void;
  onHover: (id: string | null) => void;
  onSphereClick: (node: SphereNode) => void;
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
  activeNeighbors,
  showAllLabels,
  isSoftwareGl,
  reducedMotion,
  focusGoal,
  onGoalComplete,
  onCancelGoal,
  onHover,
  onSphereClick,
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

      {/* Always keep 3D trajectory & neighbor beams visible while sphere is selected — even when panel is temporarily collapsed */}
      {selectedNode && activeTrajectory && (
        <TrajectoryTrail3D
          trajectory={activeTrajectory}
          currentColorHex={selectedNode.colorHex}
        />
      )}
      {selectedNode && activeNeighbors.length > 0 && (
        <NeighborCorrelationBeams node={selectedNode} neighbors={activeNeighbors} />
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
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('ALL');
  const [deepDataOnly, setDeepDataOnly] = useState(false);
  const [highlightMetric, setHighlightMetric] = useState<HighlightMetric>('ps');
  const [dockExpanded, setDockExpanded] = useState(true);
  const [panelCollapsed, setPanelCollapsed] = useState(false);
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
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'h' || e.key === 'H') {
        setDockExpanded((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, []);

  const nodes = useMemo(() => buildSphereNodes(assets), [assets]);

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

  // Trigger initial weekly sync once live assets are ready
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

  const visibleIds = useMemo(() => {
    const ids = new Set<string>();
    for (const node of nodes) {
      if (categoryFilter !== 'ALL' && node.asset.category !== categoryFilter) continue;
      if (deepDataOnly && !node.asset.sv.isDeepData) continue;
      ids.add(node.asset.id);
    }
    return ids;
  }, [nodes, categoryFilter, deepDataOnly]);

  const activeNode = useMemo(() => {
    const targetId = hoveredAssetId ?? selectedAssetId;
    if (!targetId) return null;
    return nodes.find((n) => n.asset.id === targetId) ?? null;
  }, [nodes, hoveredAssetId, selectedAssetId]);

  const selectedNode = useMemo(
    () => (selectedAssetId ? nodes.find((n) => n.asset.id === selectedAssetId) ?? null : null),
    [nodes, selectedAssetId]
  );

  const activeTrajectory = useMemo(() => {
    if (!selectedNode) return null;
    return resolveAssetTrajectory(selectedNode, historyFile);
  }, [selectedNode, historyFile]);

  const activeNeighbors = useMemo<NeighborCorrelation[]>(() => {
    if (!selectedNode) return [];
    const list: NeighborCorrelation[] = [];
    for (const other of nodes) {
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
  }, [nodes, selectedNode]);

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

  const handleSphereClick = useCallback(
    (node: SphereNode) => {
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

  const handleClearSelection = useCallback(() => {
    setPanelCollapsed(false);
    onSelectAsset(null);
  }, [onSelectAsset]);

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

  const cellStepLabel = GRID_CELLS / subdivisions;
  const totalHistoryPoints = selectedNode
    ? (historyFile.assets[selectedNode.asset.id]?.length ?? 0)
    : 0;
  const hasSelection = selectedNode !== null && activeTrajectory !== null;
  const showExpandedPanel = hasSelection && !panelCollapsed;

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
            nodes={nodes}
            visibleIds={visibleIds}
            highlightMetric={highlightMetric}
            subdivisions={subdivisions}
            showInteriorGrid={showInteriorGrid}
            selectedAssetId={selectedAssetId}
            hoveredAssetId={hoveredAssetId}
            activeTrajectory={hasSelection ? activeTrajectory : null}
            activeNeighbors={hasSelection ? activeNeighbors : []}
            showAllLabels={showAllLabels}
            isSoftwareGl={glInfo.isSoftwareGl}
            reducedMotion={reducedMotion}
            focusGoal={focusGoal}
            onGoalComplete={handleCancelGoal}
            onCancelGoal={handleCancelGoal}
            onHover={setHoveredAssetId}
            onSphereClick={handleSphereClick}
          />
        </Canvas>
      )}

      {/* Top-Left Minimal Readout (solid dark, zero backdrop-blur over WebGL) */}
      <div className="pointer-events-none absolute top-4 left-4 z-20 max-w-[300px] rounded-xl bg-[#070c16]/92 border border-slate-700/75 px-3.5 py-2.5 text-slate-100">
        {activeNode ? (
          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between gap-3">
              <div className="flex items-baseline gap-2">
                <span className="text-sm font-bold tracking-tight">{activeNode.asset.symbol}</span>
                <span className="text-[11px] text-slate-400 truncate max-w-[120px]">
                  {activeNode.asset.category}
                </span>
              </div>
              <span
                className={`font-mono text-xs font-semibold tabular-nums ${
                  activeNode.asset.change24h > 0.05
                    ? 'text-emerald-400'
                    : activeNode.asset.change24h < -0.05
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
        ) : (
          <div className="space-y-0.5">
            <h2 className="text-xs font-semibold tracking-wide text-slate-100">
              Khối Rubik 256×256×256
            </h2>
            <p className="text-[11px] text-slate-400 tabular-nums">
              {visibleIds.size}/{nodes.length} tinh cầu · Lưới khối {subdivisions}³ (bước {cellStepLabel})
            </p>
            <p className="text-[10px] text-sky-300/90">
              {isSyncingWeekly
                ? 'Đang lấy nến tuần (1w) từ Binance...'
                : 'Quỹ đạo nến tuần (1w) · Bấm tinh cầu để xem'}
            </p>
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

      {/* Expanded Trajectory & Correlation Side Panel */}
      {showExpandedPanel && selectedNode && activeTrajectory && (
        <TrajectoryPanel
          node={selectedNode}
          allNodes={nodes}
          trajectory={activeTrajectory}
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
        />
      )}

      {/* Bottom-Left Compact Legend */}
      <div className="pointer-events-none hidden md:flex flex-col gap-1.5 absolute bottom-4 left-4 z-20 rounded-xl bg-[#070c16]/90 border border-slate-800 px-3 py-2 text-[10px] text-slate-400">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-[#ff2a5f]" />
          <span>-8%</span>
          <span className="h-[2px] w-10 bg-gradient-to-r from-[#ff2a5f] via-[#8da4c2] to-[#00f59b] rounded-full" />
          <span className="h-2 w-2 rounded-full bg-[#00f59b]" />
          <span>+8% (24H) · Trong suốt 0.4</span>
        </div>
        <div className="flex items-center gap-2.5 text-slate-400">
          <span>Trục X/Z: Nhóm & xu hướng</span>
          <span aria-hidden="true" className="text-slate-700">·</span>
          <span>Trục Y: PS / κ</span>
          <span aria-hidden="true" className="text-slate-700">·</span>
          <span>Quỹ đạo: Nến tuần 1w</span>
        </div>
      </div>

      {/* Bottom-Right Collapsible Control Dock */}
      <div
        className={`absolute bottom-4 z-20 flex flex-col items-end gap-2 max-w-[calc(100vw-2rem)] transition-[right] duration-200 ${
          showExpandedPanel ? 'right-4 sm:right-[372px]' : 'right-4'
        }`}
      >
        {dockExpanded && (
          <div className="rounded-xl bg-[#070c16]/94 border border-slate-700/80 p-2.5 flex flex-col gap-2 text-xs text-slate-200">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleResetView}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 inline-flex items-center gap-1.5 text-[11px] font-medium transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Đặt lại góc
              </button>
              <button
                type="button"
                onClick={handleFocusSelected}
                disabled={!selectedNode}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-100 inline-flex items-center gap-1.5 text-[11px] font-medium transition-colors cursor-pointer"
              >
                <Crosshair className="w-3 h-3" />
                Tập trung
              </button>
              <button
                type="button"
                onClick={() => setShowAllLabels((v) => !v)}
                className={`px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                  showAllLabels
                    ? 'bg-sky-500/20 text-sky-300 border border-sky-500/50'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-transparent'
                }`}
              >
                <Tag className="w-3 h-3" />
                Nhãn
              </button>
              <button
                type="button"
                onClick={() => setShowInteriorGrid((v) => !v)}
                className={`px-2.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                  showInteriorGrid
                    ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/50'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-transparent'
                }`}
              >
                <Box className="w-3 h-3" />
                Lưới khối
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-800 pt-2">
              <span className="text-[10px] uppercase tracking-wider text-slate-500 mr-0.5">
                Cube con
              </span>
              {([
                { value: 4, label: '4³ (ô 64)' },
                { value: 8, label: '8³ (ô 32)' },
                { value: 16, label: '16³ (ô 16)' },
              ] as const).map((opt) => {
                const active = subdivisions === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setSubdivisions(opt.value)}
                    disabled={!showInteriorGrid}
                    className={`px-2 py-1 rounded-md text-[11px] font-mono tabular-nums transition-colors cursor-pointer disabled:opacity-40 ${
                      active
                        ? 'bg-sky-400/20 text-sky-300 border border-sky-400/50'
                        : 'bg-slate-800/80 text-slate-400 hover:text-slate-100 border border-transparent'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1 border-t border-slate-800 pt-2">
              {([
                { key: 'ALL', label: 'Tất cả' },
                { key: AssetCategory.CRYPTO, label: 'Crypto' },
                { key: AssetCategory.DEFI, label: 'DeFi' },
                { key: AssetCategory.TRADFI, label: 'TradFi' },
              ] as const).map((tab) => {
                const active = categoryFilter === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setCategoryFilter(tab.key)}
                    className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-slate-100 text-slate-900'
                        : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}

              <button
                type="button"
                onClick={() => setDeepDataOnly((v) => !v)}
                className={`ml-1 px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                  deepDataOnly
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800 border border-transparent'
                }`}
              >
                ≥20 nến
              </button>

              <select
                value={highlightMetric}
                onChange={(e) => setHighlightMetric(e.target.value as HighlightMetric)}
                aria-label="Ưu tiên hiển thị nhãn top 5"
                className="ml-1 px-2 py-1 rounded-md bg-slate-800 border border-slate-700 text-[11px] text-slate-200 focus:outline-none focus:border-sky-400 cursor-pointer"
              >
                <option value="ps">Top 5: PS</option>
                <option value="liquidity">Top 5: Thanh khoản</option>
              </select>
            </div>
          </div>
        )}

        <button
          type="button"
          onClick={() => setDockExpanded((v) => !v)}
          aria-expanded={dockExpanded}
          title="Ẩn/hiện bảng điều khiển (H)"
          className="px-2.5 py-1.5 rounded-lg bg-[#070c16]/92 border border-slate-700/80 hover:border-slate-500 text-slate-200 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
        >
          <span>Điều khiển</span>
          {dockExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
        </button>
      </div>
    </section>
  );
}

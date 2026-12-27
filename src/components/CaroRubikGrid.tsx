import { useEffect, useMemo } from 'react';
import * as THREE from 'three';

export const GRID_CELLS = 256;
export const WORLD_SIZE = 76;
export const HALF_WORLD = WORLD_SIZE / 2;

/** Number of sub-cubes per axis inside the 256x256x256 Rubik volume */
export type CubeSubdivision = 4 | 8 | 16;

export function cellToWorld(cellCoord: number): number {
  return (cellCoord / (GRID_CELLS - 1) - 0.5) * WORLD_SIZE;
}

export function worldToCell(worldCoord: number): number {
  const norm = worldCoord / WORLD_SIZE + 0.5;
  return Math.round(Math.max(0, Math.min(GRID_CELLS - 1, norm * (GRID_CELLS - 1))));
}

const FLOOR_VERTEX_SHADER = /* glsl */ `
  out vec2 vUv;
  out vec3 vWorldPos;

  void main() {
    vUv = uv;
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPosition.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPosition;
  }
`;

const FLOOR_FRAGMENT_SHADER = /* glsl */ `
  precision highp float;

  in vec2 vUv;
  in vec3 vWorldPos;

  uniform float uGridCells;
  uniform float uAlpha;
  uniform vec3 uBaseCenter;
  uniform vec3 uBaseEdge;
  uniform vec3 uMinorColor;
  uniform vec3 uMajorColor;
  uniform vec3 uBorderColor;

  out vec4 fragColor;

  float gridLineFactor(vec2 coord, float stepSize, float thicknessPx) {
    vec2 scaled = coord / stepSize;
    vec2 fw = max(fwidth(scaled), vec2(0.0001));
    vec2 grid = abs(fract(scaled - 0.5) - 0.5) / fw;
    float d = min(grid.x, grid.y);
    return 1.0 - smoothstep(0.0, thicknessPx, d);
  }

  void main() {
    vec2 cell = vUv * uGridCells;
    vec2 centeredUv = vUv - 0.5;
    float radial = clamp(length(centeredUv) * 1.45, 0.0, 1.0);

    vec3 col = mix(uBaseCenter, uBaseEdge, radial * radial);

    // Subtle Rubik macro-checker (every 32 cells -> 8x8 blocks)
    vec2 block32 = floor(cell / 32.0);
    float checker = mod(block32.x + block32.y, 2.0);
    col += vec3(0.014, 0.021, 0.036) * checker * (1.0 - radial * 0.4);

    float cellPx = length(fwidth(cell));
    float fineFade = 1.0 - smoothstep(0.20, 0.56, cellPx);
    float minorFade = 1.0 - smoothstep(0.75, 2.4, cellPx);

    // Fine 1-cell lines visible when zoomed close into the 256^3 matrix
    float fineLine = gridLineFactor(cell, 1.0, 1.0) * fineFade;
    col = mix(col, uMinorColor, fineLine * 0.14);

    // Minor 8-cell Caro lines
    float minorLine = gridLineFactor(cell, 8.0, 1.05) * minorFade;
    col = mix(col, uMinorColor, minorLine * 0.22);

    // Major 32-cell Rubik lines
    float majorLine = gridLineFactor(cell, 32.0, 1.2);
    col = mix(col, uMajorColor, majorLine * 0.34);

    // Center axis cross (128)
    vec2 axisDist = abs(cell - (uGridCells * 0.5)) / max(fwidth(cell), vec2(0.0001));
    float axisLine = 1.0 - smoothstep(0.0, 1.45, min(axisDist.x, axisDist.y));
    col = mix(col, vec3(0.38, 0.58, 0.85), axisLine * 0.32);

    // Crisp outer border
    vec2 edgeCell = min(cell, uGridCells - cell);
    vec2 edgeFw = max(fwidth(cell), vec2(0.0001));
    float border = 1.0 - smoothstep(0.0, 2.2, min(edgeCell.x / edgeFw.x, edgeCell.y / edgeFw.y));
    col = mix(col, uBorderColor, border * 0.65);

    fragColor = vec4(col, uAlpha);
  }
`;

/** Builds a single batched LineSegments geometry for the interior 3D Rubik lattice */
function buildVolumeLatticeGeometry(
  subdivisions: CubeSubdivision
): { geometry: THREE.BufferGeometry; majorGeometry: THREE.BufferGeometry } {
  const minorPositions: number[] = [];
  const majorPositions: number[] = [];
  const step = WORLD_SIZE / subdivisions;
  const majorStepCount = Math.max(1, Math.round(subdivisions / 4)); // Major every 64 cells (4^3)

  const isMajorIndex = (i: number) => i % majorStepCount === 0;
  const isOuterCornerEdge = (a: number, b: number) =>
    (a === 0 || a === subdivisions) && (b === 0 || b === subdivisions);

  for (let a = 0; a <= subdivisions; a += 1) {
    const p1 = -HALF_WORLD + a * step;
    for (let b = 0; b <= subdivisions; b += 1) {
      // Skip the 12 outer frame edges (rendered separately with crisp border)
      if (isOuterCornerEdge(a, b)) continue;
      const p2 = -HALF_WORLD + b * step;

      const major = isMajorIndex(a) && isMajorIndex(b);
      const target = major ? majorPositions : minorPositions;

      // Line parallel to X axis
      target.push(-HALF_WORLD, p1, p2, HALF_WORLD, p1, p2);
      // Line parallel to Y axis
      target.push(p1, -HALF_WORLD, p2, p1, HALF_WORLD, p2);
      // Line parallel to Z axis
      target.push(p1, p2, -HALF_WORLD, p1, p2, HALF_WORLD);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(minorPositions, 3));

  const majorGeometry = new THREE.BufferGeometry();
  majorGeometry.setAttribute('position', new THREE.Float32BufferAttribute(majorPositions, 3));

  return { geometry, majorGeometry };
}

/** Builds crisp outer wireframe cube edges + small corner bracket accents */
function buildOuterFrameGeometry(): {
  boxEdges: THREE.BufferGeometry;
  cornerBrackets: THREE.BufferGeometry;
} {
  const box = new THREE.BoxGeometry(WORLD_SIZE, WORLD_SIZE, WORLD_SIZE);
  const boxEdges = new THREE.EdgesGeometry(box);
  box.dispose();

  const arm = WORLD_SIZE * 0.085;
  const pts: number[] = [];
  for (const sx of [-1, 1]) {
    for (const sy of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const cx = sx * HALF_WORLD;
        const cy = sy * HALF_WORLD;
        const cz = sz * HALF_WORLD;
        pts.push(cx, cy, cz, cx - sx * arm, cy, cz);
        pts.push(cx, cy, cz, cx, cy - sy * arm, cz);
        pts.push(cx, cy, cz, cx, cy, cz - sz * arm);
      }
    }
  }
  const cornerBrackets = new THREE.BufferGeometry();
  cornerBrackets.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));

  return { boxEdges, cornerBrackets };
}

function createLabelTexture(text: string, accent = false): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 144;
  canvas.height = 48;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = accent
      ? '700 22px "JetBrains Mono", ui-monospace, SFMono-Regular, monospace'
      : '600 20px "JetBrains Mono", ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = accent ? 'rgba(125, 211, 252, 0.92)' : 'rgba(148, 163, 184, 0.72)';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const AXIS_TICKS = [0, 64, 128, 192, 255];

export interface CaroRubikGridProps {
  subdivisions: CubeSubdivision;
  showInteriorGrid: boolean;
}

/**
 * Procedural 256x256x256 Caro-Rubik Volumetric Matrix Cube:
 * - Multi-tier interior lattice forming 3D sub-cubes (4^3, 8^3, or 16^3 macro cubes)
 * - Outer precision frame & corner brackets
 * - Anti-aliased GLSL3 256x256 bottom reference plane (reveals individual cells up close)
 * - Zero-network procedural X/Y/Z axis tick sprites
 */
export function CaroRubikGrid({ subdivisions, showInteriorGrid }: CaroRubikGridProps) {
  const { geometry: minorGeo, majorGeometry: majorGeo } = useMemo(
    () => buildVolumeLatticeGeometry(subdivisions),
    [subdivisions]
  );

  const { boxEdges, cornerBrackets } = useMemo(() => buildOuterFrameGeometry(), []);

  const floorPlaneGeo = useMemo(() => new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, 1, 1), []);

  const floorShaderMat = useMemo(() => {
    return new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: FLOOR_VERTEX_SHADER,
      fragmentShader: FLOOR_FRAGMENT_SHADER,
      uniforms: {
        uGridCells: { value: GRID_CELLS },
        uAlpha: { value: 0.74 },
        uBaseCenter: { value: new THREE.Color('#0c1424') },
        uBaseEdge: { value: new THREE.Color('#060a12') },
        uMinorColor: { value: new THREE.Color('#64748b') },
        uMajorColor: { value: new THREE.Color('#94a3b8') },
        uBorderColor: { value: new THREE.Color('#cbd5e1') },
      },
      transparent: true,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    });
  }, []);

  const minorLineMat = useMemo(() => {
    // Soften minor opacity at higher densities so the Rubik cube stays crystal clear
    const opacity = subdivisions === 16 ? 0.055 : subdivisions === 8 ? 0.11 : 0.18;
    return new THREE.LineBasicMaterial({
      color: '#475569',
      transparent: true,
      opacity,
      depthWrite: false,
    });
  }, [subdivisions]);

  const majorLineMat = useMemo(() => {
    return new THREE.LineBasicMaterial({
      color: '#64748b',
      transparent: true,
      opacity: 0.26,
      depthWrite: false,
    });
  }, []);

  const outerFrameMat = useMemo(() => {
    return new THREE.LineBasicMaterial({
      color: '#94a3b8',
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
  }, []);

  const bracketMat = useMemo(() => {
    return new THREE.LineBasicMaterial({
      color: '#cbd5e1',
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    });
  }, []);

  const tickSprites = useMemo(() => {
    return AXIS_TICKS.map((val) => ({
      val,
      pos: cellToWorld(val),
      texture: createLabelTexture(String(val), false),
    }));
  }, []);

  const axisTitles = useMemo(() => {
    return {
      x: createLabelTexture('X · 256', true),
      y: createLabelTexture('Y · 256', true),
      z: createLabelTexture('Z · 256', true),
    };
  }, []);

  useEffect(() => {
    return () => {
      minorGeo.dispose();
      majorGeo.dispose();
    };
  }, [minorGeo, majorGeo]);

  useEffect(() => {
    return () => {
      minorLineMat.dispose();
    };
  }, [minorLineMat]);

  useEffect(() => {
    return () => {
      boxEdges.dispose();
      cornerBrackets.dispose();
      floorPlaneGeo.dispose();
      floorShaderMat.dispose();
      majorLineMat.dispose();
      outerFrameMat.dispose();
      bracketMat.dispose();
      tickSprites.forEach((s) => s.texture.dispose());
      axisTitles.x.dispose();
      axisTitles.y.dispose();
      axisTitles.z.dispose();
    };
  }, [
    boxEdges,
    cornerBrackets,
    floorPlaneGeo,
    floorShaderMat,
    majorLineMat,
    outerFrameMat,
    bracketMat,
    tickSprites,
    axisTitles,
  ]);

  return (
    <group name="caro_rubik_cube_256x256x256">
      {/* Subtle 256x256 GLSL3 Caro base plane at bottom face (y = -HALF_WORLD) */}
      <mesh
        geometry={floorPlaneGeo}
        material={floorShaderMat}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, -HALF_WORLD, 0]}
      />

      {/* Outer precision bounding cube */}
      <lineSegments geometry={boxEdges} material={outerFrameMat} />

      {/* Highlighted corner brackets to anchor 3D volume */}
      <lineSegments geometry={cornerBrackets} material={bracketMat} />

      {/* Interior 3D Rubik sub-cube lattice */}
      {showInteriorGrid && (
        <>
          <lineSegments geometry={majorGeo} material={majorLineMat} />
          <lineSegments geometry={minorGeo} material={minorLineMat} />
        </>
      )}

      {/* Subtle procedural axis ticks along X, Y, Z outer edges */}
      {tickSprites.map((tick) => (
        <group key={`axis-tick-${tick.val}`}>
          {/* X axis along front bottom edge */}
          <sprite position={[tick.pos, -HALF_WORLD - 2.2, HALF_WORLD + 2.8]} scale={[5.4, 1.8, 1]}>
            <spriteMaterial map={tick.texture} transparent depthWrite={false} opacity={0.78} />
          </sprite>
          {/* Z axis along left bottom edge */}
          <sprite position={[-HALF_WORLD - 3.2, -HALF_WORLD - 2.2, tick.pos]} scale={[5.4, 1.8, 1]}>
            <spriteMaterial map={tick.texture} transparent depthWrite={false} opacity={0.78} />
          </sprite>
          {/* Y axis along front-left vertical edge */}
          <sprite position={[-HALF_WORLD - 3.4, tick.pos, HALF_WORLD + 1.8]} scale={[5.4, 1.8, 1]}>
            <spriteMaterial map={tick.texture} transparent depthWrite={false} opacity={0.78} />
          </sprite>
        </group>
      ))}

      {/* Axis labels */}
      <sprite position={[HALF_WORLD + 5.8, -HALF_WORLD - 1.2, HALF_WORLD + 2.2]} scale={[7.2, 2.4, 1]}>
        <spriteMaterial map={axisTitles.x} transparent depthWrite={false} />
      </sprite>
      <sprite position={[-HALF_WORLD - 4.0, HALF_WORLD + 3.2, HALF_WORLD + 1.8]} scale={[7.2, 2.4, 1]}>
        <spriteMaterial map={axisTitles.y} transparent depthWrite={false} />
      </sprite>
      <sprite position={[-HALF_WORLD - 3.4, -HALF_WORLD - 1.2, -HALF_WORLD - 4.6]} scale={[7.2, 2.4, 1]}>
        <spriteMaterial map={axisTitles.z} transparent depthWrite={false} />
      </sprite>
    </group>
  );
}

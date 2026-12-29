/** The WebGL half of the terrain: the lit surface, its shadows, the floor and back walls. Names and marks are SVG on top. */
import type * as T from "three";
import { HIGH, S, mapness, worldX, worldZ, type Cam, type Lens, type Terrain } from "@/lib/terrain";

export interface SceneData {
  terrain: Terrain;
  /** Floor positions of the round values on the two floor axes, and heights of those on the up axis (all 0..1). */
  ticksX: number[];
  ticksZ: number[];
  ticksY: number[];
  /** The median budget on each floor axis (badness). */
  medX: number;
  medZ: number;
  dark: boolean;
  /** The picked model: its terraces keep their color, the rest step back. */
  hot: string | null;
}

export interface TerrainScene {
  build: (d: SceneData) => void;
  draw: (cam: Cam, l: Lens, w: number, h: number) => void;
  dispose: () => void;
}

export async function createScene(host: HTMLElement): Promise<TerrainScene> {
  const THREE = await import("three");
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const canvas = renderer.domElement;
  canvas.style.display = "block";
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  host.appendChild(canvas);
  const scene = new THREE.Scene(),
    content = new THREE.Group();
  scene.add(content);
  const sky = new THREE.HemisphereLight(new THREE.Color("white"), new THREE.Color("gray"), 1.75);
  const sun = new THREE.DirectionalLight(new THREE.Color("white"), 1.85);
  sun.position.set(5, 11, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.025;
  sun.shadow.radius = 3;
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 });
  scene.add(sky, sun);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  let walls: T.Material[] = [],
    flatOnly: { mat: T.Material; base: number }[] = [],
    last: { cam: Cam; l: Lens; w: number; h: number } | null = null,
    size = "";

  const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const clear = () => {
    for (const o of [...content.children]) {
      content.remove(o);
      const m = o as T.Mesh;
      m.geometry?.dispose();
      for (const mat of Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) mat.dispose();
    }
    walls = [];
    flatOnly = [];
  };

  const geometry = (pos: number[], nrm?: number[], col?: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    if (nrm) g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
    if (col) g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    return g;
  };
  const lines = (pos: number[], color: T.Color, opacity: number, order = 0) => {
    const l = new THREE.LineSegments(
      geometry(pos),
      new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
    );
    l.renderOrder = order;
    content.add(l);
    return l;
  };
  /** A flat rectangle on the floor plane, from badness bounds. */
  const slab = (x0: number, x1: number, z0: number, z1: number, y: number, mat: T.Material, order = 0) => {
    const a = worldX(x0),
      b = worldX(x1),
      c = worldZ(z0),
      d = worldZ(z1);
    const m = new THREE.Mesh(
      geometry([a, y, c, b, y, c, b, y, d, a, y, c, b, y, d, a, y, d], Array(6).fill([0, 1, 0]).flat()),
      mat,
    );
    m.renderOrder = order;
    content.add(m);
    return m;
  };

  const build = (data: SceneData) => {
    clear();
    const paper = new THREE.Color(css("--white")),
      bone = new THREE.Color(css("--bone")),
      hair = new THREE.Color(css("--hair")),
      grey = new THREE.Color(css("--grey")),
      good = new THREE.Color(css("--good"));
    sky.intensity = data.dark ? 1.9 : 1.75;
    sun.intensity = data.dark ? 1.7 : 1.85;
    const { terrain: t } = data;

    // Floor, with a thickness so the chart reads as an object standing in light.
    const floor = slab(0, 1, 0, 1, -0.004, new THREE.MeshLambertMaterial({ color: paper, side: THREE.DoubleSide }), -3);
    floor.receiveShadow = true;
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(S, 0.22, S),
      new THREE.MeshLambertMaterial({ color: hair.clone().lerp(paper, 0.35) }),
    );
    plinth.position.y = -0.118;
    content.add(plinth);
    slab(
      0,
      data.medX,
      0,
      data.medZ,
      0.002,
      new THREE.MeshBasicMaterial({
        color: good,
        transparent: true,
        opacity: data.dark ? 0.2 : 0.17,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
      -2,
    );
    const grid: number[] = [];
    for (const u of data.ticksX) grid.push(worldX(u), 0.006, S / 2, worldX(u), 0.006, -S / 2);
    for (const u of data.ticksZ) grid.push(-S / 2, 0.006, worldZ(u), S / 2, 0.006, worldZ(u));
    lines(grid, grey, 0.22, -1);

    // Back walls with the up axis ruled across them, so a terrace's height can be read off.
    const wallMat = new THREE.MeshBasicMaterial({
      color: grey,
      transparent: true,
      opacity: 0.07,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    walls.push(wallMat);
    const back = new THREE.Mesh(new THREE.PlaneGeometry(S, HIGH), wallMat);
    back.position.set(0, HIGH / 2, -S / 2);
    content.add(back);
    const side = new THREE.Mesh(new THREE.PlaneGeometry(S, HIGH), wallMat);
    side.rotation.y = Math.PI / 2;
    side.position.set(S / 2, HIGH / 2, 0);
    content.add(side);
    const ruled: number[] = [];
    for (const u of data.ticksY) {
      const y = u * HIGH;
      ruled.push(-S / 2, y, -S / 2, S / 2, y, -S / 2, S / 2, y, -S / 2, S / 2, y, S / 2);
    }
    ruled.push(
      -S / 2,
      0,
      -S / 2,
      -S / 2,
      HIGH,
      -S / 2,
      S / 2,
      0,
      -S / 2,
      S / 2,
      HIGH,
      -S / 2,
      S / 2,
      0,
      S / 2,
      S / 2,
      HIGH,
      S / 2,
    );
    walls.push(lines(ruled, grey, 0.42, -1).material as T.Material);

    // The terraces: a top per cell, and a wall wherever a neighbor is lower.
    const pos: number[] = [],
      nrm: number[] = [],
      col: number[] = [],
      edge: number[] = [],
      bands: number[] = [];
    const quad = (a: number[], b: number[], c: number[], d: number[], n: number[], color: T.Color) => {
      for (const v of [a, b, c, a, c, d]) {
        pos.push(...v);
        nrm.push(...n);
        col.push(color.r, color.g, color.b);
      }
    };
    const owners = new Map<string, T.Color>();
    for (const c of t.cells) {
      let color = owners.get(c.owner.id);
      if (!color) {
        // Higher terraces keep more of their lab color, so height also reads in the flat map.
        color = new THREE.Color(c.owner.color).lerp(data.dark ? bone : paper, 0.07 + 0.4 * (1 - c.h) ** 1.3);
        if (data.hot && data.hot !== c.owner.id) color.lerp(data.dark ? bone : paper, 0.56);
        owners.set(c.owner.id, color);
      }
      const y = c.h * HIGH,
        xa = worldX(c.x0),
        xb = worldX(c.x1),
        za = worldZ(c.z0),
        zb = worldZ(c.z1);
      quad([xa, y, za], [xb, y, za], [xb, y, zb], [xa, y, zb], [0, 1, 0], color);
      const sides: { n: number[]; other: ReturnType<typeof neighbor>; a: [number, number]; b: [number, number] }[] = [
        { n: [-1, 0, 0], other: neighbor(t, c.i - 1, c.j), a: [xa, za], b: [xa, zb] },
        { n: [1, 0, 0], other: neighbor(t, c.i + 1, c.j), a: [xb, zb], b: [xb, za] },
        { n: [0, 0, 1], other: neighbor(t, c.i, c.j - 1), a: [xb, za], b: [xa, za] },
        { n: [0, 0, -1], other: neighbor(t, c.i, c.j + 1), a: [xa, zb], b: [xb, zb] },
      ];
      for (const s of sides) {
        const low = (s.other?.h ?? 0) * HIGH,
          differs = s.other?.owner.id !== c.owner.id;
        if (differs && y >= low) edge.push(s.a[0], y + 0.006, s.a[1], s.b[0], y + 0.006, s.b[1]);
        if (y - low < 1e-4) continue;
        quad([s.a[0], low, s.a[1]], [s.b[0], low, s.b[1]], [s.b[0], y, s.b[1]], [s.a[0], y, s.a[1]], s.n, color);
        const out = [s.n[0] * 0.006, s.n[2] * 0.006];
        for (const u of data.ticksY) {
          const k = u * HIGH;
          if (k > low + 0.03 && k < y - 0.03)
            bands.push(s.a[0] + out[0], k, s.a[1] + out[1], s.b[0] + out[0], k, s.b[1] + out[1]);
        }
      }
    }
    if (pos.length) {
      const mesh = new THREE.Mesh(
        geometry(pos, nrm, col),
        new THREE.MeshLambertMaterial({
          vertexColors: true,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: 1,
          polygonOffsetUnits: 1,
        }),
      );
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      content.add(mesh);
      lines(edge, paper, 0.95, 1);
      lines(bands, paper, data.dark ? 0.28 : 0.55, 1);
    }

    // In the flat map the best-corner quadrant is drawn over the terraces too.
    const over = new THREE.MeshBasicMaterial({
      color: good,
      transparent: true,
      opacity: 0,
      depthTest: false,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    slab(0, data.medX, 0, data.medZ, HIGH + 0.1, over, 5);
    flatOnly.push({ mat: over, base: 0.1 });
    const rim = lines(
      [
        worldX(data.medX),
        HIGH + 0.11,
        worldZ(0),
        worldX(data.medX),
        HIGH + 0.11,
        worldZ(data.medZ),
        worldX(data.medX),
        HIGH + 0.11,
        worldZ(data.medZ),
        worldX(0),
        HIGH + 0.11,
        worldZ(data.medZ),
      ],
      good,
      0,
      6,
    );
    (rim.material as T.Material).depthTest = false;
    flatOnly.push({ mat: rim.material as T.Material, base: 1 });
    if (last) draw(last.cam, last.l, last.w, last.h);
  };

  const draw = (cam: Cam, l: Lens, w: number, h: number) => {
    last = { cam, l, w, h };
    if (!w || !h) return;
    if (size !== `${w}x${h}`) {
      size = `${w}x${h}`;
      renderer.setSize(w, h, false);
    }
    const flat = mapness(cam.el);
    // Lit from the side the shadows give height; in the flat map they are softened so they do not read as regions.
    sun.shadow.intensity = 1 - 0.55 * flat;
    for (const m of walls) m.opacity = ((m.userData.base ??= m.opacity) as number) * (1 - flat);
    for (const f of flatOnly) f.mat.opacity = f.base * flat;
    // The same frame `lens` describes, so the SVG marks land exactly on the surface.
    camera.left = -l.cx / l.zx;
    camera.right = (w - l.cx) / l.zx;
    camera.top = l.cy / l.zy;
    camera.bottom = -(h - l.cy) / l.zy;
    const basis = new THREE.Matrix4().makeBasis(
      new THREE.Vector3(...l.r),
      new THREE.Vector3(...l.u),
      new THREE.Vector3(...l.d),
    );
    camera.quaternion.setFromRotationMatrix(basis);
    camera.position.set(
      l.r[0] * l.uc + l.u[0] * l.vc + l.d[0] * 60,
      l.r[1] * l.uc + l.u[1] * l.vc + l.d[1] * 60,
      l.r[2] * l.uc + l.u[2] * l.vc + l.d[2] * 60,
    );
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  };

  return {
    build,
    draw,
    dispose: () => {
      clear();
      renderer.dispose();
      canvas.remove();
    },
  };
}

const neighbor = (t: Terrain, i: number, j: number) => t.grid[i]?.[j];

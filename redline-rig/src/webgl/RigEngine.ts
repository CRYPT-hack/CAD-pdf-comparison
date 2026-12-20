import * as T from "three";
import { gsap } from "gsap";
import { zones } from "../data/rigContent";
import type { RenderMode, Point } from "../types/app";
import { loadRigAsset } from "./loadRigAsset";
import { RigMaterialRegistry } from "./RigMaterialRegistry";
import { environment } from "./sea";

const path = (points: Point[]) =>
  new T.CatmullRomCurve3(
    points.map((p) => new T.Vector3(...p)),
    false,
    "catmullrom",
    0.42,
  );
const cameraPath = path([
  zones[0].eye,
  [39, 30, 46],
  zones[1].eye,
  [5, 24, 22],
  zones[2].eye,
  [-1, 26, 19],
  zones[3].eye,
  [-9, 34, 32],
  zones[4].eye,
]);
const targetPath = path([
  zones[0].look,
  [6, 24, 3],
  zones[1].look,
  [3, 21, 9],
  zones[2].look,
  [-4, 26, 7],
  zones[3].look,
  [1, 32, 0],
  zones[4].look,
]);
const pins = zones.map((z) => new T.Vector3(...z.pin.at));
const clamp = T.MathUtils.clamp;
interface Bridge {
  ready: () => void;
  zone: (index: number) => void;
  finish: () => void;
  error: () => void;
}
function free(o: T.Object3D) {
  const seen = new Set<T.Material>();
  o.traverse((a) => {
    if (a instanceof T.Mesh || a instanceof T.Line) {
      a.geometry.dispose();
      for (const m of Array.isArray(a.material) ? a.material : [a.material])
        if (!seen.has(m)) {
          seen.add(m);
          for (const val of Object.values(m))
            if (val instanceof T.Texture) val.dispose();
          m.dispose();
        }
    }
  });
}
export class RigEngine {
  private renderer = new T.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  private scene = new T.Scene();
  private camera = new T.PerspectiveCamera(47, 1, 0.16, 690);
  private observer: ResizeObserver;
  private registry?: RigMaterialRegistry;
  private sun = new T.DirectionalLight(0xfff4df, 2.64);
  private time = { value: 0 };
  private intro = { value: 1 };
  private look = new T.Vector3();
  private projected = new T.Vector3();
  private pointer = new T.Vector2();
  private drift = new T.Vector2();
  private elapsed = new T.Clock();
  private reduced = matchMedia("(prefers-reduced-motion: reduce)");
  private targetT = 0;
  private currentT = 0;
  private index = 0;
  private active = false;
  private destroyed = false;
  private endAt = 0;
  private lastTouch = 0;
  private down = 0;
  private events = new AbortController();
  private anchor: HTMLElement;
  constructor(
    private host: HTMLElement,
    private bridge: Bridge,
    url?: string,
  ) {
    const { renderer: r, scene: s, sun } = this;
    this.anchor = host.querySelector(".anchor")!;
    host.prepend(r.domElement);
    r.shadowMap.enabled = true;
    r.shadowMap.type = T.PCFSoftShadowMap;
    r.shadowMap.autoUpdate = false;
    s.fog = new T.FogExp2(0xc9d6e2, 0.0038);
    sun.position.set(35, 74, 47);
    sun.target.position.set(0, 25, 0);
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, {
      left: -49,
      right: 49,
      top: 49,
      bottom: -49,
      near: 1,
      far: 145,
    });
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.normalBias = 0.035;
    sun.shadow.bias = -0.00017;
    const rim = new T.DirectionalLight(0xb8dafe, 1.2);
    rim.position.set(-30, 50, -65);
    s.add(
      sun,
      sun.target,
      rim,
      new T.HemisphereLight(0xf2f8ff, 0x939da9, 1.85),
    );
    this.observer = new ResizeObserver(this.resize);
    this.observer.observe(host);
    const signal = this.events.signal;
    host.addEventListener(
      "wheel",
      (e) => {
        if (!this.active || Math.abs(e.deltaY) < 1) return;
        e.preventDefault();
        this.move(e.deltaY * (e.deltaMode ? 16 : 1));
      },
      { passive: false, signal },
    );
    host.addEventListener(
      "pointermove",
      (e) => {
        if (e.pointerType === "mouse")
          this.pointer.set(
            (e.clientX / host.clientWidth) * 2 - 1,
            (e.clientY / host.clientHeight) * 2 - 1,
          );
        else if (e.buttons && this.active && !this.reduced.matches) {
          this.move((this.lastTouch - e.clientY) * 2.4);
          this.lastTouch = e.clientY;
        }
      },
      { signal },
    );
    host.addEventListener(
      "pointerdown",
      (e) => {
        this.down = this.lastTouch = e.clientY;
      },
      { signal },
    );
    host.addEventListener(
      "pointerup",
      (e) => {
        if (
          e.pointerType !== "mouse" &&
          this.reduced.matches &&
          Math.abs(this.down - e.clientY) > 36
        )
          this.move(this.down - e.clientY);
      },
      { signal },
    );
    r.domElement.addEventListener(
      "webglcontextlost",
      (e) => {
        e.preventDefault();
        bridge.error();
      },
      { signal },
    );
    loadRigAsset(url)
      .then((rig) => {
        if (this.destroyed) {
          free(rig);
          return;
        }
        this.registry = new RigMaterialRegistry(rig);
        s.add(rig);
        this.time = environment(s, this.registry.uCadMix);
        this.resize();
        r.shadowMap.needsUpdate = true;
        this.frame();
        this.bridge.ready();
      })
      .catch((e) => {
        console.error(e);
        if (!this.destroyed) this.bridge.error();
      });
  }
  start() {
    this.active = true;
    gsap.to(this.intro, {
      value: 0,
      onUpdate: () => {
        this.dirty = true;
      },
      duration: this.reduced.matches ? 0 : 1.7,
      ease: "power3.out",
    });
  }
  private resize = () => {
    this.dirty = true;
    const { clientWidth: w, clientHeight: h } = this.host;
    if (!h || !w) return;
    this.renderer.setPixelRatio(
      Math.min(devicePixelRatio, 2, this.resolutionCap),
    );
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.registry)
      this.registry.width.value = this.renderer.domElement.width;
  };
  private lastStep = 0;
  private move(delta: number) {
    const now = performance.now();
    if (delta > 0 && this.currentT > 0.997 && this.targetT === 1) {
      if (this.endAt && now - this.endAt > 700) {
        this.active = false;
        this.bridge.finish();
      } else if (!this.endAt) this.endAt = now;
      return;
    }
    this.endAt = 0;
    if (this.reduced.matches) {
      if (now - this.lastStep > 300) {
        this.jump(this.index + Math.sign(delta));
        this.lastStep = now;
      }
    } else
      this.targetT = clamp(
        this.targetT + clamp(delta * 0.00052, -0.125, 0.125),
        0,
        1,
      );
  }
  jump(n: number) {
    this.endAt = 0;
    this.targetT = clamp(n / 4, 0, 1);
  }
  step(n: number) {
    this.jump(Math.round(this.targetT * 4) + n);
  }
  mode(mode: RenderMode) {
    const reg = this.registry;
    if (!reg) return;
    gsap.to(reg.uCadMix, {
      value: mode === "pbr" ? 0 : 1,
      duration: this.reduced.matches ? 0 : 0.85,
      ease: "power3.inOut",
      overwrite: true,
      onUpdate: () => reg.sync(),
    });
  }
  private frame = () => {
    if (this.destroyed) return;
    const elapsed = this.elapsed.getDelta(),
      dt = Math.min(0.05, elapsed),
      still = this.reduced.matches;
    // Adapt expensive fill on software rasterizers during continuous motion.
    if (
      !still &&
      this.active &&
      elapsed > 0.095 &&
      this.lastMix < 1 &&
      this.resolutionCap > 0.72
    ) {
      if (++this.slowFrames >= 7) {
        this.resolutionCap = Math.max(
          0.72,
          Math.min(devicePixelRatio, this.resolutionCap) * 0.7,
        );
        this.slowFrames = 0;
        this.resize();
      }
    } else this.slowFrames = 0;
    const { camera: c, currentT: t, targetT: dest } = this;
    const next =
      still || Math.abs(dest - t) < 0.0001
        ? dest
        : t + (dest - t) * (1 - Math.exp(-5 * dt));
    this.currentT = next;
    const ix = Math.round(next * 4);
    if (ix !== this.index) {
      this.index = ix;
      this.bridge.zone(ix);
    }
    cameraPath.getPoint(next, c.position);
    targetPath.getPoint(next, this.look);
    const upright = clamp((1.32 - c.aspect) * 0.88, 0, 1);
    const portrait = clamp((0.84 - c.aspect) * 2.6, 0, 1);
    const wide = Math.pow(Math.cos(next * Math.PI), 6);
    if (this.scene.fog instanceof T.FogExp2)
      this.scene.fog.density = 0.0038 / (1 + portrait * wide);
    // Keep the wider doorway and its marker in frame on a portrait phone.
    this.look.x += portrait * 2.1 * Math.pow(Math.sin(next * Math.PI), 12);
    c.position
      .sub(this.look)
      .multiplyScalar(
        1 +
          upright * (0.52 + 0.28 * wide) +
          portrait * (0.24 + 0.19 * wide) +
          this.intro.value * 0.45,
      )
      .add(this.look);
    this.drift.lerp(this.pointer, 1 - Math.exp(-3 * dt));
    c.lookAt(this.look);
    if (!still) {
      c.rotateY(-this.drift.x * 0.041);
      c.rotateX(-this.drift.y * 0.038);
      this.time.value += dt;
    }
    c.updateMatrixWorld();
    const p = this.projected.copy(pins[ix]).project(c);
    this.anchor.classList.toggle("toward-left", p.x > 0.16);
    this.anchor.classList.toggle("toward-right", p.x < -0.16);
    this.anchor.style.transform =
      "translate3d(" +
      ((p.x + 1) * this.host.clientWidth) / 2 +
      "px," +
      ((1 - p.y) * this.host.clientHeight) / 2 +
      "px,0)";
    this.anchor.style.visibility =
      Math.abs(p.x) < 0.94 && Math.abs(p.y) < 0.8 && p.z < 1
        ? "visible"
        : "hidden";
    const value = this.registry!.uCadMix.value;
    // Static drawings and reduced-motion sessions need no idle GPU work.
    if (
      this.dirty ||
      next !== t ||
      this.intro.value > 0 ||
      this.lastMix !== value ||
      (!still &&
        (value < 1 || this.drift.distanceToSquared(this.pointer) > 1e-9))
    ) {
      this.renderer.render(this.scene, c);
      this.lastMix = value;
      this.dirty = false;
    }
    this.raf = requestAnimationFrame(this.frame);
  };
  private raf = 0;
  private lastMix = -1;
  private dirty = true;
  private resolutionCap = 2;
  private slowFrames = 0;
  dispose() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.events.abort();
    this.observer.disconnect();
    if (this.registry) {
      gsap.killTweensOf(this.registry.uCadMix);
      this.registry.dispose();
    }
    gsap.killTweensOf(this.intro);
    free(this.scene);
    this.sun.shadow.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

import * as T from "three";
import { elevation, grain, sign } from "./textures";
import type { Part } from "./buildOilRig";
type Pair = {
  pbr: T.Mesh;
  cad: T.Mesh;
  pbrMaterial: T.MeshStandardMaterial;
  cadFillMaterial: T.MeshBasicMaterial;
  edgeLineSegment: T.LineSegments;
  diffMeta?: string;
  ghost?: boolean;
};
export class RigMaterialRegistry {
  readonly uCadMix = { value: 0 };
  readonly width = { value: 1 };
  readonly pairs: Pair[] = [];
  private steel = grain();
  private maps = new Map<string, T.Texture>();
  private texture(key: string, make: () => T.Texture) {
    if (!this.maps.has(key)) this.maps.set(key, make());
    return this.maps.get(key)!;
  }
  private swipe<M extends T.Material>(m: M, cad: boolean): M {
    const fill = cad && m instanceof T.MeshBasicMaterial;
    m.customProgramCacheKey = () =>
      fill ? "plotted" : cad ? "paper" : "steel";
    m.onBeforeCompile = (s) => {
      if (fill) {
        // A contour at grazing angles keeps smooth cylinder silhouettes visible
        // without plotting every longitudinal tessellation edge.
        s.vertexShader =
          "varying float facing;\n" +
          s.vertexShader.replace(
            "#include <project_vertex>",
            `#include <project_vertex>
 facing=dot(normalize(normalMatrix*normal),normalize(-mvPosition.xyz));`,
          );
        s.fragmentShader =
          "varying float facing;\n" +
          s.fragmentShader.replace(
            "#include <opaque_fragment>",
            `
 float contour=smoothstep(.0,max(.0001,1.35*fwidth(facing)),abs(facing));
 outgoingLight=mix(vec3(.008,.012,.021),outgoingLight,contour);
 #include <opaque_fragment>`,
          );
      }
      s.uniforms.uCadMix = this.uCadMix;
      s.uniforms.uWidth = this.width;
      s.fragmentShader =
        "uniform float uCadMix;uniform float uWidth;\n" +
        s.fragmentShader.replace(
          "#include <clipping_planes_fragment>",
          `#include <clipping_planes_fragment>
 if(gl_FragCoord.x/uWidth ${cad ? ">" : "<="} uCadMix) discard;`,
        );
    };
    return m;
  }
  constructor(rig: T.Group) {
    const meshes: T.Mesh[] = [];
    rig.traverse((o) => {
      if (o instanceof T.Mesh) meshes.push(o);
    });
    for (const pbr of meshes) {
      const { diff, ghost, color, wall, paint } = pbr.userData as Part;
      const source = (
        Array.isArray(pbr.material) ? pbr.material[0] : pbr.material
      ) as T.MeshStandardMaterial;
      const pbrMaterial = this.swipe(
        new T.MeshStandardMaterial({
          color: color || source.color || "#64748b",
          metalness: 0.27,
          roughness: 0.86,
          roughnessMap: this.steel,
          bumpMap: this.steel,
          bumpScale: 0.009,
          map: paint
            ? this.texture(paint, () => sign(paint))
            : source.map || null,
        }),
        false,
      );
      pbr.material = pbrMaterial;
      pbr.castShadow = pbr.receiveShadow = true;
      const cadFillMaterial = this.swipe(
        new T.MeshBasicMaterial({
          color: wall || diff ? "white" : "#f7f6f2",
          map: wall
            ? this.texture(wall, () => elevation(wall))
            : diff
              ? this.texture("hatch", () => sign("hatch"))
              : null,
          polygonOffset: true,
          polygonOffsetFactor: 1,
          polygonOffsetUnits: 1,
          fog: false,
        }),
        true,
      );
      const cad = new T.Mesh(pbr.geometry, cadFillMaterial);
      const edgeMat = ghost
        ? new T.LineDashedMaterial({
            color: "#2563eb",
            dashSize: 0.34,
            gapSize: 0.19,
            depthTest: false,
            fog: false,
          })
        : new T.LineBasicMaterial({
            color: diff ? "#d92d20" : "#151b26",
            fog: false,
          });
      const edgeLineSegment = new T.LineSegments(
        new T.EdgesGeometry(pbr.geometry, 24),
        this.swipe(edgeMat, true),
      );
      if (ghost) edgeLineSegment.computeLineDistances();
      edgeLineSegment.renderOrder = ghost ? 4 : diff ? 3 : 2;
      // Siblings share the authored local transform, including GLB nesting.
      for (const obj of [cad, edgeLineSegment]) {
        obj.position.copy(pbr.position);
        obj.quaternion.copy(pbr.quaternion);
        obj.scale.copy(pbr.scale);
        pbr.parent!.add(obj);
      }
      this.pairs.push({
        pbr,
        cad,
        pbrMaterial,
        cadFillMaterial,
        edgeLineSegment,
        diffMeta: diff,
        ghost,
      });
    }
    this.sync();
  }
  sync() {
    for (const a of this.pairs) {
      a.pbr.visible = !a.ghost && this.uCadMix.value < 1;
      a.cad.visible = !a.ghost && this.uCadMix.value > 0;
      a.edgeLineSegment.visible = this.uCadMix.value > 0;
    }
  }
  dispose() {
    this.steel.dispose();
    this.maps.forEach((m) => m.dispose());
  }
}

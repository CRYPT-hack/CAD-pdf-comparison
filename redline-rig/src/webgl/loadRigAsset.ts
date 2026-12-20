import type { Group } from "three";
import { buildOilRig } from "./buildOilRig";
// Asset coordinates in metres, Y up. Mesh extras use the Part keys.
export async function loadRigAsset(url?: string): Promise<Group> {
  if (!url) return buildOilRig();
  const [{ GLTFLoader }, { DRACOLoader }] = await Promise.all([
    import("three/examples/jsm/loaders/GLTFLoader.js"),
    import("three/examples/jsm/loaders/DRACOLoader.js"),
  ]);
  const decoder = new DRACOLoader().setDecoderPath("./draco/");
  try {
    return (await new GLTFLoader().setDRACOLoader(decoder).loadAsync(url))
      .scene;
  } finally {
    decoder.dispose();
  }
}

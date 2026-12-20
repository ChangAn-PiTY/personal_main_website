import * as T from 'three';

// The Blender armature has already posed the sleeping cat. Bind that evaluated
// pose, then apply small local rotations. Project lighting at the bind position.
export async function loadCat() {
  const [rig, buffer] = await Promise.all(
    ['sleep.json', 'sleep.bin'].map(async (file) => {
      const res = await fetch('room/assets/' + file);
      if (!res.ok) throw Error('Cat rig missing');
      return file.endsWith('json') ? res.json() : res.arrayBuffer();
    }),
  );
  return { rig, buffer };
}
export function createCat({ rig, buffer }, surface, scene) {
  const count = rig.vertices,
    geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(buffer, 0, count * 3), 3));
  geometry.setAttribute(
    'skinIndex',
    new T.BufferAttribute(new Uint8Array(buffer, count * 12, count * 4), 4),
  );
  geometry.setAttribute(
    'skinWeight',
    new T.BufferAttribute(new Uint8Array(buffer, count * 16, count * 4), 4, true),
  );
  geometry.setIndex(new T.BufferAttribute(new Uint16Array(buffer, count * 20), 1));
  const parent = [-1, 0, 1, 2, 3, 4, 4, 0, 7, 8, 9];
  const bones = rig.pivots.map((p, i) => {
    const bone = new T.Bone();
    bone.name = rig.bones[i];
    bone.position.fromArray(p);
    if (i) bone.position.sub(new T.Vector3(...rig.pivots[parent[i]]));
    return bone;
  });
  for (let i = 1; i < bones.length; i++) bones[parent[i]].add(bones[i]);
  const cat = new T.SkinnedMesh(geometry, surface);
  cat.name = 'SleepingCat';
  cat.add(bones[0]);
  scene.add(cat);
  cat.updateMatrixWorld(true);
  const skeleton = new T.Skeleton(bones);
  cat.bind(skeleton);
  cat.frustumCulled = false;
  return {
    cat,
    dispose: () => skeleton.dispose(),
    update(t, age) {
      const breath = 0.5 - 0.5 * Math.cos(t * 1.78 + 0.16 * Math.sin(t * 0.73));
      const lift = Math.min(1, age * 4.3) * Math.exp(-age * 0.86) * (1 + 0.24 * Math.sin(age * 8));
      const twitch = Math.pow(0.5 + 0.5 * Math.sin(t * 0.89), 18) * Math.sin(t * 15);
      const flick = Math.sin(age * 13) * Math.exp(-age * 1.8);
      bones[1].scale.set(1 + 0.025 * breath, 1 + 0.103 * breath, 1 + 0.018 * breath);
      bones[2].rotation.z = 0.036 * breath + 0.08 * lift;
      bones[3].rotation.z = 0.25 * lift;
      bones[4].rotation.y = 0.26 * lift;
      bones[4].rotation.z = -0.021 * breath + 0.145 * lift;
      bones[5].rotation.x = 0.25 * twitch + 0.63 * flick;
      bones[6].rotation.z = -0.125 * twitch - 0.47 * flick;
      for (let i = 7; i < 11; i++) {
        const u = t * 1.5 - (i - 7) * 0.45;
        bones[i].rotation.y =
          (0.04 + 0.019 * (i - 7)) * Math.sin(u) + 0.34 * lift * Math.sin(age * 5 - i * 0.44);
        bones[i].rotation.z = -0.024 - 0.027 * Math.cos(u) - 0.12 * lift;
      }
    },
  };
}

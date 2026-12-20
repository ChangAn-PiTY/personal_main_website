import * as T from 'three';
import { GLTFLoader } from './vendor/GLTFLoader.js';
import { MeshoptDecoder } from './vendor/meshopt_decoder.module.js';
import { world, bakeVisibility, createDust } from './lighting.js';

import { loadCat } from './cat.js';
import { createShelfBook } from './shelf-book.js';
import { createProps } from './props.js';
import { addFoliage } from './breeze.js';
import { interactions } from './atmosphere.js';
import { stations, stops, clamp } from './stations.js';
const lightweight = document.documentElement.hasAttribute('data-lightweight');
const assets = lightweight ? 'room/assets/phone/' : 'room/assets/';
const verticalLens = [74, 68, 67, 72, 66, 64];
const rad = T.MathUtils.degToRad;
const vec = new T.Vector3();

async function decodeTexture(url) {
  const response = await fetch(url);
  if (!response.ok) throw Error('Failed to load ' + url);
  const bitmap = await createImageBitmap(await response.blob(), {
    imageOrientation: 'flipY',
    colorSpaceConversion: 'none',
  });
  const texture = new T.Texture(bitmap);
  texture.flipY = false;
  texture.needsUpdate = true;
  return texture;
}

export async function openRoom(canvas, report = () => {}) {
  // A missing WebGL context is an expected path on unsupported devices.
  const options = { antialias: !lightweight, alpha: false, powerPreference: 'high-performance' };
  const context = canvas.getContext('webgl2', options);
  if (!context) throw new Error('当前浏览器无法启用 WebGL 2');
  const renderer = new T.WebGLRenderer({ canvas, context, ...options });
  renderer.setClearColor(0x85573e);
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(50, 1, 0.05, 68);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

  report(6);
  const meta = await fetch(assets + 'room.json')
    .then((r) => {
      if (!r.ok) throw Error('房间配置未能加载');
      return r.json();
    })
    .catch((error) => {
      renderer.dispose();
      throw error;
    });
  report(12);
  const jobs = [
    loadCat(),
    loader.loadAsync(assets + 'room.glb'),
    ...['light', 'foreground'].flatMap((layer) =>
      meta.views.map((_, i) => decodeTexture(assets + layer + i + '.webp')),
    ),
  ];
  let loaded = 0;
  const [catData, glb, ...maps] = await Promise.all(
    jobs.map(async (job) => {
      const value = await job;
      report(12 + (58 * ++loaded) / jobs.length);
      return value;
    }),
  ).catch((error) => {
    renderer.dispose();
    // An interrupted load must release even the bitmaps that finish late.
    for (const task of jobs.slice(2))
      task.then(
        (texture) => texture.image.close(),
        () => {},
      );
    throw error;
  });
  const anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  for (const map of maps) map.anisotropy = anisotropy;
  const room = glb.scene;
  // Upload in the initial render phase to prevent a stall on the first station switch.
  for (const [i, texture] of maps.entries()) {
    renderer.initTexture(texture);
    texture.image.close();
    report(70 + (18 * (i + 1)) / maps.length);
    // Yield between batches so controls respond while the room poster is visible.
    if (i % 2 === 1 && i + 1 < maps.length)
      await new Promise((resolve) =>
        window.PortfolioMotion.schedule(() => {
          resolve();
        }),
      );
  }
  const blade = room.getObjectByName('Rotor');
  const anchors = stops.map((s) => world(s.anchor));
  const extents = stops.map((s) => new T.Vector3(...s.extent));
  const targets = stops.map((s) => s.meshes.map((name) => room.getObjectByName(name)));
  const extras = interactions.map((it) => new T.Vector3(...it.point));
  const speaker = extras[interactions.findIndex(({ id }) => id === 'speaker')];
  const rotorCenter = world(meta.fanOrigin);
  const axis = world(meta.fanAxis);
  const center = world(meta.boardCenter);
  const [right, , up] = meta.boardBasis.map(world);
  const corners = [
    [-1, 1],
    [1, 1],
    [1, -1],
    [-1, -1],
  ].map(([x, y]) =>
    center
      .clone()
      .addScaledVector(right, x * 0.416)
      .addScaledVector(up, y * 0.252),
  );
  const ray = new T.Raycaster();
  blade.removeFromParent();
  const chimes = room.getObjectByName('Chime');
  const sleeping = room.getObjectByName('Cat');
  chimes.removeFromParent();
  sleeping.removeFromParent();
  sleeping.geometry.dispose();
  scene.add(room);
  const distant = new T.Mesh(new T.PlaneGeometry(60, 38));
  distant.position.set(13, 3, -6);
  distant.rotation.y = -Math.PI / 2;
  scene.add(distant);
  const shared = {
    clock: { value: 0 },
    hover: { value: 0 },
    pixel: { value: 1 },
    aimCenter: { value: anchors[0] },
    aimExtent: { value: extents[0] },
  };
  const dynamic = ['night', 'screen', 'bulb', 'gust', 'needle', 'led', 'press', 'interference'];
  for (const name of dynamic) shared[name] = { value: 0 };
  const foreground = new Set(['Fan', 'Easel', 'Table', 'Print', 'Tea']);
  room.children.forEach((mesh) => {
    mesh.visible = !foreground.has(mesh.name);
  });
  const lighting = bakeVisibility(renderer, scene, meta.views, maps, shared, lightweight);
  const original = new Set();
  scene.traverse((o) => {
    if (o.isMesh) {
      original.add(o.material);
      o.material = foreground.has(o.name) ? lighting.foreground : lighting.material;
      o.visible = true;
    }
  });
  const props = createProps(scene, shared, catData, lighting.foreground, chimes);
  const journal = createShelfBook(scene, targets[2]);
  chimes.geometry.dispose();
  addFoliage(scene, shared);
  original.add(blade.material);
  original.forEach((m) => m.dispose());
  blade.geometry.translate(-rotorCenter.x, -rotorCenter.y, -rotorCenter.z);
  blade.geometry.computeVertexNormals();
  blade.position.copy(rotorCenter);
  blade.material = new T.MeshStandardMaterial({
    color: 0x76996b,
    roughness: 0.38,
    metalness: 0.16,
    side: T.DoubleSide,
  });
  const sunset = new T.DirectionalLight(0xffdf9e, 3.3);
  sunset.position.set(4, 3, 1.8);
  const fill = new T.HemisphereLight(0xe8daca, 0xa48060, 1.35);
  const dust = createDust(shared);
  scene.add(blade, sunset, fill, dust);
  // Allow the driver to link the room's materials while the print is still visible.
  report(90);
  if (renderer.extensions.has('KHR_parallel_shader_compile')) await renderer.compileAsync(scene, camera);

  const eyes = stations.map((s) => world(meta.views[s.view][0]));
  const axes = stations.map((s) => world(meta.views[s.view][1]).normalize());
  const direction = new T.Vector3(),
    look = new T.Vector3();
  const cameraPath = new T.CatmullRomCurve3(meta.views.slice(0, 4).map((v) => world(v[0])));
  const cameraAim = new T.CatmullRomCurve3(meta.views.slice(0, 4).map((v) => world(v[1]).normalize()));
  const current = new T.Vector3(),
    correction = new T.Vector3();
  function preserveApproach(curve, keys, blend, total, t) {
    if (total <= 0.0001) return;
    // Curve correction goes to zero at both endpoints, including on interruption.
    correction.lerpVectors(keys[0], keys[1], t);
    curve.getPoint(t, current);
    blend.addScaledVector(current.sub(correction), total);
  }
  let w = 1,
    h = 1,
    aspect = 1;
  function resize() {
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    aspect = w / h;
    const scale = Math.min(
      window.devicePixelRatio,
      lightweight ? 2 : 1.65,
      Math.sqrt((lightweight ? 1050000 : 3456000) / (w * h)),
    );
    // Keep fractional DPR from rounding the viewport and drawing buffer differently.
    if (lightweight) renderer.setSize(Math.floor(w * scale), Math.floor(h * scale), false);
    else {
      renderer.setPixelRatio(scale);
      renderer.setSize(w, h, false);
    }
    shared.pixel.value = (scale * h) / 950;
    camera.aspect = aspect;
  }
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  function project(position) {
    vec.copy(position).project(camera);
    return [(vec.x + 1) * 0.5 * w, (1 - vec.y) * 0.5 * h];
  }
  // A zero-timeout fence avoids a blocking readback during initial shader compilation.
  let fence = null,
    presented = false;
  function checkFirstFrame() {
    if (presented) return;
    if (!fence) {
      fence = context.fenceSync(context.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!fence) presented = true;
      else context.flush();
      report(97);
      return;
    }
    const result = context.clientWaitSync(fence, 0, 0);
    if (result === context.TIMEOUT_EXPIRED) return;
    context.deleteSync(fence);
    fence = null;
    presented = true;
  }
  function pose({ weights, x, y, yaw, pitch, hover, aim, time, life, reading, approach = 0 }) {
    const total = weights.reduce((s, v) => s + Math.max(0, v), 0) || 1;
    const home = Math.max(0, weights[0]) / total,
      first = Math.max(0, weights[1]) / total;
    const start = clamp((Math.atan(aspect * 0.454) * 360) / Math.PI, 74.8, 84);
    let fov = 0,
      lift = 0;
    camera.position.set(0, 0, 0);
    direction.set(0, 0, 0);
    for (const [i, station] of stations.entries()) {
      const weight = Math.max(weights[i], 0) / total;
      camera.position.addScaledVector(eyes[i], weight);
      direction.addScaledVector(axes[i], weight);
      fov +=
        weight *
        (i === 0
          ? start
          : clamp(
              (Math.atan((Math.tan(rad(station.fov / 2)) * aspect) / 1.778) * 360) / Math.PI,
              station.fov - 4,
              station.fov + 9,
            ));
      if (i >= 2) lift += weight * (1 - weight);
    }
    const pair = home + first;
    const t = first / Math.max(pair, 1e-6);
    preserveApproach(cameraPath, eyes, camera.position, pair, t);
    preserveApproach(cameraAim, axes, direction, pair, t);
    const gain = 0.24 + 0.76 * home;
    camera.position.x += x * 0.074 * gain;
    camera.position.y += y * 0.044 * gain + 0.41 * lift;
    camera.position.addScaledVector(direction, Math.max(0, total - 1) * 0.65);
    // Interpolate from a bounded portrait field to the original horizontal field.
    const portrait = clamp((1.42 - aspect) / 0.65, 0, 1);
    if (portrait) {
      const lens = weights.reduce((sum, value, i) => sum + (Math.max(0, value) * verticalLens[i]) / total, 0);
      const fit = (2 * Math.atan(Math.tan(rad(lens / 2)) * aspect) * 180) / Math.PI;
      fov += (fit - fov) * portrait;
    }
    if (approach) {
      camera.position.addScaledVector(direction, -0.15 * approach);
      fov += 3.6 * approach;
    }
    look.copy(camera.position).add(direction);
    camera.lookAt(look);
    camera.rotateY(rad(yaw - x * 2.5 * gain - portrait * home * 2.7));
    camera.rotateX(rad(pitch + y * 1.5 * gain - portrait * home * 3.5));
    camera.fov = (2 * Math.atan(Math.tan(rad(fov * 0.5)) / aspect) * 180) / Math.PI;
    camera.updateProjectionMatrix();
    if (reading.pan || reading.up) {
      camera.projectionMatrix.elements[9] -= 2 * (reading.up || 0);
      camera.projectionMatrix.elements[8] += 2 * reading.pan;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    }
    camera.updateMatrixWorld(true);
    journal.update(camera, reading, life.night, h);
    shared.clock.value = time;
    shared.hover.value = hover;
    if (aim > 0) {
      shared.aimCenter.value = anchors[aim - 1];
      shared.aimExtent.value = extents[aim - 1];
    }
    lighting.update(camera.position, camera.getWorldDirection(direction));
    for (const field of dynamic) shared[field].value = life[field];
    blade.quaternion.setFromAxisAngle(axis, -life.angle);
    sunset.intensity = 3.3 - 2.71 * life.night;
    fill.intensity = 1.35 - 0.76 * life.night;
    props.update(time, life);
    renderer.render(scene, camera);
    checkFirstFrame();
    // The listener follows the final camera, including drag and device tilt.
    vec.copy(speaker).applyMatrix4(camera.matrixWorldInverse);
    const distance = vec.length();
    return {
      radio: { distance, side: vec.x / Math.max(distance, 0.001) },
      nav: anchors.map(project),
      items: extras.map((p) => {
        const depth = vec.copy(p).applyMatrix4(camera.matrixWorldInverse).z;
        const unit = (-0.5 * h * camera.projectionMatrix.elements[5]) / depth;
        return [...project(p), unit];
      }),
    };
  }
  function hit(x, y, only = 0) {
    ray.setFromCamera({ x: (x * 2) / w - 1, y: 1 - (y * 2) / h }, camera);
    let result = 0,
      distance = Infinity;
    targets.forEach((meshes, i) => {
      if (only && i + 1 !== only) return;
      const hit = ray.intersectObjects(meshes, false)[0];
      if (!hit || hit.distance > distance) return;
      // Books also live under the television, and the tea set includes a tray.
      if (
        !anchors[i]
          .clone()
          .sub(hit.point)
          .divide(extents[i])
          .toArray()
          .every((v) => Math.abs(v) < 1.55)
      )
        return;
      distance = hit.distance;
      result = i + 1;
    });
    return result;
  }
  let disposed = false;
  let pending;
  function prepareNight() {
    if (pending) return pending;
    pending = (async () => {
      const night = [];
      try {
        for (const layer of ['light', 'foreground']) {
          for (let i = 0; i < meta.views.length; i++) {
            if (disposed) throw Error('Room closed');
            const texture = await decodeTexture(assets + 'night-' + layer + i + '.webp');
            night.push(texture);
            texture.anisotropy = anisotropy;
            if (!disposed) renderer.initTexture(texture);
            texture.image.close();
            if (i % 2 === 1)
              await new Promise((resolve) =>
                window.PortfolioMotion.schedule(() => {
                  resolve();
                }),
              );
          }
        }
        if (disposed) throw Error('Room closed');
        lighting.installNight(night);
      } catch (error) {
        night.forEach((tex) => tex.dispose());
        pending = null;
        throw error;
      }
    })();
    return pending;
  }
  return {
    get presented() {
      return presented;
    },
    prepareNight,
    pose,
    hit,
    corners: () => corners.map(project),
    deskPoint: () => project(anchors[1]),
    dispose() {
      if (disposed) return;
      disposed = true;
      if (fence) context.deleteSync(fence);
      observer.disconnect();
      journal.dispose();
      props.dispose();
      lighting.dispose();
      const materials = new Set();
      scene.traverse((o) => {
        o.geometry?.dispose();
        if (o.material) materials.add(o.material);
      });
      materials.forEach((mat) => mat.dispose());

      renderer.dispose();
    },
  };
}

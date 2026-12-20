import * as T from 'three';
import { clamp } from './stations.js';

const width = 0.218,
  height = 0.276;
const ease = (x, a, b) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// Draw the cloth covers once. The gold rule, ginkgo leaf and type belong to
// the moving mesh, so parallax, foreshortening and depth testing stay intact.
function jacket(spine) {
  const c = document.createElement('canvas');
  c.width = spine ? 112 : 512;
  c.height = 648;
  const g = c.getContext('2d'),
    w = c.width,
    h = c.height;
  g.fillStyle = '#1c4943';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#f5e6bd0c';
  for (let y = 0; y < h; y += 3) g.fillRect(0, y, w, 1);
  for (let x = 0; x < w; x += 4) g.fillRect(x, 0, 1, h);
  const light = g.createLinearGradient(0, 0, w, 0);
  for (const [p, a] of [
    [0, '#031b1a80'],
    [0.09, '#ffebbd27'],
    [0.45, '#fff3d400'],
    [1, '#00191455'],
  ])
    light.addColorStop(p, a);
  g.fillStyle = light;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = g.fillStyle = '#eed394';
  g.lineWidth = 2;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const serif = ' "Songti SC",SimSun,serif';
  if (spine) {
    for (const y of [38, 45, 584, 591]) g.fillRect(0, y, w, 3);
    g.font = '54px' + serif;
    Array.from('秋予长安').forEach((s, i) => g.fillText(s, w / 2, 171 + i * 73));
    g.font = 'italic 34px Georgia';
    g.fillText('01', w / 2, 516);
  } else {
    g.strokeRect(36, 31, w - 67, h - 62);
    g.strokeRect(42, 37, w - 79, h - 74);
    g.font = '25px Georgia';
    g.fillText('Q I U Y U   C H A N G A N', w / 2, 95);
    g.font = '76px' + serif;
    g.fillText('秋 予 长 安', w / 2, 196);
    g.save();
    g.translate(250, 439);
    g.rotate(-0.19);
    for (let i = -13; i <= 13; i++) {
      const a = i * 0.084,
        r = 131 + 4 * Math.cos(i * 1.5) - 17 * Math.exp(-i * i * 0.45);
      g.beginPath();
      g.moveTo(0, 0);
      g.quadraticCurveTo(18 * Math.sin(a), -57, r * Math.sin(a), -r * Math.cos(a));
      g.stroke();
    }
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(-3, 41, -28, 71);
    g.stroke();
    g.restore();
    g.font = '22px' + serif;
    g.fillText('个 人 手 记', w / 2, 555);
  }
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return new T.MeshBasicMaterial({ map });
}
export function createShelfBook(scene, targets) {
  const book = new T.Group(),
    lid = new T.Group();
  book.name = 'Journal';
  lid.name = 'JournalHinge';
  scene.add(book);
  book.add(lid);
  const green = new T.MeshBasicMaterial({ color: 0x234d43 });
  const ivory = new T.MeshBasicMaterial({ color: 0xf4e5c8 });
  const cover = jacket(false),
    spine = jacket(true);
  function box(parent, w, h, d, x, z, material) {
    const o = new T.Mesh(new T.BoxGeometry(w, h, d), material);
    o.position.set(x, 0, z);
    parent.add(o);
    return o;
  }
  box(book, width, height, 0.005, width / 2, -0.045, green);
  box(book, width - 0.012, height - 0.012, 0.038, width / 2, -0.023, ivory);
  box(lid, width, height, 0.005, width / 2, 0, green);
  box(book, 0.005, height, 0.05, 0, -0.022, green);
  function label(parent, w, h, x, z, ry, material) {
    const o = new T.Mesh(new T.PlaneGeometry(w, h), material);
    o.position.set(x, 0, z);
    o.rotation.y = ry;
    parent.add(o);
    targets.push(o);
    return o;
  }
  label(lid, width, height, width / 2, 0.0027, 0, cover);
  label(lid, width - 0.01, height - 0.01, width / 2, -0.0027, Math.PI, ivory);
  const binding = label(book, 0.05, height, -0.0027, -0.022, -Math.PI / 2, spine);
  binding.name = 'JournalSpine';
  const start = new T.Vector3(-0.086, 2.132, -5.648);
  const origin = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI / 2);
  const target = new T.Vector3(),
    color = new T.Color(),
    white = new T.Color(1, 1, 1);
  function update(camera, reading, night, h) {
    const { lift: t, bounds } = reading;
    book.visible = t < 1;
    if (!book.visible) return;
    const release = ease(t, 0, 0.29),
      face = ease(t, 0.18, 0.78),
      open = ease(t, 0.57, 0.96);
    book.position.copy(start);
    book.position.z += release * 0.32;
    book.quaternion.copy(origin).slerp(camera.quaternion, face);
    lid.rotation.y = -Math.PI * open;
    book.scale.setScalar(1);
    if (t && bounds) {
      // Fit the front cover to the right leaf in CSS pixels on the camera plane.
      const distance = 0.635;
      const pixel = (2 * distance) / (h * camera.projectionMatrix.elements[5]);
      // As the lid swings toward the lens, allow for its depth. The leading
      // edge stays inside the viewport instead of crossing the navigation.
      const clearance = Math.sin(Math.PI * open) * bounds.w * pixel * 0.5;
      target.set(-(1 - open) * bounds.w * 0.21 * pixel, -bounds.dy * pixel, -distance - clearance);
      camera.localToWorld(target);
      book.position.lerp(target, face);
      book.position.y += 0.054 * Math.sin(face * Math.PI);
      book.scale.set(
        1 + face * ((bounds.w * pixel) / (2 * width) - 1),
        1 + face * ((bounds.h * pixel) / height - 1),
        1,
      );
    }
    color
      .setRGB(1, 0.88, 0.71)
      .multiplyScalar(0.85 - 0.47 * night)
      .lerp(white, face);
    cover.color.copy(color);
    spine.color.copy(color);
  }
  return {
    update,
    dispose() {
      cover.map.dispose();
      spine.map.dispose();
    },
  };
}

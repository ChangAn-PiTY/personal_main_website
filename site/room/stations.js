// Anchors are in the original Blender coordinates. View indices refer to the
// corresponding measured pose in the bake manifest, not to a CSS screen position.
export const stations = [
  { id: 'room', label: '房间', name: '房间', view: 0, fov: 76 },
  {
    id: 'easel',
    detail: 'gallery',
    label: '摄影',
    name: '摄影作品',
    object: '画架',
    en: 'Photography',
    action: '展开影集',
    view: 3,
    fov: 56,
    anchor: [-0.628, 1.398, 0.958],
    extent: [0.46, 0.34, 0.42],
    meshes: ['Easel', 'Print'],
  },
  {
    id: 'desk',
    detail: 'projects',
    label: '项目',
    name: '个人项目',
    object: '书桌',
    en: 'Projects',
    action: '查看项目',
    view: 4,
    fov: 61,
    anchor: [1.52, 5.54, 1.054],
    extent: [0.96, 0.73, 0.58],
    meshes: ['Desk'],
  },
  {
    id: 'shelf',
    detail: 'about',
    label: '关于',
    name: '关于我',
    object: '书架',
    en: 'About me',
    action: '翻开手记',
    view: 5,
    fov: 64,
    anchor: [-0.17, 5.55, 2.44],
    extent: [0.85, 1.14, 0.45],
    meshes: ['Shelf', 'Books'],
  },
  {
    id: 'table',
    detail: 'services',
    label: '服务',
    name: '合作服务',
    object: '茶桌',
    en: 'Services',
    action: '浏览服务',
    view: 6,
    fov: 54,
    anchor: [2.24, 2.05, 0.77],
    extent: [0.79, 0.43, 1.14],
    meshes: ['Table', 'Tea'],
  },
  {
    id: 'radio',
    detail: 'contact',
    label: '联系',
    name: '联系我',
    object: '收音机',
    en: 'Contact',
    action: '查看联系方式',
    view: 7,
    fov: 51,
    anchor: [3.585, 6.376, 0.893],
    extent: [0.234, 0.184, 0.2],
    meshes: ['Radio'],
  },
];
export const stops = stations.slice(1);
export const indexFor = (key) => stations.findIndex((s) => s.id === key || s.detail === key);
const aliases = { hero: 'room', works: 'gallery', 'about-intro': 'about' };
export function readRoute() {
  const hash = location.hash.slice(1);
  const name = aliases[hash] || hash;
  return indexFor(name) < 0 ? 'room' : name;
}
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

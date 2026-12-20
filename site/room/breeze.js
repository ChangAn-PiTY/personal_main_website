import * as T from 'three';

// Curved blades are anchored at the stem. A travelling wave bends the tips,
// using the same gust and time as the chimes and the shadows on the floor.
export function addFoliage(scene, uniforms) {
  let seed = 635;
  const next = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const positions = [],
    motion = [],
    faces = [];
  function leaf(root, a, len, width, rise, indoor) {
    const origin = positions.length / 3,
      turn = next() * 0.98 - 0.49;
    const varied = next(),
      sway = next() * 6.28;
    for (let i = 0; i <= 5; i++) {
      const u = i / 5;
      const y = u * rise + Math.sin(u * Math.PI) * len * 0.16;
      const half = width * Math.sin(u * Math.PI);
      const theta = a + turn * u;
      for (const side of [-1, 0, 1]) {
        positions.push(
          root.x + len * u * Math.cos(theta) - Math.sin(theta) * side * half,
          root.y + y + half * (side * 0.47 - Math.abs(side) * 0.3),
          root.z + len * u * Math.sin(theta) + Math.cos(theta) * side * half,
        );
        motion.push(u, sway, varied + 0.13 * side, Number(indoor));
      }
      if (i === 0) continue;
      for (let j = 0; j < 2; j++) {
        const v = origin + i * 3 + j;
        faces.push(v - 3, v, v - 2, v - 2, v, v + 1);
      }
    }
  }
  for (const [y, x, z] of [
    [1.73, 4.28, -6.412],
    [2.135, 4.29, -6.41],
    [1.965, 4.285, -6.412],
  ]) {
    for (let j = 0; j < 9; j++)
      leaf(
        { x, y, z },
        j * 0.698 + next() * 0.36,
        0.108 + next() * 0.156,
        0.009 + next() * 0.013,
        next() * 0.18 - 0.14,
        true,
      );
  }
  const bark = new T.MeshStandardMaterial({ color: 0x201422, roughness: 0.89 });
  function branch(p, d, level) {
    const q = p.clone().add(d);
    const r = 0.0021 * level;
    const twig = new T.Mesh(new T.CylinderGeometry(r * 0.5, r, d.length(), 5), bark);
    twig.position.lerpVectors(p, q, 0.5);
    twig.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), d.clone().normalize());
    scene.add(twig);
    for (let j = 0; j < (level > 2 ? 13 : 8); j++) {
      const start = p.clone().lerp(q, next());
      leaf(
        start,
        next() * 6.28,
        0.069 + next() * 0.165,
        0.026 + next() * 0.028,
        next() * 0.15 - 0.12,
        false,
      );
    }
    if (level > 1)
      for (const side of [-1, 1]) {
        const b = d.clone().multiplyScalar(0.67);
        b.y += 0.215 * side;
        b.x += next() * 0.62 - 0.31;
        b.z += next() * 0.48 - 0.24;
        branch(q, b, level - 1);
      }
  }
  branch(new T.Vector3(6.58, 3.57, -1.31), new T.Vector3(-0.21, -0.51, -1.29), 4);
  branch(new T.Vector3(6.62, 3.49, -2.03), new T.Vector3(-0.16, -0.37, -1.29), 4);
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  g.setAttribute('info', new T.Float32BufferAttribute(motion, 4));
  g.setIndex(faces);
  scene.add(
    new T.Mesh(
      g,
      new T.ShaderMaterial({
        uniforms,
        side: T.DoubleSide,
        vertexShader: `
      uniform float gust,clock,night;
      attribute vec4 info;
      varying vec3 color;
      void main(){
        vec3 p=position;
        float wave=sin(clock*1.92+info.y*.22+position.z)+gust;
        p.xz+=info.x*info.x*mix(.043,.013,info.w)*vec2(wave,sin(clock*1.86+info.y)+gust);
        p.y+=info.x*mix(.034,.012,info.w)*sin(wave+info.y+clock*1.37);
        float hue=clamp(info.z+.087*wave,0.,1.);
        vec3 outside=mix(vec3(.197,.124,.144),vec3(.636,.395,.17),hue);
        vec3 inside=mix(vec3(.19,.184,.05),vec3(.57,.63,.22),hue);
        color=mix(mix(outside,inside,info.w),mix(vec3(.025,.038,.101),vec3(.142,.171,.247),hue)*(.78+.41*info.w),night);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
        fragmentShader: 'varying vec3 color;void main(){gl_FragColor=vec4(color,1.);}',
      }),
    ),
  );
  const field = new T.BufferGeometry(),
    spark = [];
  for (let i = 0; i < 43; i++) spark.push(5.22 + next() * 2, 0.46 + next() * 2.75, -next() * 8);
  field.setAttribute('position', new T.Float32BufferAttribute(spark, 3));
  scene.add(
    new T.Points(
      field,
      new T.ShaderMaterial({
        uniforms,
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        vertexShader: `
      uniform float clock,night,pixel;
      varying float light;
      void main(){
        float seed=position.z*24.;
        float t=clock*(.44+.15*sin(seed));
        vec3 pos=position+vec3(.07*cos(t+seed),.115*sin(2.*t+seed),.17*sin(t-seed));
        vec4 mv=modelViewMatrix*vec4(pos,1.);
        light=night*pow(.5+.5*sin(t*3.+seed),4.);
        gl_PointSize=clamp(pixel*68./(-mv.z),3.,14.);
        gl_Position=projectionMatrix*mv;
      }`,
        fragmentShader: `
      varying float light;
      void main(){float r=distance(gl_PointCoord,vec2(.5));gl_FragColor=vec4(1.,.93,.48,light*(exp(-130.*r*r)+.33*exp(-22.*r*r)));}
    `,
      }),
    ),
  );
}

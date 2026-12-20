import * as T from 'three';
import { createCat } from './cat.js';

function solid(scene, geometry, material, x, y, z) {
  const mesh = new T.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  scene.add(mesh);
  return mesh;
}
function glow(scene, position, tint, size) {
  const material = new T.ShaderMaterial({
    uniforms: { tint: { value: new T.Vector3(...tint) }, intensity: { value: 0 } },
    blending: T.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec2 st;
      void main(){
        st=uv-.5;
        vec4 mv=modelViewMatrix*vec4(0.,0.,0.,1.);
        mv.xy+=position.xy;
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader: `
      uniform vec3 tint;
      uniform float intensity;
      varying vec2 st;
      void main(){
        float r=length(st);
        float a=.51*exp(-18.*r*r)+.89*exp(-160.*r*r);
        gl_FragColor=vec4(tint*intensity*a,1.-smoothstep(.35,.5,r));
      }`,
  });
  solid(scene, new T.PlaneGeometry(size, size), material, ...position);
  return material.uniforms.intensity;
}

function radio(scene, shared) {
  // The display sits just in front of the original inset glass and behind its bezel.
  const dial = solid(
    scene,
    new T.PlaneGeometry(0.335, 0.055),
    new T.ShaderMaterial({
      uniforms: shared,
      vertexShader:
        'varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `
      varying vec2 st;
      uniform float led,needle,night;
      void main(){
        vec2 p=st;
        float scale=abs(fract(40.*p.x+.5)-.5);
        float major=abs(fract(8.*p.x+.5)-.5);
        float lines=1.-smoothstep(.025,.1,scale);
        float ink=lines*step(p.y, .73)*step(.48-.21*step(major,.04),p.y);
        ink+=.52*(1.-smoothstep(.009,.036,abs(p.y-.748)));
        float cursor=1.-smoothstep(.002,.008,abs(p.x-needle));
        vec3 panel=vec3(.27,.136,.088)*(1.-night*.45);
        panel+=vec3(.33,.185,.055)*led*(.63+.37*cos((p.y-.5)*5.));
        panel+=ink*vec3(.63,.51,.32)*(.55+.45*led);
        gl_FragColor=vec4(mix(panel,vec3(1.,.29,.063),cursor*.96),1.);
      }`,
    }),
    3.587,
    0.931,
    -6.394,
  );
  dial.name = 'Tuner';
  const pilot = solid(
    scene,
    new T.SphereGeometry(0.0065, 14, 8),
    new T.MeshBasicMaterial({ color: 0xfe7734 }),
    3.429,
    0.932,
    -6.389,
  );
  const flare = glow(scene, [3.429, 0.932, -6.381], [1, 0.24, 0.05], 0.076);
  const dialGrip = solid(
    scene,
    new T.BoxGeometry(0.015, 0.059, 0.008),
    new T.MeshStandardMaterial({ color: 0x693324, roughness: 0.31 }),
    3.704,
    0.828,
    -6.361,
  );
  return (s) => {
    pilot.material.color.setRGB(0.21 + s.led * 0.79, 0.015 + 0.18 * s.led, 0.008);
    flare.value = s.led;
    dialGrip.rotation.z = -0.67 - s.needle * 3.3;
    dialGrip.position.z = -6.361 - 0.004 * s.press;
  };
}

function television(scene, shared) {
  const poster = new T.TextureLoader().load('assets/bilibili/miaozhai.webp');
  const monitor = new T.PlaneGeometry(0.494, 0.383, 28, 20);
  const verts = monitor.attributes.position;
  for (let i = 0; i < verts.count; i++) {
    const x = verts.getX(i) / 0.247,
      y = verts.getY(i) / 0.1915;
    verts.setZ(i, -0.025 * (x * x + y * y));
  }
  const screen = solid(
    scene,
    monitor,
    new T.ShaderMaterial({
      uniforms: { ...shared, poster: { value: poster } },
      transparent: true,
      depthWrite: false,
      vertexShader:
        'varying vec2 st;void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `
      varying vec2 st;
      uniform sampler2D poster;
      uniform float screen,clock,interference;
      float rand(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5);}
      void main(){
        vec2 p=st-.5;
        vec2 q=abs(p)-vec2(.4,.39);
        if(length(max(q,0.))>.099)discard;
        float aperture=smoothstep(.05,.81,screen);
        float signal=1.-smoothstep(.001+aperture*.49,.012+aperture*.5,abs(p.y));
        float noise=rand(floor(st*vec2(162.,112.))+floor(clock*22.));
        float jitter=(rand(vec2(floor(p.y*53.),floor(clock*14.)))-.5)*interference;
        vec2 coord=p*(1.+.095*dot(p,p))+.5;
        coord.x=.14+.72*coord.x+.138*jitter;
        vec3 film=texture2D(poster,coord).rgb;
        vec3 crt=mix(film*vec3(.86,1.06,1.21),vec3(noise),.055+.86*interference);
        crt+=vec3(.12,.25,.35)*(.68+.3*sin(clock*2.));
        crt*=.896+.104*cos(st.y*576.);
        crt+=vec3(.23)*exp(-180.*pow(abs(p.y-fract(clock*.42)+.5),2.));
        crt=crt*(1.-dot(p,p)*1.36)+vec3(.64,.88,1.)*(1.-aperture);
        gl_FragColor=vec4(crt,signal*smoothstep(.0,.13,screen));
      }`,
    }),
    4.157,
    1.32,
    0.302,
  );
  screen.rotation.y = -Math.PI / 2;
  const halo = glow(scene, [4.098, 1.32, 0.302], [0.14, 0.34, 0.55], 0.92);
  return {
    screen,
    dispose: () => poster.dispose(),
    update(s) {
      screen.visible = s.screen > 0.002;
      halo.value = s.screen * (0.33 + s.interference * 0.34);
    },
  };
}

// Three ribbons rise at staggered phases. Width, density and curl vary with height.
function makeSteam(scene, shared) {
  const steam = new T.ShaderMaterial({
    uniforms: shared,
    side: T.DoubleSide,
    depthWrite: false,
    transparent: true,
    blending: T.AdditiveBlending,
    vertexShader: `
      varying vec2 st;
      varying float strength;
      uniform float clock,gust;
      void main(){
        st=uv;
        float v=uv.y;
        float id=position.z;
        float t=clock*1.33+id;
        vec3 center=vec3((v*.024+.006)*sin(7.*v-t)+.078*v*v+.033*gust*v,v*(.27+.038*sin(id)),.016*sin(t+v*5.));
        vec4 mv=modelViewMatrix*vec4(center,1.);
        mv.x+=(uv.x-.5)*(.016+.069*v);
        strength=.46+.38*sin(8.*v-t*1.5);
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader: `
      varying vec2 st;
      varying float strength;
      uniform float night;
      void main(){
        float a=exp(-17.*(st.x-.5)*(st.x-.5))*smoothstep(.0,.11,st.y)*pow(1.-st.y,1.38);
        gl_FragColor=vec4(1.,.918,.83,a*strength*(.42-.12*night));
      }`,
  });
  for (let i = 0; i < 3; i++) {
    const g = new T.PlaneGeometry(0.05, 0.3, 1, 28);
    g.translate(0, 0, i * 2.094);
    const m = solid(scene, g, steam, 1.951, 0.842, -2.572);
    m.frustumCulled = false;
  }
}

function chimes(scene, source) {
  // Regroup the three original glass bells by their suspension points. Move the
  // ensemble along the same lintel so it remains reachable from the central view.
  const bells = [];
  const colors = [0x89b7a9, 0x8aa4cd, 0xdf9580];
  const positions = source.geometry.attributes.position;
  const all = source.geometry.index.array;
  for (let i = 0; i < 3; i++) {
    const z = [-0.11, -0.225, -0.335][i];
    const pivot = new T.Group();
    pivot.position.set(4.63, 3.235, -1.61 - i * 0.171);
    const shell = [],
      paper = [],
      chain = [];
    for (let k = 0; k < all.length; k += 3) {
      if (Math.abs(positions.getZ(all[k]) - z) > 0.052) continue;
      const y = positions.getY(all[k]);
      const part = y < 3.1 ? paper : y > 3.177 && y < 3.26 ? shell : chain;
      part.push(all[k], all[k + 1], all[k + 2]);
    }
    const make = (ids, material) => {
      const g = new T.BufferGeometry();
      g.setAttribute('position', positions.clone());
      g.setIndex(ids);
      g.translate(-4.944, -3.276, -z);
      g.computeVertexNormals();
      return solid(pivot, g, material, 0, 0, 0);
    };
    make(
      shell,
      new T.MeshPhongMaterial({
        color: 0xaed4d7,
        specular: 0xfffcf0,
        shininess: 88,
        transparent: true,
        opacity: 0.57,
        side: T.DoubleSide,
      }),
    );
    const slip = make(
      paper,
      new T.MeshStandardMaterial({ color: colors[i], side: T.DoubleSide, emissive: 0x351b0e }),
    );
    make(chain, new T.MeshBasicMaterial({ color: 0x97522a }));
    const rim = solid(
      pivot,
      new T.TorusGeometry(0.036, 0.0027, 6, 24),
      new T.MeshStandardMaterial({ color: 0xe0aa52, metalness: 0.26 }),
      0,
      -0.094,
      0,
    );
    rim.rotation.x = Math.PI / 2;
    pivot.scale.setScalar(1.38);
    scene.add(pivot);
    bells.push({ pivot, slip });
  }
  return (t, s) =>
    bells.forEach(({ pivot, slip }, i) => {
      const swing = s.swing * Math.sin(s.bellAge * (10.4 - i * 0.37) + i * 0.85);
      pivot.rotation.z = 0.075 * Math.sin(t * 2.65 + i * 0.42) + 0.07 * s.gust + 0.64 * swing;
      pivot.rotation.x = 0.07 * Math.cos(t * 2.57 + i * 0.56) + 0.19 * swing;
      slip.rotation.y = 0.36 * Math.sin(t * 1.85 + i) + 0.5 * swing;
    });
}

export function createProps(scene, shared, catData, surface, bellMesh) {
  const cat = createCat(catData, surface, scene);
  const televisionSet = television(scene, shared);
  const tune = radio(scene, shared);
  const ring = chimes(scene, bellMesh);
  makeSteam(scene, shared);
  const lamp = glow(scene, [1.005, 1.423, -5.59], [1, 0.58, 0.136], 0.63);
  return {
    update(t, state) {
      cat.update(t, state.catAge);
      ring(t, state);
      televisionSet.update(state);
      tune(state);
      lamp.value = state.bulb * (0.72 + 0.018 * Math.sin(t * 2.6));
    },
    dispose() {
      cat.dispose();
      televisionSet.dispose();
    },
  };
}

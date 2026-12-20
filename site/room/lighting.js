import * as T from 'three';

// Rasterise visibility once for each projection. Only five views are bound per frame.
// An occluded surface borrows its light from the next visible camera, never from
// the object in front. Camera and projection matrices stay in WebGL coordinates.
export function bakeVisibility(renderer, scene, views, images, shared, lightweight = false) {
  const limits = [0.16, 54];
  const uniforms = { ...shared };
  const targets = [],
    projections = [];
  const detailUniforms = { ...uniforms };
  for (let slot = 0; slot < 5; slot++) {
    for (const field of ['matrix', 'depth', 'weight']) {
      uniforms[field + slot] = detailUniforms[field + slot] = { value: null };
    }
    uniforms['night' + slot] = { value: null };
    detailUniforms['night' + slot] = { value: null };
    uniforms['light' + slot] = { value: null };
    detailUniforms['light' + slot] = { value: null };
  }
  let nocturne;
  function installNight(images) {
    nocturne = images;
  }
  const previous = renderer.getRenderTarget();
  const depthOnly = new T.MeshBasicMaterial({ side: T.DoubleSide, colorWrite: false });
  scene.overrideMaterial = depthOnly;
  for (const [i, [origin, direction, horizontal, w, h]] of views.entries()) {
    const fov = T.MathUtils.radToDeg(2 * Math.atan((Math.tan((horizontal * Math.PI) / 360) * h) / w));
    const source = new T.PerspectiveCamera(fov, w / h, ...limits);
    source.position.copy(world(origin));
    source.lookAt(source.position.clone().add(world(direction)));
    source.updateMatrixWorld(true);
    const size = Math.min(lightweight ? (i === 0 ? 1088 : 800) : i === 0 ? 1920 : 1376, w);
    const height = Math.round((size * h) / w);
    const target = new T.WebGLRenderTarget(size, height, {
      depthTexture: new T.DepthTexture(size, height, T.UnsignedIntType),
      format: T.RedFormat,
      minFilter: T.NearestFilter,
      magFilter: T.NearestFilter,
    });
    targets.push(target);
    renderer.setRenderTarget(target);
    renderer.render(scene, source);
    projections.push({
      id: i,
      eye: source.position,
      axis: world(direction).normalize(),
      matrix: new T.Matrix4().multiplyMatrices(source.projectionMatrix, source.matrixWorldInverse),
      light: images[i],
      detail: images[i + views.length],
      depth: target.depthTexture,
      score: 0,
    });
  }
  scene.overrideMaterial = null;
  depthOnly.dispose();
  renderer.setRenderTarget(previous);

  // A wide master covers the edge of the view while dragging. The next four
  // projections have continuous weights, fading to zero before a slot changes.
  const master = projections[8];
  const choices = projections.filter((p) => p !== master);
  function bind(i, p, weight) {
    uniforms['matrix' + i].value = p.matrix;
    uniforms['depth' + i].value = p.depth;
    uniforms['light' + i].value = p.light;
    detailUniforms['light' + i].value = p.detail;
    uniforms['night' + i].value = nocturne?.[p.id] || p.light;
    detailUniforms['night' + i].value = nocturne?.[p.id + views.length] || p.detail;
    uniforms['weight' + i].value = weight;
  }
  function update(eye, direction) {
    for (const p of choices) {
      const shift = p.eye.distanceToSquared(eye);
      const turn = 1 - direction.dot(p.axis);
      p.score = 1 / (0.065 + shift + turn * 1.85);
    }
    choices.sort((a, b) => b.score - a.score);
    const floor = choices[4].score;
    for (let i = 0; i < 4; i++) {
      const value = choices[i].score;
      bind(
        i,
        choices[i],
        Math.max(0, (value - floor) / choices[0].score) * Math.sqrt(value / choices[0].score) + 0.00015,
      );
    }
    bind(4, master, 0.008);
  }

  // The maps are display-referred EEVEE lighting, including Filmic grading.
  const material = new T.ShaderMaterial({
    uniforms,
    side: T.DoubleSide,
    vertexShader: `
      #include <skinning_pars_vertex>
      varying vec3 spot;
      varying vec4 p0,p1,p2,p3,p4;
      uniform mat4 matrix0,matrix1,matrix2,matrix3,matrix4;
      void main(){
        vec4 pos=modelMatrix*vec4(position,1.);
        spot=pos.xyz;
        p0=matrix0*pos; p1=matrix1*pos; p2=matrix2*pos; p3=matrix3*pos; p4=matrix4*pos;
        #ifdef USE_SKINNING
          vec3 transformed=position;
          #include <skinbase_vertex>
          #include <skinning_vertex>
          pos=modelMatrix*vec4(transformed,1.);
        #endif
        gl_Position=projectionMatrix*viewMatrix*pos;
      }`,
    fragmentShader: `
      varying vec3 spot;
      varying vec4 p0,p1,p2,p3,p4;
      uniform sampler2D night0,night1,night2,night3,night4;
      uniform float night,screen,bulb,gust,led;
      uniform sampler2D light0,light1,light2,light3,light4;
      uniform sampler2D depth0,depth1,depth2,depth3,depth4;
      uniform float weight0,weight1,weight2,weight3,weight4,clock,hover;
      uniform vec3 aimCenter;
      uniform vec3 aimExtent;
      float hash(vec2 p){
        vec3 v=fract(p.xyx*vec3(.1031,.1030,.0973));
        v+=dot(v,v.yzx+33.33);
        return fract((v.x+v.y)*v.z);
      }
      float noise(vec2 p){
        vec2 i=floor(p),f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),
                   mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      vec4 sampleView(sampler2D tex,sampler2D dusk,sampler2D mask,vec4 coord,float key){
        vec3 uvw=coord.xyz/max(.01,coord.w)*.5+.5;
        vec2 border=min(uvw.xy,1.-uvw.xy);
        float inside=smoothstep(.0,.022,min(border.x,border.y))*step(.12,coord.w);
        float test=texture2D(mask,uvw.xy).r;
        float visible=1.-smoothstep(.00014,.00043,(uvw.z-test)*coord.w);
        float weight=inside*mix(.009,1.,visible)*key;
        vec3 color=vec3(0.);
        if(night<1.)color=texture2D(tex,uvw.xy).rgb;
        if(night>0.)color=mix(color,texture2D(dusk,uvw.xy).rgb,night);
        #ifdef NEAR_LAYER
          weight*=smoothstep(.0,.06,color.r+color.g+color.b);
        #endif
        return vec4(color*weight,weight);
      }
      void main(){
        vec4 maps=sampleView(light0,night0,depth0,p0,weight0)+sampleView(light1,night1,depth1,p1,weight1)
                 +sampleView(light2,night2,depth2,p2,weight2)+sampleView(light3,night3,depth3,p3,weight3)
                 +sampleView(light4,night4,depth4,p4,weight4);
        vec3 col=maps.rgb/max(maps.a,.000001);
        if(maps.a<.000001) col=vec3(.36,.237,.17);
        // World-space dapple, travelling across the slats, wall and tatami.
        vec2 leaf=vec2(spot.z-.79*spot.x,spot.y-.34*spot.x);
        float wind=clock*.58+gust*.65;
        leaf+=vec2(.078*sin(wind*1.2+leaf.y*3.2),.046*cos(wind+leaf.x*2.2));
        float sun=smoothstep(.65,.96,col.r)*smoothstep(.28,.75,col.g);
        float shade=smoothstep(.52,.84,noise(leaf*2.)*.56+noise(leaf*7.+.07*sin(wind*1.7))*.44);
        col*=1.-shade*sun*.21*(1.-night*.74);
        // Ground the moving foreground against the tatami at its measured foot positions.
        if(spot.y < .256){
          vec2 plane=vec2(spot.x,-spot.z);
          vec2 table=abs(plane-vec2(2.30,2.141)) - vec2(.544,.886);
          float easel=min(distance(plane,vec2(-.622,1.08)),
                       min(distance(plane,vec2(-.322,1.494)),distance(plane,vec2(-.89,1.595))));
          float d=min(length(table),easel*1.25);
          float base=1.-smoothstep(.098,.236,distance(plane,vec2(.607,5.05)));
          col*=1.-.32*(1.-smoothstep(.024,.106,d))-.22*base;
        }
        col+=vec3(.018,.011,.004)*sun*(.5+.5*sin(wind))*(1.-night);
        // Window and skylight stay cool while the shaded bulb warms nearby timber.
        vec3 lamp=spot-vec3(1.015,1.425,-5.655);
        float pool=exp(-dot(lamp,lamp)*1.16);
        vec3 radio=spot-vec3(3.575,.935,-6.39);
        float cabinet=exp(-1.5*dot(radio,radio));
        float warm=clamp(pool*1.6+cabinet*.85,0.,1.);
        col*=mix(vec3(1.),mix(vec3(.456,.595,.91),vec3(1.17,1.02,.95),warm),night);
        col+=vec3(.166,.072,.022)*pool*bulb+vec3(.65,.45,.135)*exp(-dot(lamp,lamp)*116.)*bulb;
        col+=vec3(.14,.033,.003)*led*exp(-dot(radio,radio)*21.);
        vec3 crt=spot-vec3(4.167,1.3,.25);
        col+=vec3(.05,.135,.22)*screen*exp(-2.*dot(crt,crt));
        if(spot.y<.94 && spot.y>.82){
          vec2 delta=(spot.xz-vec2(-.085,-4.46))*vec2(4.1,5.4);
          col*=1.-.33*exp(-dot(delta,delta)*1.6);
        }
        vec3 local=abs(spot-aimCenter)/aimExtent;
        float radius=max(max(local.x,local.y),local.z);
        col+=hover*vec3(.125,.09,.056)*(1.-smoothstep(.68,1.16,radius));
        gl_FragColor=vec4(col,1.);
      }`,
  });

  const foreground = new T.ShaderMaterial({
    uniforms: detailUniforms,
    defines: { NEAR_LAYER: 1 },
    vertexShader: material.vertexShader,
    fragmentShader: material.fragmentShader,
    side: T.DoubleSide,
  });

  return {
    material,
    foreground,
    update,
    installNight,
    dispose() {
      material.dispose();

      foreground.dispose();
      targets.forEach((t) => t.dispose());
      images.forEach((tex) => tex.dispose());
      nocturne?.forEach((tex) => tex.dispose());
    },
  };
}

export function world([x, y, z]) {
  return new T.Vector3(x, z, -y);
}

// Sparse luminous motes in shafts of sunlight. Position is independent of camera motion.
export function createDust(shared) {
  const g = new T.BufferGeometry();
  const coords = [];
  let seed = 7301;
  function rand() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  for (let i = 0; i < 980; i++) {
    const x = rand() * 4.85 - 0.45,
      y = rand() * 3.45 + 0.35;
    coords.push(x, y, -5.8 + x * 0.83 + (rand() - 0.5) * 3.1);
  }
  g.setAttribute('position', new T.Float32BufferAttribute(coords, 3));
  const mat = new T.ShaderMaterial({
    uniforms: shared,
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `
      uniform float clock,pixel,night;
      varying float light;
      void main(){
        float seed=position.x*32.9+position.y*56.;
        float t=clock*(.19+.13*sin(seed));
        vec3 pos=position+vec3(.14*sin(seed+t),.2*cos(t*1.5+seed*3.),.09*sin(t+seed*2.));
        vec4 mv=modelViewMatrix*vec4(pos,1.);
        gl_Position=projectionMatrix*mv;
        float shaft=smoothstep(.12,.64,sin((pos.y-.34*pos.x)*9.)*.5+.5);
        float desk=exp(-distance(vec3(1.,1.45,-5.6),pos));
        light=mix(shaft,.16+desk*1.45,night)*(.28+.2*sin(t*3.+seed))*smoothstep(.2,2.,-mv.z);
        gl_PointSize=clamp((9.+5.*sin(seed*10.))*pixel/max(1.,-mv.z),1.,5.);
      }`,
    fragmentShader: `
      varying float light;
      void main(){
        float falloff=max(0.,1.-length(gl_PointCoord-.5)*2.);
        gl_FragColor=vec4(1.,.91,.66,light*falloff);
      }`,
  });
  return new T.Points(g, mat);
}

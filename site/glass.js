// Parametric optical study. No model, environment texture or framework is required.
(() => {
  "use strict";
  const vertex = `#version 300 es
precision highp float;
in vec2 uv;
uniform vec3 form;
uniform vec3 pose;
out vec3 position, normal, radial, axisA, axisB;
out vec2 radii;
out float phase;

mat2 turn(float a) { return mat2(cos(a),sin(a),-sin(a),cos(a)); }

vec3 spine(float a) {
  float r = dot(form,vec3(.565+.056*cos(3.*a+.2),.55+.114*sin(4.*a),.58));
  float z = dot(form,vec3(.208*sin(2.*a+.5),.13*cos(4.*a),.054*sin(6.*a)));
  return vec3(r*cos(a),r*sin(a),z);
}

vec3 sampleSurface(vec2 st,out vec3 axis1,out vec3 axis2,out vec2 size,out vec3 center) {
  float a=st.x, b=st.y;
  center=spine(a);
  vec3 tangent=normalize(spine(a+.001)-spine(a-.001));
  vec3 u=normalize(cross(tangent,vec3(0,0,1)));
  vec3 v=cross(u,tangent);
  float twist=1.5*a+.4+form.y*.6*sin(2.*a)+form.z*.24*sin(3.*a);
  axis1=u*cos(twist)+v*sin(twist);
  axis2=-u*sin(twist)+v*cos(twist);
  float w=dot(form,vec3(.291+.019*cos(3.*a),.203+.036*sin(2.*a),.255));
  float h=dot(form,vec3(.125,.164,.211));
  size=vec2(w,h);
  return center+axis1*w*cos(b)+axis2*h*sin(b);
}

vec3 rotate(vec3 p) {
  p.xy=turn(pose.z)*p.xy;
  p.yz=turn(pose.x)*p.yz;
  p.xz=turn(pose.y)*p.xz;
  return p;
}
void main(){
  vec3 a,b,c,tmp1,tmp2,tmp3;
  vec2 s,unused;
  vec3 p=sampleSurface(uv,a,b,s,c);
  vec3 t=sampleSurface(uv+vec2(.002,0),tmp1,tmp2,unused,tmp3)
        -sampleSurface(uv-vec2(.002,0),tmp1,tmp2,unused,tmp3);
  vec3 v=-a*s.x*sin(uv.y)+b*s.y*cos(uv.y);
  normal=normalize(rotate(cross(t,v)));
  axisA=rotate(a);axisB=rotate(b);
  radii=s;radial=rotate(p-c);
  position=rotate(p);
  phase=uv.x;
  gl_Position=vec4(position.xy,-position.z,1.015-position.z*.14);
}`;

  const fragment = `#version 300 es
precision highp float;
in vec3 position, normal, radial, axisA, axisB;
in vec2 radii;
in float phase;
uniform vec3 form;
uniform vec2 light;
out vec4 color;

float band(float x,float w,float blur) {
  return 1.-smoothstep(w,w+blur,abs(x));
}
float studio(vec3 ray) {
  vec3 d=normalize(ray);
  float y=d.y+.22*d.x-.12*light.y;
  float x=d.x-.32*d.y+.1*light.x;
  float tone=.81+.15*d.y;
  tone-=.72*band(y+.49,.026,.13);
  tone-=.73*band(x+.77,.047,.22);
  tone-=.32*band(x-.65,.14,.18);
  tone+=.77*band(x-.42,.035,.045);
  tone+=.69*band(y+.34,.014,.04);
  tone+=1.35*band(y-.48,.064,.038);
  tone-=.88*band(d.z-.33,.04,.15);
  tone+=.93*band(d.z-.08,.02,.052);
  return max(.014,tone);
}
// Intersect the internal ray with the local elliptical cross section.
// A second refraction at the exit produces the bright and dark bands.
vec3 transmitted(vec3 eye,vec3 n,float eta,out float depth){
  vec3 ray=refract(eye,n,eta);
  vec2 p=vec2(dot(radial,axisA),dot(radial,axisB))/radii;
  vec2 d=vec2(dot(ray,axisA),dot(ray,axisB))/radii;
  depth=clamp(-2.*dot(p,d)/max(.001,dot(d,d)),0.,.66);
  vec2 e=(p+depth*d)/radii;
  vec3 back=normalize(axisA*e.x+axisB*e.y);
  vec3 outRay=refract(ray,-back,1./eta);
  if(dot(outRay,outRay)<.001) outRay=reflect(ray,back);
  return outRay;
}
void main(){
  vec3 eye=normalize(position-vec3(0,0,6.85));
  vec3 n=normalize(normal);
  if(dot(n,eye)>0.)n=-n;
  float ribs=dot(form,vec3(0.,.012,.14));
  vec3 tangent=normalize(cross(axisA,axisB));
  n=normalize(n+ribs*sin(phase*88.)*tangent);
  float facing=abs(dot(n,eye));
  float rim=pow(1.-facing,3.);
  vec3 reflection=reflect(eye,n);
  float depth;
  vec3 outRay=transmitted(eye,n,.68,depth);
  vec3 spectral=normalize(outRay-eye+.0001);
  float dispersion=.014+.02*rim;
  vec3 sky=vec3(studio(outRay-dispersion*spectral),studio(outRay),studio(outRay+dispersion*spectral));
  vec3 tint=mix(vec3(.65,.81,.91),vec3(1.,.868,.69),smoothstep(-.48,.4,position.x-.7*position.y));
  vec3 glass=mix(vec3(.94,.96,.97),sky,.86)*mix(vec3(1.),tint,depth*1.6);
  float fresnel=.085+.82*rim;
  vec3 reflected=vec3(studio(reflection))*vec3(.93,.975,1.);
  vec3 value=mix(glass,reflected,fresnel);
  float line=reflection.y+.42*reflection.x+.16*light.x;
  float shine=band(line-.46,.018,.055)+.9*band(line+.57,.007,.026);
  value+=shine*.45+.14*band(line-.58,.025,.17);
  value*=1.-.52*band(facing-.19,.025,.082);
  value+=.78*band(facing,.04,.11);
  value+=.1*cos(vec3(0.,2.,4.)+depth*34.+position.y*9.)*smoothstep(.38,.98,abs(reflection.x))*(1.-facing);
  vec2 projected=(position.xy+outRay.xy*.48)*14.;
  float dist=length(fract(projected)-.5);
  float grain=1.-smoothstep(.018,.04+min(.12,fwidth(dist)),dist);
  value-=.17*grain*max(0.,-outRay.z)*smoothstep(.45,.87,facing);
  color=vec4(value,1.);
}`;

  function shader(gl, type, source) {
    const pass = gl.createShader(type);
    gl.shaderSource(pass, source);
    gl.compileShader(pass);
    if (!gl.getShaderParameter(pass, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(pass));
    return pass;
  }
  function mesh(gl, program) {
    const around = 384,
      across = 84;
    const vertices = new Float32Array((around + 1) * (across + 1) * 2);
    const indices = new Uint16Array(around * across * 6);
    for (let i = 0, k = 0; i <= around; i++) {
      for (let j = 0; j <= across; j++) {
        const n = i * (across + 1) + j;
        vertices[2 * n] = (i / around) * Math.PI * 2;
        vertices[2 * n + 1] = (j / across) * Math.PI * 2;
        if (i === around || j === across) continue;
        const next = n + across + 1;
        indices.set([n, next, n + 1, n + 1, next, next + 1], k);
        k += 6;
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    const uv = gl.getAttribLocation(program, "uv");
    gl.enableVertexAttribArray(uv);
    gl.vertexAttribPointer(uv, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indices, gl.STATIC_DRAW);
    return indices.length;
  }
  function build(canvas) {
    const gl = canvas.getContext("webgl2", {
      alpha: true,
      antialias: true,
      powerPreference: "low-power",
    });
    if (!gl) return null;
    const program = gl.createProgram();
    gl.attachShader(program, shader(gl, gl.VERTEX_SHADER, vertex));
    gl.attachShader(program, shader(gl, gl.FRAGMENT_SHADER, fragment));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.enable(gl.DEPTH_TEST);
    const count = mesh(gl, program);
    const uniform = (name) => gl.getUniformLocation(program, name);
    const pose = uniform("pose"),
      form = uniform("form"),
      light = uniform("light");
    return ({ size, angles, weights, pointer }) => {
      if (canvas.width !== size || canvas.height !== size) {
        canvas.width = canvas.height = size;
        gl.viewport(0, 0, size, size);
      }
      gl.uniform3fv(pose, angles);
      gl.uniform3fv(form, weights);
      gl.uniform2fv(light, pointer);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
    };
  }
  window.PortfolioGlass = { build };
})();

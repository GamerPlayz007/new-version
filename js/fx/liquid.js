// Effect 1 · Liquid cursor reveal. A metaball mask that follows the cursor and
// melts through the topographic surface to a molten layer underneath.
import { $, watch, loop, reduced } from './util.js';

const VERT = `attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}`;
const FRAG = `
precision highp float;
uniform vec2 uRes; uniform float uTime; uniform vec3 uP[18];
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*n(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return v;}
void main(){
  vec2 p=(gl_FragCoord.xy-.5*uRes)/uRes.y;
  // surface: topographic contours on ultramarine
  float e=fbm(p*1.4+vec2(0.,uTime*.015));
  float c=fract(e*11.);
  float line=smoothstep(0.,.05,c)*smoothstep(.14,.06,c);
  vec3 base=mix(vec3(.012,.024,.12),vec3(.045,.075,.33),e*e*1.3);
  base+=vec3(.42,.5,1.)*line*.16;
  vec2 g=fract(gl_FragCoord.xy/28.)-.5; base+=vec3(.25,.3,.7)*smoothstep(.06,.0,length(g))*.25;
  // molten layer
  vec2 q=p*2.1;
  float w=fbm(q+1.6*fbm(q+vec2(uTime*.12,-uTime*.08))+uTime*.04);
  vec3 m=mix(vec3(.16,.03,.32),vec3(1.,.31,.37),smoothstep(.25,.5,w));
  m=mix(m,vec3(1.,.82,.25),smoothstep(.48,.66,w));
  m=mix(m,vec3(1.,.97,.86),smoothstep(.7,.82,w));
  // metaball field from the cursor trail
  float f=0.;
  for(int i=0;i<18;i++){vec2 d=p-uP[i].xy;f+=uP[i].z/(dot(d,d)+.0004);}
  f*=1.+.45*(n(p*7.+uTime*.8)-.5);
  float mask=smoothstep(1.,1.12,f);
  float rim=smoothstep(.72,.98,f)*(1.-mask);
  vec3 col=mix(base,m,mask)+vec3(1.,.82,.25)*rim*.55;
  // vignette
  col*=1.-.35*length(p*vec2(.6,1.));
  gl_FragColor=vec4(col,1.);
}`;

export function initLiquid() {
  const hero = $('.hero'), cv = $('#liquid'), ring = $('#cursor-ring');
  const gl = cv.getContext('webgl', { antialias: false, alpha: false, preserveDrawingBuffer: false });
  if (!gl) { hero.style.background = 'radial-gradient(circle at 70% 30%, #1b2a9a, #03061f 70%)'; return; }

  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(pr); gl.useProgram(pr);
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const uRes = gl.getUniformLocation(pr, 'uRes'), uTime = gl.getUniformLocation(pr, 'uTime'), uP = gl.getUniformLocation(pr, 'uP');

  const N = 18;
  const trail = []; // {x,y,s}
  const head = { x: 0.35, y: 0.05, tx: 0.35, ty: 0.05 };
  let lastMove = -10, inside = false;
  const data = new Float32Array(N * 3);

  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, 1.5) * (innerWidth > 1400 ? 0.8 : 1);
    cv.width = Math.round(cv.clientWidth * dpr); cv.height = Math.round(cv.clientHeight * dpr);
    gl.viewport(0, 0, cv.width, cv.height);
  }
  addEventListener('resize', resize); resize();

  function toP(e) {
    const r = cv.getBoundingClientRect();
    return { x: (e.clientX - r.left - r.width / 2) / r.height, y: -(e.clientY - r.top - r.height / 2) / r.height };
  }
  hero.addEventListener('pointermove', e => {
    const p = toP(e); head.tx = p.x; head.ty = p.y; lastMove = performance.now() / 1000; inside = true;
    ring.style.transform = `translate(${e.clientX}px,${e.clientY}px)`; ring.classList.add('on');
  });
  hero.addEventListener('pointerleave', () => { inside = false; ring.classList.remove('on'); });
  hero.addEventListener('pointerdown', e => { const p = toP(e); for (let i = 0; i < 6; i++) trail.push({ x: p.x + (Math.random() - .5) * .1, y: p.y + (Math.random() - .5) * .1, s: 1.6 }); });

  let acc = 0;
  const vis = watch(hero, '0px');
  loop(vis, (dt, t) => {
    // idle wander so the effect is alive before anyone touches it
    if (!inside && t - lastMove > 1.5) {
      const a = t * (reduced ? 0.05 : 0.35);
      head.tx = Math.sin(a) * 0.55 + 0.1; head.ty = Math.sin(a * 1.7) * 0.18 + 0.02;
    }
    const k = 1 - Math.exp(-dt * 10);
    head.x += (head.tx - head.x) * k; head.y += (head.ty - head.y) * k;
    acc += dt;
    if (acc > 0.025) { acc = 0; trail.push({ x: head.x, y: head.y, s: 1 }); }
    while (trail.length > N - 1) trail.shift();
    for (const p of trail) p.s *= Math.exp(-dt * 1.9);
    const R = 0.016;
    data[0] = head.x; data[1] = head.y; data[2] = R * 1.5;
    for (let i = 0; i < N - 1; i++) {
      const p = trail[i];
      data[(i + 1) * 3] = p ? p.x : 9; data[(i + 1) * 3 + 1] = p ? p.y : 9; data[(i + 1) * 3 + 2] = p ? R * p.s * 0.55 : 0;
    }
    gl.uniform2f(uRes, cv.width, cv.height); gl.uniform1f(uTime, t); gl.uniform3fv(uP, data);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  });
}

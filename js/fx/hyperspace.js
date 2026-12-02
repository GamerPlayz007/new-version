// Effect 7 · Hyperspace tunnel. A full-screen warp used as the jump between the hub and a game.
import { $, reduced } from './util.js';

const FRAG = `
precision highp float;
uniform vec2 uRes; uniform float uZ, uSpeed, uFlash, uTime;
float h1(float n){return fract(sin(n*91.345)*43758.5453);}
void main(){
  vec2 p=(gl_FragCoord.xy-.5*uRes)/uRes.y;
  float r=length(p), a=atan(p.y,p.x);
  float z=.32/max(r,.002)+uZ;
  float au=a/6.28318;
  // tunnel ribs
  float ga=abs(fract(au*28.)-.5)*2.; float gz=abs(fract(z*.9)-.5)*2.;
  float grid=smoothstep(.93,1.,ga)*.6+smoothstep(.9,1.,gz)*.8;
  vec3 col=vec3(.05,.09,.45)*grid;
  // star streaks
  float id=floor(au*220.); float hh=h1(id);
  float lw=abs(fract(au*220.)-.5);
  float line=smoothstep(.22,.0,lw);
  float seg=fract(z*.22+hh*17.);
  float len=.04+.5*clamp(uSpeed/6.,0.,1.);
  float dash=smoothstep(0.,.01,seg)*(1.-smoothstep(len*.3,len,seg));
  float st=line*dash*step(.45,hh);
  col+=mix(vec3(.55,.65,1.),vec3(1.,.82,.25),step(.85,hh))*st*1.6;
  col*=smoothstep(0.,.35,r);
  col+=vec3(1.,.88,.6)*pow(max(0.,1.-r*2.6),3.)*(.4+uSpeed*.12);
  col=mix(col,vec3(1.,.97,.9),uFlash);
  gl_FragColor=vec4(col,1.);
}`;

let gl, cv, U, raf = 0;
const st = { z: 0, speed: 0, flash: 0, op: 0 };

function setup() {
  cv = $('#warp');
  gl = cv.getContext('webgl', { alpha: false, antialias: false });
  if (!gl) return false;
  const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));
  gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(pr); gl.useProgram(pr);
  const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const l = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0);
  U = ['uRes', 'uZ', 'uSpeed', 'uFlash', 'uTime'].reduce((o, k) => (o[k] = gl.getUniformLocation(pr, k), o), {});
  return true;
}

function draw(dt) {
  const dpr = Math.min(devicePixelRatio, 1.5);
  const w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; gl.viewport(0, 0, w, h); }
  st.z += st.speed * dt;
  gl.uniform2f(U.uRes, w, h); gl.uniform1f(U.uZ, st.z); gl.uniform1f(U.uSpeed, st.speed);
  gl.uniform1f(U.uFlash, st.flash); gl.uniform1f(U.uTime, performance.now() / 1000);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  cv.style.opacity = st.op;
}

function animate(dur, fn) {
  return new Promise(res => {
    let t0 = performance.now(), last = t0;
    cancelAnimationFrame(raf);
    const f = now => {
      const k = Math.min(1, (now - t0) / dur), dt = (now - last) / 1000; last = now;
      fn(k); draw(dt);
      if (k < 1) raf = requestAnimationFrame(f); else res();
    };
    raf = requestAnimationFrame(f);
  });
}

// Accelerate into the tunnel; resolves when the screen is fully white.
export async function warpIn() {
  if (!gl && !setup()) return;
  if (reduced) { st.op = 1; st.flash = 1; draw(0); return; }
  st.z = 0; st.flash = 0;
  await animate(1500, k => {
    st.op = Math.min(1, k * 4);
    st.speed = 0.6 + Math.pow(k, 2.2) * 9;
    st.flash = Math.max(0, (k - 0.78) / 0.22) ** 2;
  });
}

// Drop out of warp to reveal what's behind.
export async function warpOut() {
  if (!gl) return;
  if (reduced) { st.op = 0; draw(0); return; }
  await animate(650, k => {
    st.flash = 1 - Math.min(1, k * 2.2);
    st.speed = 9 * (1 - k);
    st.op = 1 - Math.max(0, (k - 0.3) / 0.7);
  });
  st.op = 0; cv.style.opacity = 0;
}

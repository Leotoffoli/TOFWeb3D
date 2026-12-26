// Minimal WebGL2 viewer for a triangle mesh: Blinn-Phong, two lights, orbit with the mouse.
// The camera frames the bounding box of the design domain, so two designs of the same part
// shown with the same `caixa` and angles are directly comparable.

const VS = `#version 300 es
in vec3 aPos; in vec3 aNrm;
uniform mat4 uMVP; uniform mat4 uM;
out vec3 vN; out vec3 vP; out vec3 vO; out vec3 vK;
void main() { vO = aPos; vK = aNrm; vN = mat3(uM) * aNrm; vP = (uM * vec4(aPos, 1.0)).xyz; gl_Position = uMVP * vec4(aPos, 1.0); }`;
const FS = `#version 300 es
precision highp float; precision highp usampler3D;
in vec3 vN; in vec3 vP; in vec3 vO; in vec3 vK;
uniform usampler3D uRot; uniform int uTem; uniform vec3 uTintas[5];
// label of the solid voxel just below the surface point (0 = none)
uint rotulo(vec3 n) {
  ivec3 d = textureSize(uRot, 0).zyx;
  for (int i = 0; i < 4; i++) {
    ivec3 v = ivec3(floor(vO - (0.25 + 0.4 * float(i)) * n));
    if (any(lessThan(v, ivec3(0))) || any(greaterThanEqual(v, d))) continue;
    uint r = texelFetch(uRot, v.zyx, 0).r;
    if (r > 0u) return r - 1u;                       // 1 = solid without a mark
  }
  return 0u;
}
uniform vec3 uCor; uniform vec3 uOlho;
out vec4 o;
void main() {
  vec3 n = normalize(vN);
  vec3 vv = normalize(uOlho - vP);
  if (dot(n, vv) < 0.0) n = -n;                       // two-sided
  vec3 L1 = normalize(vec3(0.45, 0.85, 0.35)), L2 = normalize(vec3(-0.6, 0.2, -0.5));
  float d = 0.70 * max(dot(n, L1), 0.0) + 0.28 * max(dot(n, L2), 0.0);
  float amb = 0.40 + 0.10 * n.y;
  float s = pow(max(dot(n, normalize(L1 + vv)), 0.0), 40.0);
  float rim = pow(1.0 - max(dot(n, vv), 0.0), 3.0);
  vec3 cor = uCor;
  if (uTem == 1) { uint r = rotulo(normalize(vK)); if (r > 0u) cor = uTintas[r]; }
  o = vec4(cor * (amb + d) + vec3(0.30) * s + vec3(0.10) * rim, 1.0);
}`;

function mat4mul(a, b) { const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; }
function perspective(fovy, asp, n, f) { const t = 1 / Math.tan(fovy / 2); return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]); }
function lookAt(e, c, u) {
  const z = norm(sub(e, c)), x = norm(cross(u, z)), y = cross(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, e), -dot(y, e), -dot(z, e), 1]);
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export class Vista3D {
  constructor(canvas) {
    this.cv = canvas;
    const gl = canvas.getContext('webgl2', { antialias: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error('WebGL2 not available');
    this.gl = gl;
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
    const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p);
    this.p = p; this.u = Object.fromEntries(['uMVP', 'uM', 'uCor', 'uOlho', 'uRot', 'uTem', 'uTintas'].map((n) => [n, gl.getUniformLocation(p, n)]));
    this.az = -0.65; this.el = 0.42; this.dist = 2.9; this.shift = [0, 0]; this.n = 0; this.cor = [0.17, 0.42, 0.72];
    let last = null, start = null, held = false, pinch = 0; const fingers = new Map();
    const local = (e) => { const b = canvas.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    const spread = () => { const [p, q] = [...fingers.values()]; return Math.hypot(p[0] - q[0], p[1] - q[1]); };
    const zoom = (k) => { this.dist = Math.max(1.2, Math.min(8, this.dist * k)); this.desenha(); this.onOrbit?.(this.az, this.el, this.dist); };
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]);
      if (fingers.size === 2) { if (held) { held = false; this.onSolta?.(); } last = start = null; pinch = spread(); return; }
      if (fingers.size > 2) return;
      if (e.isPrimary && this.onPega?.(...local(e))) { held = true; return; }
      last = start = [e.clientX, e.clientY];
    });
    const up = (e, tap) => {
      fingers.delete(e.pointerId); pinch = 0;
      if (held) { held = false; this.onSolta?.(); return; }
      if (tap && start && this.onClique && Math.hypot(e.clientX - start[0], e.clientY - start[1]) < 6) this.onClique(...local(e));
      last = start = null;
    };
    canvas.addEventListener('pointerup', (e) => up(e, true)); canvas.addEventListener('pointercancel', (e) => up(e, false));
    canvas.addEventListener('pointermove', (e) => {
      if (fingers.has(e.pointerId)) fingers.set(e.pointerId, [e.clientX, e.clientY]);
      if (pinch) { if (fingers.size === 2) { const d = spread(); zoom(pinch / Math.max(d, 1)); pinch = d; } return; }
      if (held) { if (e.isPrimary) this.onArrasta?.(...local(e)); return; }
      if (!last) return;
      this.az -= (e.clientX - last[0]) * 0.008; this.el = Math.max(-1.4, Math.min(1.4, this.el + (e.clientY - last[1]) * 0.008));
      last = [e.clientX, e.clientY]; this.desenha(); this.onOrbit?.(this.az, this.el, this.dist);
    });
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoom(Math.exp(e.deltaY * 0.001)); }, { passive: false });
  }

  // quadro = [[xmin, ymin, zmin], [xmax, ymax, zmax]] framed by the camera (voxel units);
  // pass the same quadro to two viewers to make them directly comparable
  malha(m, quadro, cor) {
    const gl = this.gl;
    if (cor) this.cor = cor;
    this.quadro = quadro;
    if(this.vao) gl.deleteVertexArray(this.vao);
    for(const b of this.buffers||[]) gl.deleteBuffer(b);
    this.buffers=[];
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao);
    const buf = (dados, loc) => { const b = gl.createBuffer(); this.buffers.push(b); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, dados, gl.STATIC_DRAW); const l = gl.getAttribLocation(this.p, loc); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 0, 0); };
    buf(m.pos, 'aPos'); buf(m.nrm, 'aNrm');
    const ib = gl.createBuffer(); this.buffers.push(ib); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.idx, gl.STATIC_DRAW);
    this.n = m.idx.length;
    this.desenha();
  }

  // Voxel labels, element order (x*ny + y)*nz + z: 0 empty, 1 solid, 2.. marked with tintas[label - 1].
  rotulos(dims, dados, tintas) {
    const gl = this.gl;
    this.tex ??= gl.createTexture(); this.tintas = new Float32Array([0, 0, 0, ...tintas.flat()]);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_3D, this.tex); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8UI, dims[2], dims[1], dims[0], 0, gl.RED_INTEGER, gl.UNSIGNED_BYTE, dados);
    for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, k, gl.NEAREST);
    this.desenha();
  }

  // Ray through a point of the canvas (CSS pixels), in mesh coordinates.
  raio(px, py) {
    const e = [this.dist * Math.cos(this.el) * Math.sin(this.az), this.dist * Math.sin(this.el), this.dist * Math.cos(this.el) * Math.cos(this.az)];
    const z = norm(e), x = norm(cross([0, 1, 0], z)), y = cross(z, x), w = this.cv.clientWidth, h = this.cv.clientHeight, t = Math.tan(0.31);
    const a = (2 * px / w - 1 - this.shift[0]) * t * w / h, b = (1 - 2 * py / h - this.shift[1]) * t, [lo, hi] = this.quadro;
    const R = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2;
    return { o: e.map((q, i) => (lo[i] + hi[i]) / 2 + R * q), d: norm([0, 1, 2].map((i) => a * x[i] + b * y[i] - z[i])) };
  }

  // Distance and image shift that make the frame fill the canvas inside [left, top, right, bottom] CSS pixels.
  cabe(az, el, [l, t, r, b]) {
    const z = [Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)], x = norm(cross([0, 1, 0], z)), y = cross(z, x), [lo, hi] = this.quadro;
    const w = this.cv.clientWidth, h = this.cv.clientHeight, tg = Math.tan(0.31), R = Math.hypot(...hi.map((q, i) => q - lo[i])) / 2, dot = (a, p) => a[0] * p[0] + a[1] * p[1] + a[2] * p[2];
    const P = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [0, 1, 2].map((i) => (k >> i & 1 ? 1 : -1) * (hi[i] - lo[i]) / 2 / R));
    const span = (d) => [x, y].map((a, i) => { const q = P.map((p) => dot(a, p) / (d - dot(z, p)) / (i ? tg : tg * w / h)); return [Math.min(...q), Math.max(...q)]; });
    const W = 2 * Math.max(40, w - l - r) / w, H = 2 * Math.max(40, h - t - b) / h;
    let near = 1.2, far = 8;
    for (let k = 0; k < 30; k++) { const d = (near + far) / 2, [u, v] = span(d); if (u[1] - u[0] > W || v[1] - v[0] > H) near = d; else far = d; }
    const [u, v] = span(far);
    return { dist: far, shift: [(l - r) / w - (u[0] + u[1]) / 2, (b - t) / h - (v[0] + v[1]) / 2] };
  }

  angulos(az, el, dist, shift) { this.az = az; this.el = el; if (dist) this.dist = dist; if (shift) this.shift = shift; this.desenha(); }

  desenha() {
    const gl = this.gl, cv = this.cv;
    const w = cv.width, h = cv.height;
    gl.viewport(0, 0, w, h);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!this.n) return;
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.disable(gl.CULL_FACE);
    const [lo, hi] = this.quadro;
    const c = [0, 1, 2].map((i) => (lo[i] + hi[i]) / 2);
    const R = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2;
    // model: centre the frame and scale it to unit radius
    const s = 1 / R;
    const M = new Float32Array([s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, -c[0] * s, -c[1] * s, -c[2] * s, 1]);
    const e = [this.dist * Math.cos(this.el) * Math.sin(this.az), this.dist * Math.sin(this.el), this.dist * Math.cos(this.el) * Math.cos(this.az)];
    const V = lookAt(e, [0, 0, 0], [0, 1, 0]);
    const P = perspective(0.62, w / h, 0.05, 20); P[8] = -this.shift[0]; P[9] = -this.shift[1];
    const mvp=mat4mul(P,mat4mul(V,M));
    this.project=(x,y,z)=>{
      const q=i=>x*mvp[i]+y*mvp[4+i]+z*mvp[8+i]+mvp[12+i];
      return [(1+q(0)/q(3))*cv.clientWidth/2,(1-q(1)/q(3))*cv.clientHeight/2];
    };
    gl.useProgram(this.p);
    gl.uniformMatrix4fv(this.u.uMVP, false, mat4mul(P, mat4mul(V, M)));
    gl.uniformMatrix4fv(this.u.uM, false, M);
    gl.uniform3fv(this.u.uCor, this.cor); gl.uniform3fv(this.u.uOlho, e);
    gl.uniform1i(this.u.uTem, this.tex ? 1 : 0); gl.uniform1i(this.u.uRot, 0);
    if (this.tex) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_3D, this.tex); gl.uniform3fv(this.u.uTintas, this.tintas); }
    gl.bindVertexArray(this.vao);
    gl.drawElements(gl.TRIANGLES, this.n, gl.UNSIGNED_INT, 0);
  }
}

// bounding box of the vertices of one or more meshes
export function quadroDe(...malhas) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const m of malhas) for (let q = 0; q < m.pos.length; q += 3) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], m.pos[q + i]); hi[i] = Math.max(hi[i], m.pos[q + i]); }
  return [lo, hi];
}

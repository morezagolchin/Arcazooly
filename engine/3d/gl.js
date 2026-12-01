// arcazooly engine, 3D: plain WebGL with one flat-shading, fogged shader. Needs math.js.
// A sky is { sky: colour, sun, ambient, fog: [near, far] }.

const SUN_DIR = normalize([-0.45, 0.8, 0.4]);

const VERTEX_SHADER = `
  attribute vec3 aPos;
  attribute vec3 aNormal;
  attribute vec3 aColor;
  uniform mat4 uViewProj;
  uniform mat4 uModel;
  uniform vec3 uEye;
  uniform vec3 uSunDir;
  uniform vec3 uSun;
  uniform vec3 uAmbient;
  uniform vec2 uFog;
  uniform float uGlow;
  varying vec3 vColor;
  varying float vFog;
  void main() {
    vec4 world = uModel * vec4(aPos, 1.0);
    vec3 n = normalize((uModel * vec4(aNormal, 0.0)).xyz);
    vec3 light = uAmbient * (0.8 + 0.2 * n.y) + uSun * max(dot(n, uSunDir), 0.0);
    vColor = mix(aColor * light, aColor, uGlow);
    vFog = smoothstep(uFog.x, uFog.y, distance(world.xyz, uEye));
    gl_Position = uViewProj * world;
  }
`;

const FRAGMENT_SHADER = `
  precision mediump float;
  uniform vec3 uSky;
  uniform float uAlpha;
  varying vec3 vColor;
  varying float vFog;
  void main() {
    gl_FragColor = vec4(mix(vColor, uSky, vFog), uAlpha);
  }
`;

let gl = null;
let program = null;
let attribs = {};
let uniforms = {};

// Sets up WebGL on a canvas. Returns false when the browser has no WebGL.
function initGL(canvas) {
  gl = canvas.getContext('webgl', { antialias: true });
  if (!gl) return false;
  try {
    setupGL();
  } catch (error) {
    console.error(error);
    gl = null;
    return false;
  }
  return true;
}

function setupGL() {
  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  };
  program = gl.createProgram();
  gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX_SHADER));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  for (const name of ['aPos', 'aNormal', 'aColor']) {
    attribs[name] = gl.getAttribLocation(program, name);
    gl.enableVertexAttribArray(attribs[name]);
  }
  for (const name of ['uViewProj', 'uModel', 'uEye', 'uSunDir', 'uSun', 'uAmbient', 'uFog', 'uGlow', 'uSky', 'uAlpha']) {
    uniforms[name] = gl.getUniformLocation(program, name);
  }
  gl.enable(gl.DEPTH_TEST);
  // See-through meshes darken the colour but leave the canvas opaque: a see-through canvas would
  // let the page show through, making shadows lighter than the ground on a light page.
  gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
  gl.uniform3fv(uniforms.uSunDir, SUN_DIR);
}

function upload(data) {
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
  return { buffer, count: data.length / 9 };
}

// A mesh whose triangles are rewritten as the game runs: `count` corners, all empty at first.
function createStream(count) {
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, count * 36, gl.DYNAMIC_DRAW);
  return { buffer, count };
}

// Overwrites a stream's corners from corner `first` on, with a Float32Array like upload() takes.
function writeStream(mesh, first, data) {
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer);
  gl.bufferSubData(gl.ARRAY_BUFFER, first * 36, data);
}

function drawMesh(mesh, model, { glow = 0, alpha = 1 } = {}) {
  gl.bindBuffer(gl.ARRAY_BUFFER, mesh.buffer);
  gl.vertexAttribPointer(attribs.aPos, 3, gl.FLOAT, false, 36, 0);
  gl.vertexAttribPointer(attribs.aNormal, 3, gl.FLOAT, false, 36, 12);
  gl.vertexAttribPointer(attribs.aColor, 3, gl.FLOAT, false, 36, 24);
  gl.uniformMatrix4fv(uniforms.uModel, false, model);
  gl.uniform1f(uniforms.uGlow, glow);
  gl.uniform1f(uniforms.uAlpha, alpha);
  gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
}

// Clears the canvas to the sky and sets the camera and light for one frame.
function beginFrame(sky, eye, viewProj) {
  gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
  gl.clearColor(sky.sky[0], sky.sky[1], sky.sky[2], 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.uniformMatrix4fv(uniforms.uViewProj, false, viewProj);
  gl.uniform3fv(uniforms.uEye, eye);
  gl.uniform3fv(uniforms.uSun, sky.sun);
  gl.uniform3fv(uniforms.uAmbient, sky.ambient);
  gl.uniform2fv(uniforms.uFog, sky.fog);
  gl.uniform3fv(uniforms.uSky, sky.sky);
}

// A see-through mesh, such as a shadow. Draw these after the solid ones.
function drawSeeThrough(mesh, model, alpha) {
  gl.enable(gl.BLEND);
  gl.depthMask(false);
  drawMesh(mesh, model, { alpha });
  gl.depthMask(true);
  gl.disable(gl.BLEND);
}

// Sizes a canvas to the screen's pixels (up to 2 per CSS pixel, to spare phones).
function fitCanvas(canvas) {
  const ratio = Math.min(devicePixelRatio || 1, 2);
  const box = canvas.getBoundingClientRect();
  canvas.width = Math.round(box.width * ratio);
  canvas.height = Math.round(box.height * ratio);
}

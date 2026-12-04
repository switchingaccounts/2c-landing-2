// The logo in the hero as a small circuit board with some thickness, lit by a lamp.
// Same shapes as assets/img/tile.svg. motion.js calls TileBoard.create() and moves the lamp
// and the board, this file only draws (WebGL 1).
(() => {
  const SIZE = 1024; // texture size
  const DEPTH = 0.09; // thickness, the tile is 2 units wide
  const RADIUS = 19 / 63; // corner radius in the same units
  const FOV = 28 * Math.PI / 180;
  const OVERSCAN = 1.32; // the canvas is 32% bigger than the tile so the board can turn

  // parts of tile.svg
  const FRAME = '<rect width="126" height="126" rx="19"/>';
  const HAIR = '<rect x="5.6" y="5.6" width="114.8" height="114.8" rx="12.8"/>';
  const FIELD = '<rect x="7" y="7" width="112" height="112" rx="11.4"/>';
  const GHOST = '<path d="M7 62H30.5L37.5 55M7 74.4H25M7 86H22L27 91V104.5M95 57.8H119M99 46.8H119M91 70.9H119M86.7 88V119"/>' +
    '<circle cx="27" cy="110" r="5.5"/><circle cx="95.7" cy="21.3" r="5.2"/><circle cx="37.2" cy="28.9" r="6.8"/>';
  const TRACES = '<path d="M37 19H49.5Q52 19 52 16.5V7M60 7V26.6M69 7V22.5Q69 25.5 72 25.5H86.2M29.5 98H42.5Q45.5 98 45.5 101V119M88.5 100.5H82.5Q79.8 100.5 79.8 103.2V119"/>';
  const PADS = '<circle cx="33" cy="19" r="3.9"/><circle cx="60" cy="29" r="2.4"/><circle cx="91.5" cy="25.5" r="5.3"/><circle cx="25.5" cy="98" r="4"/><circle cx="92.5" cy="100.5" r="4"/>';
  const LETTERS = '<path d="M30 43H54A6 6 0 0 1 60 49V59.4L39.9 75.5H60V83.5H29V73L50 56.2V51H30Z"/>' +
    '<path d="M72 43H98V51H77.5Q75.5 51 75.5 53V73.5Q75.5 75.5 77.5 75.5H98V83.5H72A7 7 0 0 1 65 76.5V50A7 7 0 0 1 72 43Z"/>';
  const RING = '<circle cx="88" cy="62.5" r="3.8" stroke-width="2.4"/>';
  const EXIT = '<path d="M91.9 62.5H126" stroke-width="2"/>';

  function lines(color, width, shapes) {
    return `<g fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round">${shapes}</g>`;
  }

  function svg(body, defs) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" viewBox="0 0 126 126">` +
      (defs ? `<defs>${defs}</defs>` : '') + body + '</svg>';
  }

  // three textures: colour, height and material

  const colorMap = svg(
    `<g fill="#D28042">${FRAME}</g><g fill="#E3ECF1">${HAIR}</g><g fill="#10729F">${FIELD}</g>` +
    lines('#0F6D99', 1.2, GHOST) + lines('#BDD7E3', 1.25, TRACES + PADS) +
    `<g fill="#FFFFFF">${LETTERS}</g>` + lines('#FFFFFF', 2, RING + EXIT)
  );

  // the board is flat, copper under the mask is a bit higher, pads a bit more
  const heightMap = svg(
    '<rect width="126" height="126" fill="#646464"/>' +
    '<g filter="url(#soft)">' + lines('#6e6e6e', 1.5, GHOST) + lines('#787878', 1.45, TRACES) +
    lines('#8c8c8c', 1.6, PADS) + `<g fill="#686868">${LETTERS}</g>` + lines('#909090', 2.2, RING + EXIT) + '</g>',
    '<filter id="soft" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="0.32"/></filter>'
  );

  // R = metal shine, G = gloss, B = surface (0 print, 128 solder mask, 255 bare metal)
  const materialMap = svg(
    '<rect width="126" height="126" fill="#000"/>' +
    `<g fill="#a08cff">${FRAME}</g><g fill="#000000">${HAIR}</g><g fill="#00a080">${FIELD}</g>` +
    lines('#00a080', 1.2, GHOST) + lines('#00a080', 1.25, TRACES) + lines('#e6e6ff', 1.25, PADS) +
    `<g fill="#000000">${LETTERS}</g>` + lines('#e6e6ff', 2, RING + EXIT)
  );

  const vertexShader = `
    attribute vec3 aPos;
    attribute vec3 aNormal;
    attribute vec2 aUv;
    uniform mat4 uModel;
    uniform mat3 uNormalMat;
    uniform mat4 uViewProj;
    varying vec2 vUv;
    varying vec3 vP;
    varying vec3 vN;

    void main() {
      vec4 w = uModel * vec4(aPos, 1.0);
      vP = w.xyz;
      vN = uNormalMat * aNormal;
      vUv = aUv;
      gl_Position = uViewProj * w;
    }
  `;

  const fragmentShader = `
    precision mediump float;
    varying vec2 vUv;
    varying vec3 vP;
    varying vec3 vN;
    uniform sampler2D uAlbedo;
    uniform sampler2D uHeight;
    uniform sampler2D uMat;
    // same matrix as uNormalMat, but a uniform used in both shaders must have the same precision
    uniform mat3 uFaceMat;
    uniform vec3 uLight;
    uniform vec3 uCam;
    uniform vec2 uTexel;
    uniform float uSide;

    void main() {
      vec3 l = normalize(uLight - vP);
      vec3 v = normalize(uCam - vP);
      vec3 h = normalize(l + v);
      // a bit brighter right under the lamp
      float dist = length(uLight.xy - vP.xy);
      float pool = mix(0.93, 1.05, clamp(1.4 / (1.0 + 0.35 * dist * dist), 0.0, 1.0));

      if (uSide > 0.5) {
        // copper edge
        vec3 n = normalize(vN);
        vec3 base = vec3(0.541, 0.306, 0.133);
        float diff = 0.45 + 0.55 * max(dot(n, l), 0.0);
        float spec = pow(max(dot(n, h), 0.0), 36.0);
        gl_FragColor = vec4(base * diff * pool + vec3(1.0, 0.78, 0.55) * spec * 0.55, 1.0);
        return;
      }

      vec4 a = texture2D(uAlbedo, vUv);
      if (a.a < 0.004) discard;

      // normal from the height map
      float hl = texture2D(uHeight, vUv - vec2(uTexel.x, 0.0)).r;
      float hr = texture2D(uHeight, vUv + vec2(uTexel.x, 0.0)).r;
      float hu = texture2D(uHeight, vUv - vec2(0.0, uTexel.y)).r;
      float hd = texture2D(uHeight, vUv + vec2(0.0, uTexel.y)).r;
      vec3 face = normalize(uFaceMat * vec3(0.0, 0.0, 1.0));
      vec3 n = normalize(uFaceMat * vec3((hl - hr) * 5.5, (hd - hu) * 5.5, 1.0));

      vec4 m = texture2D(uMat, vUv);
      float metal = smoothstep(0.7, 0.95, m.b);
      float coat = 1.0 - smoothstep(0.0, 0.45, abs(m.b - 0.5));

      // flat parts keep the logo colour, slopes get lighter toward the lamp and darker away from it
      float shade = 0.94 + 0.08 * max(dot(face, l), 0.0) + 0.9 * (max(dot(n, l), 0.0) - max(dot(face, l), 0.0));
      vec3 col = a.rgb * shade * pool;
      // gloss on the solder mask
      col += vec3(1.0) * coat * 0.16 * pow(max(dot(n, h), 0.0), 60.0);
      // shine on bare metal (pads and the copper frame)
      float shin = mix(24.0, 150.0, m.g);
      float ms = m.r * pow(max(dot(n, h), 0.0), shin) * (shin + 8.0) / 70.0;
      col += mix(vec3(1.0), min(a.rgb * 1.4 + 0.08, vec3(1.0)), 0.6) * metal * ms;
      gl_FragColor = vec4(min(col, vec3(1.0)) * a.a, a.a);
    }
  `;

  function loadSvg(text) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text);
    });
  }

  function toCanvas(img) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    // keeps the canvas on the CPU, so uploading it to WebGL doesn't wait for the GPU
    canvas.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0, SIZE, SIZE);
    return canvas;
  }

  function compile(gl, type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  }

  function addTexture(gl, unit, canvas) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, canvas);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  // points around the rounded square (counter-clockwise) with normals pointing out
  function outline(segments) {
    const points = [];
    const c = 1 - RADIUS;
    const corners = [[c, c, 0], [-c, c, 0.5], [-c, -c, 1], [c, -c, 1.5]];
    for (const [cx, cy, start] of corners) {
      for (let i = 0; i <= segments; i++) {
        const a = (start + 0.5 * i / segments) * Math.PI;
        const nx = Math.cos(a), ny = Math.sin(a);
        points.push([cx + RADIUS * nx, cy + RADIUS * ny, nx, ny]);
      }
    }
    points.push(points[0]);
    return points;
  }

  // vertex layout: x, y, z, nx, ny, nz, u, v
  function buildGeometry() {
    const z = DEPTH / 2;
    const top = new Float32Array([
      -1, -1, z, 0, 0, 1, 0, 1,
      1, -1, z, 0, 0, 1, 1, 1,
      -1, 1, z, 0, 0, 1, 0, 0,
      1, 1, z, 0, 0, 1, 1, 0,
    ]);
    // the edge is a triangle strip going around the outline
    const points = outline(16);
    const side = new Float32Array(points.length * 16);
    points.forEach((p, i) => {
      side.set([p[0], p[1], z, p[2], p[3], 0, 0, 0], i * 16);
      side.set([p[0], p[1], -z, p[2], p[3], 0, 0, 0], i * 16 + 8);
    });
    return { top, side, sideCount: points.length * 2 };
  }

  // 4x4 matrices, column-major like WebGL wants them
  function perspective(fov, aspect, near, far) {
    const f = 1 / Math.tan(fov / 2);
    const nf = 1 / (near - far);
    return [f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0];
  }

  function multiply(a, b) {
    const out = new Array(16);
    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
      }
    }
    return out;
  }

  // rotate by pitch around X, then by yaw around Y
  // (yaw > 0 turns the face to the right, pitch < 0 turns it up)
  function rotation(yaw, pitch) {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cx = Math.cos(pitch), sx = Math.sin(pitch);
    return [
      cy, 0, -sy, 0,
      sy * sx, cx, cy * sx, 0,
      sy * cx, -sx, cy * cx, 0,
      0, 0, 0, 1,
    ];
  }

  // Resolves to { draw, resize }, or to null when there is no WebGL and the svg logo should stay.
  // draw() takes { light: [x, y, z], yaw, pitch }; the tile goes from -1 to 1, y is up, angles in radians.
  function create(host) {
    const canvas = document.createElement('canvas');
    canvas.className = 'tile__canvas';
    const gl = canvas.getContext('webgl', { failIfMajorPerformanceCaveat: true });
    if (!gl) return Promise.resolve(null);
    // with software rendering scrolling gets slow, better to keep the picture
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    if (/swiftshader|llvmpipe|softpipe|software|basic render driver/i.test(renderer)) return Promise.resolve(null);

    return Promise.all([loadSvg(colorMap), loadSvg(heightMap), loadSvg(materialMap)]).then(images => {
      const program = gl.createProgram();
      gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, vertexShader));
      gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, fragmentShader));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
      gl.useProgram(program);

      const geo = buildGeometry();
      const topBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, topBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, geo.top, gl.STATIC_DRAW);
      const sideBuffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, sideBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, geo.side, gl.STATIC_DRAW);

      const aPos = gl.getAttribLocation(program, 'aPos');
      const aNormal = gl.getAttribLocation(program, 'aNormal');
      const aUv = gl.getAttribLocation(program, 'aUv');
      gl.enableVertexAttribArray(aPos);
      gl.enableVertexAttribArray(aNormal);
      gl.enableVertexAttribArray(aUv);
      function useBuffer(buffer) {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.vertexAttribPointer(aPos, 3, gl.FLOAT, false, 32, 0);
        gl.vertexAttribPointer(aNormal, 3, gl.FLOAT, false, 32, 12);
        gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 32, 24);
      }

      images.forEach((img, i) => addTexture(gl, i, toCanvas(img)));

      const u = {};
      ['uAlbedo', 'uHeight', 'uMat', 'uModel', 'uNormalMat', 'uFaceMat', 'uViewProj', 'uLight', 'uCam', 'uTexel', 'uSide'].forEach(name => {
        u[name] = gl.getUniformLocation(program, name);
      });
      gl.uniform1i(u.uAlbedo, 0);
      gl.uniform1i(u.uHeight, 1);
      gl.uniform1i(u.uMat, 2);

      // camera distance at which the flat tile takes 1 / OVERSCAN of the canvas
      const camZ = OVERSCAN / Math.tan(FOV / 2);
      const view = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, -camZ, 1];
      gl.uniformMatrix4fv(u.uViewProj, false, new Float32Array(multiply(perspective(FOV, 1, camZ - 3, camZ + 3), view)));
      gl.uniform3f(u.uCam, 0, 0, camZ);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      let state = { light: [-1.1, 1.3, 1.9], yaw: 0, pitch: 0 };
      let lastKey = '';

      function draw() {
        // nothing changed since the last frame
        const key = state.light.map(v => v.toFixed(3)).join() + '|' + state.yaw.toFixed(4) + '|' + state.pitch.toFixed(4) + '|' + canvas.width;
        if (key === lastKey) return;
        lastKey = key;

        const r = rotation(state.yaw, state.pitch);
        const normalMat = new Float32Array([r[0], r[1], r[2], r[4], r[5], r[6], r[8], r[9], r[10]]);
        gl.uniformMatrix4fv(u.uModel, false, new Float32Array(r));
        gl.uniformMatrix3fv(u.uNormalMat, false, normalMat);
        gl.uniformMatrix3fv(u.uFaceMat, false, normalMat);
        gl.uniform3f(u.uLight, state.light[0], state.light[1], state.light[2]);
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

        // the edge can only be seen when the board is turned
        if (Math.abs(state.yaw) + Math.abs(state.pitch) > 0.002) {
          gl.disable(gl.BLEND);
          gl.uniform1f(u.uSide, 1);
          useBuffer(sideBuffer);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, geo.sideCount);
        }
        gl.enable(gl.BLEND);
        gl.uniform1f(u.uSide, 0);
        useBuffer(topBuffer);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }

      function resize() {
        const dpr = Math.min(devicePixelRatio, 2);
        const px = Math.max(64, Math.round(host.clientWidth * OVERSCAN * dpr));
        if (canvas.width !== px) {
          canvas.width = canvas.height = px;
          // read the height map about one screen pixel apart, but not finer than the texture
          const step = Math.max(1 / SIZE, OVERSCAN * 1.1 / px);
          gl.uniform2f(u.uTexel, step, step);
        }
        draw();
      }

      host.append(canvas);
      resize();

      // if the GPU drops the context, go back to the svg logo
      let lost = false;
      canvas.addEventListener('webglcontextlost', () => {
        lost = true;
        canvas.remove();
        host.closest('.tile').classList.remove('is-lit');
      });

      return {
        draw(newState) {
          if (lost) return;
          state = newState;
          draw();
        },
        resize() {
          if (!lost) resize();
        },
      };
    });
  }

  window.TileBoard = { create };
})();

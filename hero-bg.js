/**
 * Animated "liquid" background for the hero section.
 *
 * A full-screen WebGL quad runs a fragment shader that warps fractal noise with
 * itself (domain warping), which gives the slow, fluid folds. If WebGL is not
 * available the script exits and the static CSS glow on `.hero::before` stays.
 */
(() => {
  /** The image is soft, so half resolution upscales cleanly and costs 4x less. */
  const RENDER_SCALE = 0.5;
  const FRAME_INTERVAL_MS = 1000 / 30;
  const FALLBACK_BACKGROUND = '#18111d';

  /** Mid-tone and highlight per theme. The base color is the page background. */
  const PALETTES = {
    dark: { mid: '#3b2466', highlight: '#7a45b8' },
    light: { mid: '#d6c6f0', highlight: '#b9a0e6' },
  };

  const VERTEX_SHADER = /* glsl */ `
    attribute vec2 a_position;

    void main() {
      gl_Position = vec4(a_position, 0.0, 1.0);
    }
  `;

  const FRAGMENT_SHADER = /* glsl */ `
    precision mediump float;

    uniform vec2 u_resolution;
    uniform float u_time;
    uniform vec3 u_base;
    uniform vec3 u_mid;
    uniform vec3 u_highlight;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }

    // Value noise: random values on a grid, smoothly interpolated.
    float noise(vec2 p) {
      vec2 cell = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);

      float bottomLeft = hash(cell);
      float bottomRight = hash(cell + vec2(1.0, 0.0));
      float topLeft = hash(cell + vec2(0.0, 1.0));
      float topRight = hash(cell + vec2(1.0, 1.0));

      return mix(mix(bottomLeft, bottomRight, f.x), mix(topLeft, topRight, f.x), f.y);
    }

    // Fractal Brownian motion: five octaves of noise layered together.
    float fbm(vec2 p) {
      float value = 0.0;
      float amplitude = 0.5;

      for (int i = 0; i < 5; i++) {
        value += amplitude * noise(p);
        p = p * 2.02 + vec2(17.0, 9.0);
        amplitude *= 0.5;
      }

      return value;
    }

    void main() {
      // Divide by height only, so the pattern keeps its proportions on any aspect ratio.
      vec2 uv = gl_FragCoord.xy / u_resolution.y * 1.25;

      // Domain warping: each pass offsets the lookup of the next one.
      vec2 firstWarp = vec2(
        fbm(uv + u_time * 0.03),
        fbm(uv + vec2(5.2, 1.3) - u_time * 0.025)
      );
      vec2 secondWarp = vec2(
        fbm(uv + 3.0 * firstWarp + vec2(1.7, 9.2) + u_time * 0.02),
        fbm(uv + 3.0 * firstWarp + vec2(8.3, 2.8) - u_time * 0.02)
      );
      float density = fbm(uv + 3.5 * secondWarp);

      vec3 color = mix(u_base, u_mid, smoothstep(0.3, 0.8, density));
      color = mix(color, u_highlight, smoothstep(0.55, 1.05, length(secondWarp)) * 0.75);

      // Film grain hides color banding in the dark gradients.
      color += (hash(gl_FragCoord.xy + fract(u_time) * 91.7) - 0.5) * 0.03;

      gl_FragColor = vec4(color, 1.0);
    }
  `;

  /** '#rrggbb' -> [r, g, b] with each channel in 0..1. */
  const hexToRgb = (hex) =>
    [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16) / 255);

  const compileShader = (gl, type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);

    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.warn('hero-bg: shader failed to compile.', gl.getShaderInfoLog(shader));
      gl.deleteShader(shader);
      return null;
    }

    return shader;
  };

  const createProgram = (gl, vertexSource, fragmentSource) => {
    const vertexShader = compileShader(gl, gl.VERTEX_SHADER, vertexSource);
    const fragmentShader = compileShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
    if (!vertexShader || !fragmentShader) return null;

    const program = gl.createProgram();
    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.warn('hero-bg: program failed to link.', gl.getProgramInfoLog(program));
      return null;
    }

    return program;
  };

  const hero = document.querySelector('.hero');
  const canvas = hero?.querySelector('.hero__bg');
  const gl = canvas?.getContext('webgl', { antialias: false, alpha: false });
  if (!gl) return;

  const program = createProgram(gl, VERTEX_SHADER, FRAGMENT_SHADER);
  if (!program) return;
  gl.useProgram(program);

  // Two triangles (as a strip) covering the whole clip space.
  const quad = new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);

  const positionLocation = gl.getAttribLocation(program, 'a_position');
  gl.enableVertexAttribArray(positionLocation);
  gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0);

  const uniforms = {
    resolution: gl.getUniformLocation(program, 'u_resolution'),
    time: gl.getUniformLocation(program, 'u_time'),
    base: gl.getUniformLocation(program, 'u_base'),
    mid: gl.getUniformLocation(program, 'u_mid'),
    highlight: gl.getUniformLocation(program, 'u_highlight'),
  };

  const root = document.documentElement;
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** Random start, so the pattern differs on every page load. */
  const timeOffsetSeconds = 20 + Math.random() * 2000;

  let isHeroVisible = true;
  let frameId = null;
  let lastFrameTime = 0;

  const render = (timeMs) => {
    gl.uniform1f(uniforms.time, timeMs / 1000 + timeOffsetSeconds);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };

  const applyTheme = () => {
    const palette = root.dataset.theme === 'light' ? PALETTES.light : PALETTES.dark;
    const background = getComputedStyle(root).getPropertyValue('--bg').trim() || FALLBACK_BACKGROUND;

    gl.uniform3fv(uniforms.base, hexToRgb(background));
    gl.uniform3fv(uniforms.mid, hexToRgb(palette.mid));
    gl.uniform3fv(uniforms.highlight, hexToRgb(palette.highlight));
  };

  const resize = () => {
    const { width, height } = hero.getBoundingClientRect();
    canvas.width = Math.max(1, Math.round(width * RENDER_SCALE));
    canvas.height = Math.max(1, Math.round(height * RENDER_SCALE));

    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform2f(uniforms.resolution, canvas.width, canvas.height);

    // Resizing clears the canvas, so repaint right away instead of waiting for a frame.
    render(lastFrameTime);
  };

  const onFrame = (now) => {
    frameId = requestAnimationFrame(onFrame);
    if (now - lastFrameTime < FRAME_INTERVAL_MS) return;

    lastFrameTime = now;
    render(now);
  };

  /** Animate only while the hero is on screen, the tab is active and motion is allowed. */
  const updatePlayback = () => {
    const shouldAnimate = isHeroVisible && !document.hidden && !prefersReducedMotion;
    const isAnimating = frameId !== null;

    if (shouldAnimate && !isAnimating) {
      frameId = requestAnimationFrame(onFrame);
    } else if (!shouldAnimate && isAnimating) {
      cancelAnimationFrame(frameId);
      frameId = null;
    }
  };

  applyTheme();
  hero.classList.add('has-bg');

  // ResizeObserver also fires once on observe(), which does the initial sizing and paint.
  new ResizeObserver(resize).observe(hero);

  new IntersectionObserver(([entry]) => {
    isHeroVisible = entry.isIntersecting;
    updatePlayback();
  }).observe(hero);

  new MutationObserver(() => {
    applyTheme();
    render(lastFrameTime);
  }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });

  document.addEventListener('visibilitychange', updatePlayback);
})();

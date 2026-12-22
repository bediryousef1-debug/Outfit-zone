import React, { useEffect, useRef, useState } from 'react';

interface HeroWebGLCanvasProps {
  isDark: boolean;
  className?: string;
}

const VERTEX_SHADER = `
  attribute vec2 a_position;
  void main() {
    gl_Position = vec4(a_position, 0.0, 1.0);
  }
`;

/**
 * Sculpted 3D liquid-silk fabric field rendered with pure WebGL.
 * Analytical surface normals produce realistic directional studio lighting,
 * soft Fresnel rim sheen, and subtle champagne-gold highlights without any
 * external 3D library overhead.
 */
const FRAGMENT_SHADER = `
  precision mediump float;

  uniform vec2 u_resolution;
  uniform float u_time;
  uniform vec2 u_pointer;
  uniform float u_dark;

  float silkHeight(vec2 p, float t) {
    float h = 0.0;
    h += sin(p.x * 1.45 + p.y * 0.85 + t * 0.42) * 0.34;
    h += sin(p.x * 0.9 - p.y * 1.65 - t * 0.31) * 0.28;
    h += sin((p.x + p.y) * 2.1 + t * 0.55) * 0.14;
    h += cos(length(p - u_pointer * 1.35) * 2.4 - t * 0.6) * 0.16;
    return h;
  }

  // Cheap hash grain to prevent 8-bit gradient banding on dark OLED screens
  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  void main() {
    vec2 uv = gl_FragCoord.xy / max(u_resolution, vec2(1.0));
    float aspect = u_resolution.x / max(u_resolution.y, 1.0);
    vec2 p = (uv - 0.5) * vec2(aspect * 2.2, 2.2);

    // Subtle camera drift guided by pointer
    p += u_pointer * 0.22;

    float t = u_time;
    float eps = 0.035;
    float hC = silkHeight(p, t);
    float hX = silkHeight(p + vec2(eps, 0.0), t);
    float hY = silkHeight(p + vec2(0.0, eps), t);

    vec3 normal = normalize(vec3((hC - hX) / eps, (hC - hY) / eps, 1.75));
    vec3 viewDir = normalize(vec3(-p * 0.2, 1.0));

    // Studio key light + opposite cool rim light
    vec3 keyLight = normalize(vec3(0.55 + u_pointer.x * 0.45, 0.65 - u_pointer.y * 0.35, 0.95));
    vec3 rimLight = normalize(vec3(-0.75, -0.35, 0.55));

    float diff = max(dot(normal, keyLight), 0.0);
    vec3 halfVec = normalize(keyLight + viewDir);
    float spec = pow(max(dot(normal, halfVec), 0.0), 36.0);
    float rim = pow(1.0 - max(dot(normal, viewDir), 0.0), 3.0);
    float rimKey = max(dot(normal, rimLight), 0.0);

    // Dark theme: deep obsidian satin with brushed champagne-sand specular rim
    vec3 darkBase = vec3(0.035, 0.035, 0.043);
    vec3 darkFold = vec3(0.09, 0.088, 0.105);
    vec3 darkGold = vec3(0.847, 0.682, 0.451);
    vec3 darkCool = vec3(0.52, 0.56, 0.64);
    vec3 darkCol = mix(darkBase, darkFold, smoothstep(-0.45, 0.65, hC) * 0.85 + diff * 0.32);
    darkCol += darkGold * spec * 0.48;
    darkCol += darkGold * rim * 0.24;
    darkCol += darkCool * rimKey * rim * 0.16;

    // Light theme: sculpted alabaster silk with soft warm stone/bronze folds
    vec3 lightBase = vec3(0.968, 0.964, 0.949);
    vec3 lightFold = vec3(0.905, 0.892, 0.865);
    vec3 lightBronze = vec3(0.71, 0.54, 0.31);
    vec3 lightCol = mix(lightFold, lightBase, smoothstep(-0.55, 0.65, hC) * 0.72 + diff * 0.35);
    lightCol += lightBronze * spec * 0.16;
    lightCol += vec3(1.0, 0.99, 0.97) * rim * 0.22;

    vec3 col = mix(lightCol, darkCol, u_dark);

    // ---- Gold dust: two parallaxed layers of motes give the silk real depth ----
    float dust = 0.0;
    for (int layer = 0; layer < 2; layer++) {
      float fl = float(layer);
      vec2 grid = p * (13.0 + fl * 9.0) + vec2(t * (0.03 + fl * 0.02), -t * (0.014 + fl * 0.01));
      grid += u_pointer * (0.18 - fl * 0.07);
      vec2 cell = floor(grid);
      vec2 local = fract(grid) - 0.5;
      float rnd = hash(cell + fl * 51.0);
      // Only a minority of cells carry a mote, so the field reads as dust, not noise.
      float presence = step(0.62, hash(cell + fl * 13.7));
      float radius = mix(0.028, 0.075, rnd) * (1.0 - fl * 0.28);
      float mote = smoothstep(radius, radius * 0.25, length(local)) * presence;
      float twinkle = 0.45 + 0.55 * sin(t * (0.5 + rnd * 1.1) + rnd * 6.283);
      dust += mote * twinkle * (0.85 - fl * 0.4);
    }
    vec3 dustGold = mix(vec3(0.52, 0.36, 0.14), vec3(0.90, 0.75, 0.52), u_dark);
    col += dustGold * dust * 0.16;

    // Gentle vignette so headline and hero product card remain the unmistakable focal point
    float vig = smoothstep(1.38, 0.28, length((uv - 0.5) * vec2(1.08, 1.15)));
    vec3 vigEdgeDark = vec3(0.025, 0.025, 0.032);
    vec3 vigEdgeLight = vec3(0.955, 0.95, 0.935);
    col = mix(mix(vigEdgeLight, vigEdgeDark, u_dark), col, mix(0.55, 1.0, vig));

    // Anti-banding dither
    col += (hash(gl_FragCoord.xy + fract(t)) - 0.5) * 0.008;

    gl_FragColor = vec4(col, 1.0);
  }
`;

function compileShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

export const HeroWebGLCanvas: React.FC<HeroWebGLCanvasProps> = ({ isDark, className = '' }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const darkRef = useRef(isDark ? 1.0 : 0.0);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    darkRef.current = isDark ? 1.0 : 0.0;
  }, [isDark]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext('webgl', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'low-power',
      preserveDrawingBuffer: false,
    });

    if (!gl) {
      setFallback(true);
      return;
    }

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    if (!vs || !fs) {
      setFallback(true);
      return;
    }

    const program = gl.createProgram();
    if (!program) {
      setFallback(true);
      return;
    }

    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);

    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      setFallback(true);
      return;
    }

    gl.useProgram(program);

    const posBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const posLoc = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(posLoc);
    gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

    const uResolution = gl.getUniformLocation(program, 'u_resolution');
    const uTime = gl.getUniformLocation(program, 'u_time');
    const uPointer = gl.getUniformLocation(program, 'u_pointer');
    const uDark = gl.getUniformLocation(program, 'u_dark');

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let width = 0;
    let height = 0;
    let currentDark = darkRef.current;
    let targetX = 0;
    let targetY = 0;
    let pointerX = 0;
    let pointerY = 0;
    let rafId = 0;
    let inView = true;
    let tabVisible = !document.hidden;
    let disposed = false;
    const startTime = performance.now();

    const resize = () => {
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      // Cap pixel ratio at 1.5 to keep mobile GPUs cool and responsive
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const nextW = Math.max(1, Math.round(rect.width * dpr));
      const nextH = Math.max(1, Math.round(rect.height * dpr));
      if (nextW === width && nextH === height) return;
      width = nextW;
      height = nextH;
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
    };

    const drawFrame = (now: number) => {
      const elapsed = reduceMotion ? 1.8 : (now - startTime) * 0.001;
      pointerX += (targetX - pointerX) * 0.05;
      pointerY += (targetY - pointerY) * 0.05;
      currentDark += (darkRef.current - currentDark) * 0.09;

      gl.uniform2f(uResolution, width, height);
      gl.uniform1f(uTime, elapsed);
      gl.uniform2f(uPointer, pointerX, pointerY);
      gl.uniform1f(uDark, currentDark);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    };

    const loop = (now: number) => {
      if (disposed || !inView || !tabVisible) {
        rafId = 0;
        return;
      }
      drawFrame(now);
      if (!reduceMotion) {
        rafId = window.requestAnimationFrame(loop);
      } else {
        rafId = 0;
      }
    };

    const startLoop = () => {
      if (disposed || rafId || !inView || !tabVisible) return;
      rafId = window.requestAnimationFrame(loop);
    };

    const stopLoop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    resize();
    drawFrame(performance.now());
    if (!reduceMotion) startLoop();

    // Pointer interaction on fine pointers only
    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      targetX = ((e.clientX - rect.left) / rect.width - 0.5) * 2.0;
      targetY = (0.5 - (e.clientY - rect.top) / rect.height) * 2.0;
    };

    const handleVisibility = () => {
      tabVisible = !document.hidden;
      if (tabVisible && inView) {
        drawFrame(performance.now());
        if (!reduceMotion) startLoop();
      } else {
        stopLoop();
      }
    };

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      stopLoop();
      setFallback(true);
    };

    const resizeObserver = typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => {
          resize();
          drawFrame(performance.now());
        })
      : null;
    resizeObserver?.observe(canvas);

    // Pause WebGL immediately when hero scrolls out of viewport to save battery
    const intersectionObserver = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver(
          ([entry]) => {
            inView = entry.isIntersecting;
            if (inView && tabVisible) {
              drawFrame(performance.now());
              if (!reduceMotion) startLoop();
            } else {
              stopLoop();
            }
          },
          { threshold: 0.01 }
        )
      : null;
    intersectionObserver?.observe(canvas);

    // If reduced motion is on, still re-render cleanly when theme flips
    let themeCheckTimer = 0;
    if (reduceMotion) {
      themeCheckTimer = window.setInterval(() => {
        if (Math.abs(darkRef.current - currentDark) > 0.01) {
          currentDark = darkRef.current;
          drawFrame(performance.now());
        }
      }, 200);
    }

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('visibilitychange', handleVisibility);
    canvas.addEventListener('webglcontextlost', handleContextLost);

    return () => {
      disposed = true;
      stopLoop();
      if (themeCheckTimer) window.clearInterval(themeCheckTimer);
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('visibilitychange', handleVisibility);
      canvas.removeEventListener('webglcontextlost', handleContextLost);
      gl.deleteBuffer(posBuffer);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, []);

  if (fallback) {
    return (
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 ${className}`}
        style={{
          background: isDark
            ? 'radial-gradient(ellipse at 72% 38%, rgba(216,174,115,0.14), transparent 55%), radial-gradient(ellipse at 20% 72%, rgba(148,163,184,0.08), transparent 50%), #09090b'
            : 'radial-gradient(ellipse at 72% 38%, rgba(140,98,39,0.12), transparent 55%), radial-gradient(ellipse at 20% 72%, rgba(168,162,158,0.16), transparent 50%), #f7f6f2',
        }}
      />
    );
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 h-full w-full block ${className}`}
    />
  );
};

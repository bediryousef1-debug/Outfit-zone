import React, { useEffect, useRef, useState } from 'react';

interface SilkFieldProps {
  isDark: boolean;
  className?: string;
  /** `mesh` = flowing gold wire field, `dust` = slow drifting particle veil. */
  variant?: 'mesh' | 'dust';
  /** Overall intensity, 0..1. Keeps section backdrops quieter than the hero. */
  intensity?: number;
}

const VERTEX_SHADER = `
  attribute vec2 a_position;
  void main() {
    gl_Position = vec4(a_position, 0.0, 1.0);
  }
`;

const FRAGMENT_SHADER = `
  precision mediump float;

  uniform vec2 u_resolution;
  uniform float u_time;
  uniform vec2 u_pointer;
  uniform float u_dark;
  uniform float u_intensity;
  uniform float u_mode;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
  }

  // Thin flowing ribbons: distance to a warped sine family, lit like metal.
  float ribbon(vec2 p, float t, float scale, float phase) {
    float y = sin(p.x * scale + t * 0.35 + phase) * 0.16;
    y += sin(p.x * scale * 0.53 - t * 0.22 + phase * 1.7) * 0.09;
    return abs(p.y - y);
  }

  void main() {
    vec2 uv = gl_FragCoord.xy / max(u_resolution, vec2(1.0));
    float aspect = u_resolution.x / max(u_resolution.y, 1.0);
    vec2 p = (uv - 0.5) * vec2(aspect * 2.0, 2.0);
    p += u_pointer * 0.06;

    float t = u_time;

    vec3 goldDark = vec3(0.847, 0.682, 0.451);
    vec3 goldLight = vec3(0.56, 0.40, 0.16);
    vec3 gold = mix(goldLight, goldDark, u_dark);

    vec3 col = mix(vec3(0.965, 0.960, 0.945), vec3(0.035, 0.035, 0.043), u_dark);

    float energy = 0.0;
    if (u_mode < 0.5) {
      // Mesh of silk ribbons with depth falloff.
      for (int i = 0; i < 5; i++) {
        float fi = float(i);
        float scale = 1.6 + fi * 0.55;
        float d = ribbon(p, t * (1.0 - fi * 0.12), scale, fi * 1.3);
        float line = smoothstep(0.020, 0.0, d);
        float fade = smoothstep(1.35, 0.15, length(p));
        energy += line * (0.55 - fi * 0.08) * fade;
      }
      // Soft caustic wash so the band never looks like flat stripes.
      float wash = 0.5 + 0.5 * sin(p.x * 2.3 + t * 0.28 + p.y * 1.1);
      col = mix(col, col * 1.04, wash * 0.25);
      col += gold * energy * 0.55 * u_intensity;
    } else {
      // Two parallaxed layers of dust motes with soft bokeh.
      for (int layer = 0; layer < 2; layer++) {
        float fl = float(layer);
        vec2 grid = p * (7.0 + fl * 5.0) + vec2(t * (0.06 + fl * 0.05), t * 0.02 * (1.0 + fl));
        vec2 cell = floor(grid);
        vec2 local = fract(grid) - 0.5;
        float rnd = hash(cell + fl * 37.0);
        float radius = mix(0.10, 0.26, rnd) * (1.0 - fl * 0.25);
        float mote = smoothstep(radius, radius * 0.35, length(local));
        float twinkle = 0.55 + 0.45 * sin(t * (0.5 + rnd) + rnd * 6.283);
        energy += mote * twinkle * (0.85 - fl * 0.3);
      }
      col += gold * energy * 0.42 * u_intensity;
    }

    // Vignette keeps the middle of the band readable for overlaid copy.
    float vig = smoothstep(1.25, 0.25, length((uv - 0.5) * vec2(1.05, 1.1)));
    col = mix(col, col * mix(1.0, 0.9, u_dark), 1.0 - vig);

    gl_FragColor = vec4(col, 1.0);
  }
`;

function compile(gl: WebGLRenderingContext, type: number, source: string) {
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

/**
 * Lightweight WebGL backdrop for full-bleed sections.
 *
 * Costs nothing until the band approaches the viewport, caps pixel ratio at
 * 1.25, renders a single frame when `prefers-reduced-motion` is set, pauses
 * whenever it scrolls away or the tab is hidden, and falls back to a gradient
 * when WebGL is unavailable.
 */
export const SilkField: React.FC<SilkFieldProps> = ({
  isDark,
  className = '',
  variant = 'mesh',
  intensity = 1,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [armed, setArmed] = useState(false);
  const [fallback, setFallback] = useState(false);
  const darkRef = useRef(isDark ? 1 : 0);
  const modeRef = useRef(variant === 'dust' ? 1 : 0);

  useEffect(() => {
    darkRef.current = isDark ? 1 : 0;
  }, [isDark]);

  useEffect(() => {
    modeRef.current = variant === 'dust' ? 1 : 0;
  }, [variant]);

  // Arm the GL context only when the band is close to the viewport.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    if (typeof IntersectionObserver === 'undefined') {
      setArmed(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setArmed(true);
          observer.disconnect();
        }
      },
      { rootMargin: '320px 0px' }
    );
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!armed) return;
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

    const vs = compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
    const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
    const program = gl.createProgram();
    if (!vs || !fs || !program) {
      setFallback(true);
      return;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      setFallback(true);
      return;
    }
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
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
    const uIntensity = gl.getUniformLocation(program, 'u_intensity');
    const uMode = gl.getUniformLocation(program, 'u_mode');

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let width = 0;
    let height = 0;
    let currentDark = darkRef.current;
    let pointerX = 0;
    let pointerY = 0;
    let targetX = 0;
    let targetY = 0;
    let raf = 0;
    let inView = false;
    let visible = !document.hidden;
    let disposed = false;
    const start = performance.now();

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 1.25);
      const nextW = Math.max(1, Math.round(rect.width * dpr));
      const nextH = Math.max(1, Math.round(rect.height * dpr));
      if (nextW === width && nextH === height) return;
      width = nextW;
      height = nextH;
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
    };

    const draw = (now: number) => {
      const elapsed = reduceMotion.matches ? 6.0 : (now - start) * 0.001;
      pointerX += (targetX - pointerX) * 0.04;
      pointerY += (targetY - pointerY) * 0.04;
      currentDark += (darkRef.current - currentDark) * 0.08;
      gl.uniform2f(uResolution, width, height);
      gl.uniform1f(uTime, elapsed);
      gl.uniform2f(uPointer, pointerX, pointerY);
      gl.uniform1f(uDark, currentDark);
      gl.uniform1f(uIntensity, intensity);
      gl.uniform1f(uMode, modeRef.current);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    };

    const loop = (now: number) => {
      if (disposed || !inView || !visible || reduceMotion.matches) {
        raf = 0;
        return;
      }
      draw(now);
      raf = window.requestAnimationFrame(loop);
    };

    const startLoop = () => {
      if (disposed || raf || !inView || !visible || reduceMotion.matches) return;
      raf = window.requestAnimationFrame(loop);
    };
    const stopLoop = () => {
      if (raf) window.cancelAnimationFrame(raf);
      raf = 0;
    };

    resize();
    draw(performance.now());

    const onPointer = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      targetX = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
      targetY = (0.5 - (event.clientY - rect.top) / rect.height) * 2;
    };
    const onVisibility = () => {
      visible = !document.hidden;
      if (visible && inView) {
        draw(performance.now());
        startLoop();
      } else {
        stopLoop();
      }
    };
    const onContextLost = (event: Event) => {
      event.preventDefault();
      stopLoop();
      setFallback(true);
    };

    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => {
            resize();
            draw(performance.now());
          })
        : null;
    resizeObserver?.observe(canvas);

    const viewObserver =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            ([entry]) => {
              inView = entry.isIntersecting;
              if (inView && visible) {
                draw(performance.now());
                startLoop();
              } else {
                stopLoop();
              }
            },
            { threshold: 0.01 }
          )
        : null;
    viewObserver?.observe(canvas);
    if (!viewObserver) {
      inView = true;
      startLoop();
    }

    window.addEventListener('pointermove', onPointer, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    canvas.addEventListener('webglcontextlost', onContextLost);

    return () => {
      disposed = true;
      stopLoop();
      resizeObserver?.disconnect();
      viewObserver?.disconnect();
      window.removeEventListener('pointermove', onPointer);
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [armed, intensity]);

  return (
    <div ref={hostRef} aria-hidden="true" className={`pointer-events-none absolute inset-0 ${className}`}>
      {fallback ? (
        <div
          className="absolute inset-0"
          style={{
            background: isDark
              ? 'radial-gradient(ellipse at 30% 20%, rgba(216,174,115,0.12), transparent 60%), #0a0a0c'
              : 'radial-gradient(ellipse at 30% 20%, rgba(140,98,39,0.10), transparent 60%), #f7f6f2',
          }}
        />
      ) : (
        <canvas ref={canvasRef} className="block h-full w-full" />
      )}
    </div>
  );
};

import React, { useEffect, useRef } from 'react';
import { useTheme } from '../context/ThemeContext';

/**
 * One small raw WebGL shader behind the hero copy: a slow moving light sweep.
 * No library. Starts after first paint, pauses when the hero is off-screen,
 * and never runs under prefers-reduced-motion or without WebGL.
 */
const VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.0,1.0);}';
const FRAG = [
  'precision mediump float;',
  'uniform float uT;',
  'uniform vec2 uR;',
  'uniform float uA;',
  'void main(){',
  '  vec2 q=gl_FragCoord.xy/uR;',
  '  float a=sin(q.x*3.1+uT*0.28)*0.5+0.5;',
  '  float b=sin(q.y*2.4-uT*0.21+1.7)*0.5+0.5;',
  '  float c=sin((q.x+q.y)*1.9+uT*0.16)*0.5+0.5;',
  '  float v=a*b*0.6+c*0.4;',
  '  float edge=1.0-smoothstep(0.35,0.95,length(q-vec2(0.5)));',
  '  gl_FragColor=vec4(vec3(1.0),v*edge*uA);',
  '}',
].join('\n');

export const HeroShader: React.FC<{ className?: string }> = ({ className = '' }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { isDark } = useTheme();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    let gl: WebGLRenderingContext | null = null;
    let raf = 0;
    let running = false;
    let disposed = false;
    let io: IntersectionObserver | null = null;

    const start = () => {
      if (disposed || !canvas) return;
      try {
        gl = (canvas.getContext('webgl', { alpha: true, antialias: false, depth: false, powerPreference: 'low-power' }) ||
          canvas.getContext('experimental-webgl')) as WebGLRenderingContext | null;
      } catch {
        gl = null;
      }
      if (!gl) return;

      const sh = (type: number, src: string) => {
        const s = gl!.createShader(type);
        if (!s) return null;
        gl!.shaderSource(s, src);
        gl!.compileShader(s);
        return s;
      };
      const vs = sh(gl.VERTEX_SHADER, VERT);
      const fs = sh(gl.FRAGMENT_SHADER, FRAG);
      if (!vs || !fs) return;
      const prog = gl.createProgram();
      if (!prog) return;
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      gl.useProgram(prog);

      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(prog, 'p');
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

      const uT = gl.getUniformLocation(prog, 'uT');
      const uR = gl.getUniformLocation(prog, 'uR');
      const uA = gl.getUniformLocation(prog, 'uA');
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);

      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const resize = () => {
        const r = canvas.getBoundingClientRect();
        const w = Math.max(1, Math.round(r.width * dpr));
        const h = Math.max(1, Math.round(r.height * dpr));
        if (canvas.width !== w || canvas.height !== h) {
          canvas.width = w;
          canvas.height = h;
        }
        gl!.viewport(0, 0, w, h);
      };

      const t0 = performance.now();
      const frame = (now: number) => {
        if (!running || disposed || !gl) return;
        resize();
        gl.uniform1f(uT, (now - t0) / 1000);
        gl.uniform2f(uR, canvas.width, canvas.height);
        gl.uniform1f(uA, isDark ? 0.06 : 0.05);
        gl.clearColor(0, 0, 0, 0);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        raf = requestAnimationFrame(frame);
      };

      const play = () => {
        if (running || disposed) return;
        running = true;
        raf = requestAnimationFrame(frame);
      };
      const pause = () => {
        running = false;
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
      };

      if ('IntersectionObserver' in window) {
        io = new IntersectionObserver(
          (entries) => (entries.some((e) => e.isIntersecting) ? play() : pause()),
          { threshold: 0.01 }
        );
        io.observe(canvas);
      } else {
        play();
      }
      document.addEventListener('visibilitychange', () => (document.hidden ? pause() : play()));
    };

    // Defer past first paint so the shader never competes with the LCP image.
    const idle = (window as any).requestIdleCallback;
    const handle = idle ? idle(start, { timeout: 2500 }) : window.setTimeout(start, 1200);

    return () => {
      disposed = true;
      running = false;
      if (raf) cancelAnimationFrame(raf);
      if (io) io.disconnect();
      if (idle && (window as any).cancelIdleCallback) (window as any).cancelIdleCallback(handle);
      else window.clearTimeout(handle as number);
      const ext = gl && gl.getExtension('WEBGL_lose_context');
      if (ext) ext.loseContext();
    };
  }, [isDark]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      tabIndex={-1}
      className={`pointer-events-none absolute inset-0 h-full w-full ${className}`}
    />
  );
};

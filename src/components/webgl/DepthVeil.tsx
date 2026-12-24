import React, { useEffect, useRef, useState } from 'react';

interface DepthVeilProps {
  /** Overall strength, 0..1. Kept low so text on top stays readable. */
  intensity?: number;
  /** Tint of the moving field. */
  tone?: 'gold' | 'stone';
  className?: string;
}

const VERTEX = `
  attribute vec2 a_position;
  void main() { gl_Position = vec4(a_position, 0.0, 1.0); }
`;

/**
 * Gold dust drifting on a transparent canvas.
 *
 * This is the depth layer that sits *behind* the content: it clears to
 * transparent, so whatever background the section already has (his cream paper
 * or his dark panel) shows through unchanged. Only the dust itself is drawn.
 *
 * Cost control, because this runs on a 360px phone first:
 * - one full-screen quad, no textures, no per-particle JavaScript
 * - the frame loop stops completely while the section is off screen
 * - the canvas is capped at 1.5x device pixels
 * - `prefers-reduced-motion` draws one static frame and stops
 * - no WebGL means a soft CSS glow, so the section still has depth
 */
export const DepthVeil: React.FC<DepthVeilProps> = ({ intensity = 0.35, tone = 'gold', className = '' }) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const host = hostRef.current;
    if (!canvas || !host) return;

    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false });
    if (!gl) {
      setFallback(true);
      return;
    }

    const compile = (type: number, source: string) => {
      const shader = gl.createShader(type);
      if (!shader) return null;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        gl.deleteShader(shader);
        return null;
      }
      return shader;
    };

    const fragmentSource = `
      precision mediump float;
      uniform vec2 u_resolution;
      uniform float u_time;
      uniform float u_intensity;
      uniform float u_dark;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
      }

      void main() {
        vec2 uv = gl_FragCoord.xy / u_resolution.xy;
        vec2 p = (gl_FragCoord.xy - 0.5 * u_resolution.xy) / u_resolution.y;

        // Two slow counter-drifting dust fields, so the layer never repeats
        // visibly and never reads as a texture.
        float t = u_time * 0.045;
        float a = noise(p * 3.1 + vec2(t, -t * 0.7));
        float b = noise(p * 7.3 - vec2(t * 1.4, t * 0.9));
        // Sparse motes rather than a continuous wash: a low threshold turned
        // the whole field into a flat gold tint, which is what read as a light
        // strip lying across the section.
        float grain = smoothstep(0.74, 1.0, a * 0.65 + b * 0.55);

        // Dust only. A drifting ribbon of light used to be added here, but at
        // section height it read as one thin bright band across the page, which
        // is the stray line he saw above the sneaker row, so the field is grain
        // alone and the layer stays a texture rather than a shape.
        float field = grain * 0.95;

        // Fade at the edges so it never ends in a hard line.
        float edge = smoothstep(0.0, 0.22, uv.x) * smoothstep(1.0, 0.78, uv.x)
                   * smoothstep(0.0, 0.18, uv.y) * smoothstep(1.0, 0.82, uv.y);

        vec3 gold = mix(vec3(0.78, 0.62, 0.34), vec3(0.88, 0.74, 0.45), u_dark);
        float alpha = field * edge * u_intensity;

        // Premultiplied, transparent where there is nothing to draw.
        gl_FragColor = vec4(gold * alpha, alpha);
      }
    `;

    const vertexShader = compile(gl.VERTEX_SHADER, VERTEX);
    const fragmentShader = compile(gl.FRAGMENT_SHADER, fragmentSource);
    if (!vertexShader || !fragmentShader) {
      setFallback(true);
      return;
    }

    const program = gl.createProgram();
    if (!program) {
      setFallback(true);
      return;
    }
    gl.attachShader(program, vertexShader);
    gl.attachShader(program, fragmentShader);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      setFallback(true);
      return;
    }
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, 'a_position');
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

    const uResolution = gl.getUniformLocation(program, 'u_resolution');
    const uTime = gl.getUniformLocation(program, 'u_time');
    const uIntensity = gl.getUniformLocation(program, 'u_intensity');
    const uDark = gl.getUniformLocation(program, 'u_dark');

    gl.clearColor(0, 0, 0, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    let frame = 0;
    let visible = true;
    const start = performance.now();
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    // The dust is soft and drifting, so it does not need device resolution: the
    // backing store is capped in both directions and upscaled by CSS. At 1280 the
    // uncapped canvas was 1920x1050 of fragment shader every frame, which measured
    // 50ms a frame with 42 long tasks; at 900x600 it is a third of the pixels for
    // no visible difference in a blurred field.
    const MAX_WIDTH = 900;
    const MAX_HEIGHT = 600;
    const FRAME_MS = 1000 / 30;

    let lastDraw = 0;

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 1);
      const cssWidth = Math.max(1, host.clientWidth);
      const cssHeight = Math.max(1, host.clientHeight);
      const scale = Math.min(ratio, MAX_WIDTH / cssWidth, MAX_HEIGHT / cssHeight, 1);
      const width = Math.max(1, Math.round(cssWidth * scale));
      const height = Math.max(1, Math.round(cssHeight * scale));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
    };

    const draw = (now: number) => {
      frame = 0;
      // 30fps: a field this slow reads the same, and it halves the work on the
      // two cores this has to survive.
      if (now - lastDraw < FRAME_MS - 1) {
        if (visible && !reduceMotion.matches) frame = window.requestAnimationFrame(draw);
        return;
      }
      lastDraw = now;
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.uniform2f(uResolution, canvas.width, canvas.height);
      gl.uniform1f(uTime, (now - start) / 1000);
      gl.uniform1f(uIntensity, intensity * (tone === 'stone' ? 0.7 : 1));
      gl.uniform1f(uDark, document.documentElement.classList.contains('dark') ? 1 : 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (visible && !reduceMotion.matches) frame = window.requestAnimationFrame(draw);
    };

    // Size is read once here and on resize only. Reading clientWidth inside the
    // frame loop forced a layout every frame.
    resize();

    // Nothing is drawn until the section is actually on screen: the frame loop is
    // started by the observer below, so the shader costs the first paint nothing.
    if (typeof IntersectionObserver === 'undefined') {
      frame = window.requestAnimationFrame(draw);
    }

    const observer = typeof IntersectionObserver !== 'undefined'
      ? new IntersectionObserver((entries) => {
          entries.forEach((entry) => {
            visible = entry.isIntersecting;
            if (visible && !frame) frame = window.requestAnimationFrame(draw);
            if (!visible && frame) {
              window.cancelAnimationFrame(frame);
              frame = 0;
            }
          });
        }, { rootMargin: '10% 0px' })
      : null;
    observer?.observe(host);

    const onResize = () => {
      resize();
      if (!frame && visible) frame = window.requestAnimationFrame(draw);
    };
    window.addEventListener('resize', onResize, { passive: true });

    // The host can change size without a window resize (a gallery loading in, a
    // font swap). Watch the element, not just the window.
    const sizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    sizeObserver?.observe(host);

    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      observer?.disconnect();
      sizeObserver?.disconnect();
      window.removeEventListener('resize', onResize);
      gl.deleteProgram(program);
      gl.deleteShader(vertexShader);
      gl.deleteShader(fragmentShader);
      gl.deleteBuffer(buffer);
    };
  }, [intensity, tone]);

  return (
    <div ref={hostRef} aria-hidden="true" className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`}>
      {fallback ? (
        <div className="oz-veil-fallback absolute inset-0" />
      ) : (
        <canvas ref={canvasRef} className="block h-full w-full" />
      )}
    </div>
  );
};

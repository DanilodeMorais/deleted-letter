export type GL = WebGL2RenderingContext;

export interface Program { use(values: Readonly<Record<string, number | readonly number[] | Float32Array>>, images?: Readonly<Record<string, WebGLTexture>>): void }

export function program(gl: GL, vertex: string, fragment: string): Program {
  const made = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(type);
    if (!shader) throw new Error('No shader');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(made, shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(shader) ?? 'Shader');
  }
  gl.linkProgram(made);
  if (!gl.getProgramParameter(made, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(made) ?? 'Program');
  const places = new Map<string, WebGLUniformLocation | null>();
  const place = (name: string): WebGLUniformLocation | null => {
    if (!places.has(name)) places.set(name, gl.getUniformLocation(made, name));
    return places.get(name) ?? null;
  };
  return {
    use(values, images = {}) {
      gl.useProgram(made);
      for (const [name, value] of Object.entries(values)) {
        const at = place(name);
        if (typeof value === 'number') gl.uniform1f(at, value);
        else if (value instanceof Float32Array || value.length === 3) gl.uniform3fv(at, value);
        else if (value.length === 2) gl.uniform2fv(at, value);
        else gl.uniform4fv(at, value);
      }
      Object.entries(images).forEach(([name, texture], unit) => {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.uniform1i(place(name), unit);
      });
    },
  };
}

export interface Target { readonly texture: WebGLTexture; readonly w: number; readonly h: number; bind(): void; free(): void }

/** A picture that can be drawn on and read from. */
export function target(gl: GL, w: number, h: number, channels: 1 | 4 = 4): Target {
  const texture = image(gl), frame = gl.createFramebuffer();
  gl.texStorage2D(gl.TEXTURE_2D, 1, channels === 1 ? gl.R8 : gl.RGBA8, w, h);
  const bind = (): void => { gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.viewport(0, 0, w, h); };
  bind();
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  return { texture, w, h, bind, free() { gl.deleteTexture(texture); gl.deleteFramebuffer(frame); } };
}

export function image(gl: GL): WebGLTexture {
  const texture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  for (const [name, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]] as const) gl.texParameteri(gl.TEXTURE_2D, name, value);
  return texture;
}

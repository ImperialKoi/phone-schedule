// Runs a scene package in WebGL2, step for step as SceneRenderer.kt does on the
// phone. Used by tools/scenes.ts for previews, thumbnails and checks.
window.createPlayer = function createPlayer(canvas, pkg) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true });
  if (!gl) throw new Error('No WebGL2');
  function program(label, vert, frag) {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        const numbered = src.split('\n').map((l, i) => `${i + 1}: ${l}`);
        const log = gl.getShaderInfoLog(s);
        const line = Number(/ERROR: \d+:(\d+)/.exec(log)?.[1] ?? 1);
        throw new Error(`${pkg.id}/${label}: ${log}\n${numbered.slice(Math.max(0, line - 3), line + 2).join('\n')}`);
      }
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`${pkg.id}/${label}: ${gl.getProgramInfoLog(p)}`);
    return { p, u: (name) => gl.getUniformLocation(p, name) };
  }
  function target(w, h) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fbo, w, h };
  }
  const W = canvas.width, H = canvas.height;
  gl.bindVertexArray(gl.createVertexArray());
  const sized = (w) => [Math.min(w, W), Math.round((Math.min(w, W) * H) / W)];
  const baseT = target(...sized(pkg.baseWidth));
  const glowT = target(...sized(pkg.glowWidth));
  const baseP = program('base', pkg.vert, pkg.base);
  const glowP = program('glow', pkg.vert, pkg.glow);
  const composeP = program('compose', pkg.vert, pkg.compose);
  const parts = pkg.particles.map((q, i) => ({ count: q.count, ...program(`particles ${i}`, q.vert, q.frag) }));
  const overlayP = program('overlay', pkg.overlay.vert, pkg.overlay.frag);
  let list = null;
  function use(q, w, h, time, wake, lsb) {
    gl.useProgram(q.p);
    gl.uniform2f(q.u('u_res'), w, h);
    gl.uniform1f(q.u('u_time'), time);
    gl.uniform1f(q.u('u_wake'), wake);
    gl.uniform3fv(q.u('u_lsb'), lsb);
    gl.uniform1i(q.u('u_base'), 0);
    gl.uniform1i(q.u('u_glow'), 1);
  }
  function into(t) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null);
    gl.viewport(0, 0, t ? t.w : W, t ? t.h : H);
  }
  const LSB = [1 / 255, 1 / 255, 1 / 255];
  gl.disable(gl.BLEND);
  into(baseT);
  use(baseP, baseT.w, baseT.h, 0, 0, LSB);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  return {
    gl,
    setList(image, rect) {
      const tex = gl.createTexture();
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      list = { tex, rect };
    },
    draw(time, wake, { withList = true, withParticles = true } = {}) {
      gl.disable(gl.BLEND);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, baseT.tex);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, null);
      into(glowT);
      use(glowP, glowT.w, glowT.h, time, wake, LSB);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      into(null);
      gl.bindTexture(gl.TEXTURE_2D, glowT.tex);
      use(composeP, W, H, time, wake, LSB);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      if (withParticles) for (const q of parts) {
        use(q, W, H, time, wake, LSB);
        gl.drawArrays(gl.POINTS, 0, q.count);
      }
      if (list && withList) {
        gl.useProgram(overlayP.p);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, list.tex);
        gl.uniform1i(overlayP.u('u_list'), 2);
        gl.uniform1f(overlayP.u('u_alpha'), 1);
        gl.uniform4fv(overlayP.u('u_rect'), list.rect);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
      const err = gl.getError();
      if (err) throw new Error(`${pkg.id}: GL error 0x${err.toString(16)}`);
    },
  };
};

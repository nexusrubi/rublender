import * as T from 'three'

/** Blender-style infinite floor grid with red X / green Y(-Z) axes. */
export function makeGrid() {
  const mat = new T.ShaderMaterial({
    transparent: true, depthWrite: false, side: T.DoubleSide,
    uniforms: { uCam: { value: new T.Vector3() }, uFade: { value: 60 }, uColor: { value: new T.Color(0x5a5a5a) } },
    extensions: { derivatives: true },
    vertexShader: `varying vec3 vWorld;
      void main(){ vec4 w = modelMatrix*vec4(position,1.); vWorld = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform vec3 uCam; uniform float uFade; uniform vec3 uColor; varying vec3 vWorld;
      float gl(vec2 p, float s, float w){ vec2 c = p/s; vec2 d = fwidth(c); vec2 g = abs(fract(c-0.5)-0.5)/(d*w); return 1.0-min(min(g.x,g.y),1.0); }
      void main(){
        vec2 p = vWorld.xz;
        float dist = length(vWorld.xz - uCam.xz) + abs(uCam.y)*0.5;
        float h = abs(uCam.y);
        float small = gl(p, 0.1, 1.0) * (1.0 - smoothstep(2.0, 8.0, h));
        float g1 = gl(p, 1.0, 1.0);
        float g10 = gl(p, 10.0, 1.2);
        float a = max(max(small*0.18, g1*0.32), g10*0.5);
        vec3 col = uColor;
        vec2 d = fwidth(p);
        float ax = 1.0 - min(abs(p.y)/(d.y*1.6), 1.0);
        float az = 1.0 - min(abs(p.x)/(d.x*1.6), 1.0);
        col = mix(col, vec3(0.86,0.24,0.3), ax); a = max(a, ax*0.9);
        col = mix(col, vec3(0.5,0.75,0.12), az*(1.0-ax)); a = max(a, az*0.9);
        float fade = 1.0 - smoothstep(uFade*0.25, uFade, dist);
        if (a*fade < 0.01) discard;
        gl_FragColor = vec4(col, a*fade);
      }`,
  })
  const grid = new T.Mesh(new T.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2), mat)
  grid.renderOrder = -1
  grid.frustumCulled = false
  grid.userData.overlay = true
  grid.update = cam => { mat.uniforms.uCam.value.copy(cam.position); mat.uniforms.uFade.value = Math.max(40, cam.position.length() * 4) }
  return grid
}

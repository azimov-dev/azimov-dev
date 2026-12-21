// Benchmark, loaded only with ?bench: starts the drive, records frame times while idle and
// while driving in circles, and reports them to a local collector (?bench=PORT).
export async function run(W) {
  const port = new URLSearchParams(location.search).get("bench") || "8782";
  const gl = W.renderer.getContext();
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const gpu = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const record = (ms) =>
    new Promise((res) => {
      const d = [];
      let last = performance.now();
      const end = last + ms;
      const f = (now) => {
        d.push(now - last);
        last = now;
        if (now < end) requestAnimationFrame(f);
        else res(d.sort((a, b) => a - b));
      };
      requestAnimationFrame(f);
    });
  const stats = (d) => [0.05, 0.1, 0.25, 0.5, 0.75, 0.9].map((q) => d[Math.floor(d.length * q)].toFixed(1)).join(",") + ` ` + `${d[d.length >> 1].toFixed(1)}/${d[Math.floor(d.length * 0.9)].toFixed(1)}/${(1000 / (d.reduce((a, b) => a + b, 0) / d.length)).toFixed(0)}fps`;
  // ?res=1 pins the resolution so the frame times compare like for like
  const pin = new URLSearchParams(location.search).get("res");
  if (pin) {
    W.RES.min = W.RES.max = W.RES.now = +pin;
    W.renderer.setPixelRatio(+pin);
    W.renderer.setSize(innerWidth, innerHeight, false);
  }
  // knobs for finding the cost: ?grass=0.5 draws half the blades, ?shadow=0 turns shadows off
  const opt = new URLSearchParams(location.search);
  if (opt.has("grass")) W.scene.traverse((o) => o.geometry?.attributes?.aBlade && o.geometry.setDrawRange(0, Math.floor((o.geometry.attributes.position.count / 3) * +opt.get("grass")) * 3));
  // ?gbasic=1: grass with no lighting at all, to see what its per-pixel shading costs
  if (opt.has("gbasic")) W.scene.traverse((o) => { if (o.geometry?.attributes?.aBlade) { const m = new W.THREE.MeshBasicMaterial({ side: 2 }); m.onBeforeCompile = o.material.onBeforeCompile; o.material = m; } });
  if (opt.get("shadow") === "0") {
    W.renderer.shadowMap.enabled = false;
    W.scene.traverse((o) => o.material && [].concat(o.material).forEach((m) => (m.needsUpdate = true)));
  }
  const trace = [];
  const tr = setInterval(() => trace.push(`${W.RES.now.toFixed(2)}:${(W.RES.vsync * 1000).toFixed(1)}`), 1000);
  await wait(1500);
  document.querySelector("#start")?.click();
  await wait(3000);
  const idle = await record(5000);
  W.keys.up = true;
  W.keys.left = true;
  const drive = await record(8000);
  W.keys.up = W.keys.left = false;
  const q = new URLSearchParams({ ua: navigator.userAgent.match(/(Firefox|Chrome)\/\d+/)?.[0], gpu, aa: gl.getContextAttributes().antialias, size: `${innerWidth}x${innerHeight}@${devicePixelRatio}`, res: W.RES.now.toFixed(2), idle: stats(idle), drive: stats(drive), tag: location.search, trace: trace.join(" ") });
  clearInterval(tr);
  fetch(`http://127.0.0.1:${port}/r?${q}`, { mode: "no-cors" }).catch(() => {});
}

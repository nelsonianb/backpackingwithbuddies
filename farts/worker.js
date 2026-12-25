// Makes farts off the main thread, so the page never stutters.
importScripts("ort/ort.wasm.min.js");
ort.env.wasm.wasmPaths = new URL("ort/", self.location.href).href;
ort.env.wasm.numThreads = 1; // no special server headers needed

const RATE = 16000;
let session;

function polish(x) {
  let peak = 0;
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  if (peak < 0.02) return null;
  // Cut the quiet tail, then fade out over 40 ms.
  let end = x.length;
  while (end > 0 && Math.abs(x[end - 1]) < peak * 0.03) end--;
  end = Math.min(x.length, end + 640);
  if (end < RATE * 0.12) return null;
  const y = x.slice(0, end);
  const gain = 0.9 / peak;
  for (let i = 0; i < end; i++) y[i] *= gain * Math.min(1, (end - i) / 640);
  return y;
}

async function makeFart() {
  for (let attempt = 0; attempt < 5; attempt++) {
    const z = new Float32Array(100);
    for (let i = 0; i < 100; i++) {
      z[i] = Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
    }
    const out = await session.run({ z: new ort.Tensor("float32", z, [1, 100]) });
    const fart = polish(out.audio.data);
    if (fart) return fart;
  }
  throw new Error("The model only made silence");
}

const ready = ort.InferenceSession.create("fart8.onnx", { executionProviders: ["wasm"] })
  .then((s) => { session = s; });

let chain = ready;
onmessage = ({ data: tag }) => {
  chain = chain.then(async () => {
    const t = performance.now();
    const fart = await makeFart();
    postMessage({ fart, tag, ms: performance.now() - t }, [fart.buffer]);
  }).catch((e) => postMessage({ error: String(e.message || e) }));
};

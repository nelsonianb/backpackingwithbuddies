import * as THREE from "./three/three.module.min.js";

const ROWS = 260;        // vertical resolution; low on purpose for chunky pixels
const STOCK = 8;         // farts kept ready, so spamming works
const VOICES = 5;        // farts allowed to overlap
const canvas = document.getElementById("space");
const note = document.getElementById("note");
const card = document.getElementById("card");
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

// ---------- the butt ----------
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k / 4; };
const ball = (x, y, z, cx, cy, cz, rx, ry, rz) =>
  (Math.hypot((x - cx) / rx, (y - cy) / ry, (z - cz) / rz) - 1) * Math.min(rx, ry, rz);

const smax = (a, b, k) => -smin(-a, -b, k);
const ramp = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

function buttShape(x, y, z) {
  const ax = Math.abs(x);                       // left and right match
  const cheek = ball(ax, y, z, 0.47, -0.14, 0.3, 0.66, 0.66, 0.68);
  const hips = ball(ax, y, z, 0, 0.12, -0.16, 1.14, 0.8, 0.62);
  const back = ball(ax, y, z, 0, 0.85, -0.2, 0.8, 0.95, 0.5);
  const thigh = ball(ax, y, z, 0.53, -0.95, -0.02, 0.5, 0.95, 0.5);
  let d = smin(smin(hips, back, 0.4), thigh, 0.12);
  d = smin(d, cheek, 0.13);                     // tight blend keeps the fold under each cheek
  // The crack: a deep groove from between the thighs up to the tailbone.
  d += 0.17 * Math.exp(-((ax / 0.055) ** 2)) * ramp(0, 0.4, z) * ramp(0.62, 0.3, y);
  d = smax(d, y - 1.02, 0.25);                  // rounded-off waist
  return smax(d, -1.22 - y, 0.25);              // rounded-off legs
}

function makeButt(across, down) {
  const g = new THREE.SphereGeometry(1, across, down);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    let far = 2;                                // walk in from outside until we touch skin
    while (far > 0.1 && buttShape(x * far, y * far, z * far) > 0) far -= 0.03;
    let near = far; far += 0.03;
    for (let s = 0; s < 10; s++) {
      const mid = (near + far) / 2;
      if (buttShape(x * mid, y * mid, z * mid) < 0) near = mid; else far = mid;
    }
    p.setXYZ(i, x * near, y * near, z * near);
  }
  g.computeVertexNormals();
  return g;
}
const buttGeometry = makeButt(240, 120);
const farButt = makeButt(64, 40);      // moon and visitors: small, so less detail

const SKINS = [
  ["#e58f7b", "#7c3350", "#ffd9bd"], ["#7fb685", "#24505a", "#e4f3b0"], ["#8d7be0", "#38257a", "#e6c9ff"],
  ["#e0b04c", "#83402c", "#fff0b0"], ["#6fb7e0", "#2a4488", "#dcf6ff"], ["#8a5a44", "#3a1f2c", "#d9a47a"],
];

function makeSkin(n) {
  const [mid, dark, light] = SKINS[n].map((c) => new THREE.Color(c));
  return new THREE.ShaderMaterial({
    uniforms: { mid: { value: mid }, dark: { value: dark }, light: { value: light }, time: { value: 0 },
      belly: { value: 0 }, loud: { value: 0 }, clench: { value: 0 }, left: { value: 0 }, right: { value: 0 } },
    vertexShader: `
      uniform float time, loud, clench, left, right;
      varying vec3 vPos, vBase, vNormal2;
      void main() {
        vec3 p = position;
        float front = smoothstep(0.1, 0.75, p.z);
        float cheek = front * smoothstep(0.0, 0.35, abs(p.x));
        // Shockwaves run outward from the hole, as loud as the fart.
        float d = distance(p, vec3(0.0, -0.35, 0.75));
        p += normal * front * loud * 0.075 * sin(d * 15.0 - time * 42.0) * exp(-d * 0.9);
        // Each cheek bounces on its own spring.
        float b = p.x < 0.0 ? left : right;
        p.y += cheek * b * 0.16;
        p.z += cheek * abs(b) * 0.07;
        // Clench: squeeze in, dimple the sides, lift.
        p.x *= 1.0 - 0.17 * clench * front;
        p.z -= clench * 0.13 * front * exp(-pow((abs(position.x) - 0.95) * 3.2, 2.0));
        p.y += clench * 0.06 * front;
        // The crack flaps open with the blast.
        p.x += sign(position.x) * loud * 0.07 * front * exp(-pow(position.x * 6.0, 2.0)) * (0.6 + 0.4 * sin(time * 60.0));
        vBase = position;
        vNormal2 = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vPos = mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      uniform vec3 mid, dark, light;
      uniform float belly;
      varying vec3 vPos, vBase, vNormal2;
      float crater(vec3 c, float r) { return smoothstep(r, r * 0.8, distance(vBase, c)); }
      void main() {
        vec3 moved = normalize(cross(dFdx(vPos), dFdy(vPos)));
        vec3 n = normalize(mix(vNormal2, moved, 0.45));
        float lit = dot(n, normalize(vec3(-0.55, 0.7, 0.65)));
        lit -= 0.9 * smoothstep(0.075, 0.0, abs(vBase.x)) * smoothstep(0.2, 0.45, vBase.z) * smoothstep(0.6, 0.3, vBase.y);
        lit -= 0.35 * (crater(vec3(-0.21, 0.66, 0.3), 0.1) + crater(vec3(0.21, 0.66, 0.3), 0.1));   // back dimples
        if (belly > 0.5 && vBase.z < 0.0) {     // the moon's front has a belly button
          float hole = distance(vBase.xy, vec2(0.0, 0.3));
          lit -= 1.6 * smoothstep(0.2, 0.13, hole);
          lit += 0.35 * smoothstep(0.34, 0.27, hole) * smoothstep(0.18, 0.25, hole);
        }
        float bands = floor(clamp(lit * 0.5 + 0.5, 0.0, 0.999) * 6.0) / 5.0;
        vec3 c = bands < 0.5 ? mix(dark, mid, bands * 2.0) : mix(mid, light, (bands - 0.5) * 1.5);
        if (dot(n, normalize(-vPos)) < 0.2) c = dark * 0.55;                                  // ink outline
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
}

// ---------- scene ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
const scene = new THREE.Scene();
scene.background = new THREE.Color("#0b0a1e");
const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
let skin = 0;
const butt = new THREE.Mesh(buttGeometry, makeSkin(skin));
scene.add(butt);
const moon = new THREE.Mesh(farButt, makeSkin(4));   // the butt planet's moon is, of course, a butt
moon.material.uniforms.belly.value = 1;
scene.add(moon);

const starSpots = new Float32Array(900);
for (let i = 0; i < 300; i++) starSpots.set([(Math.random() - 0.5) * 70, (Math.random() - 0.5) * 50, -20 - Math.random() * 15], i * 3);
const stars = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", new THREE.BufferAttribute(starSpots, 3)),
  new THREE.PointsMaterial({ color: "#dfe6ff", size: 1.4, sizeAttenuation: false }));
scene.add(stars);

const GAS = 160;
const gas = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: "#a8c256", transparent: true, opacity: 0.55 }), GAS);
gas.frustumCulled = false;
scene.add(gas);
const puffs = Array.from({ length: GAS }, () => ({ age: 9, p: new THREE.Vector3(), v: new THREE.Vector3(), size: 0 }));
let nextPuff = 0;

let orbitSize = 1.75;
function resize() {
  renderer.setSize(Math.round(ROWS * innerWidth / innerHeight), ROWS, false);
  camera.aspect = innerWidth / innerHeight;
  camera.position.set(0, 0.1, Math.max(5.6, 4.6 / camera.aspect));  // keep the butt and its moon visible on tall phones
  camera.lookAt(0, -0.05, 0);
  camera.updateProjectionMatrix();
  orbitSize = Math.min(1.75, Math.tan(THREE.MathUtils.degToRad(19)) * camera.position.z * camera.aspect - 0.16);
}
addEventListener("resize", resize);
resize();

// ---------- farts ----------
const worker = new Worker(new URLSearchParams(location.search).has("clean") ? "clean-worker.js" : "worker.js?v=34b036c0");
const nasty = [];        // while a visitor passes, a batch of farts to pick the worst from
const BATCH = 12;
const stock = [];
const playing = [];
let owed = 0, count = 0, failed = false, audio, master, meter, wave;

// Warm-up countdown, worked out from how fast the farts are really downloading.
const WARMING = "Warming up. Give it a few seconds.";
const warmStart = performance.now();
let loaded = 0, readyAt = Infinity, shown = Infinity;
function warmUp() {
  if (failed || count || stock.length) return clearInterval(warming);
  const now = performance.now(), spent = now - warmStart;
  if (loaded && loaded < 1 && spent > 600) readyAt = now + spent * (1 - loaded) / loaded + 1000;
  if (loaded === 1) readyAt = Math.min(readyAt, now + 1000);
  if (readyAt === Infinity) return;
  shown = Math.min(shown, Math.max(1, Math.ceil((readyAt - now) / 1000)));   // never counts back up
  note.textContent = `${WARMING}\nReady to rip in ${shown}`;
}
const warming = setInterval(warmUp, 200);

worker.onmessage = ({ data }) => {
  if (data.progress) { loaded = data.progress; return; }
  if (data.error) return fail(data.error);
  data.fart.rate = data.rate || 16000;
  if (data.tag === "nasty") {
    nasty.push(data.fart);
    if (nasty.length < BATCH && visitor) worker.postMessage("nasty");   // one at a time, so spamming still works
    return;
  }
  (window.fartTimes ||= []).push([+(data.fart.length / data.fart.rate).toFixed(2), Math.round(data.ms)]);
  stock.push(data.fart);
  if (owed) { owed--; play(); } else if (!count) note.textContent = "Ready to rip!\nHold to clench. Let go.";
};
worker.onerror = (e) => fail(e.message);
for (let i = 0; i < STOCK; i++) worker.postMessage(0);

function fail(why) {
  failed = true;
  console.error(why);
  note.textContent = "The fart machine didn't load. Refresh to try again.";
}

// Phones cut a page's sound when you leave it, and sometimes never give it back. So the sound
// is thrown away on leaving, and built fresh on the next tap. Same if it ever gets stuck.
let stuck = false;
function dropAudio() {
  if (!audio) return;
  audio.close().catch(() => {});
  audio = meter = null;
  playing.length = 0;
  body.heinous = null;
  stuck = false;
}
function checkAudio() {
  const mine = audio, was = mine.currentTime;
  setTimeout(() => { if (audio === mine && mine.currentTime === was) stuck = true; }, 500);
}
document.addEventListener("visibilitychange", () => { if (document.hidden) { held.clear(); dropAudio(); } });
addEventListener("pagehide", dropAudio);

function openAudio() {
  if (stuck || audio?.state === "closed") dropAudio();
  if (!audio) {
    if (navigator.audioSession) navigator.audioSession.type = "playback";  // iPhone: ignore the silent switch
    audio = new (window.AudioContext || window.webkitAudioContext)();
    master = audio.createDynamicsCompressor();   // stops five farts at once from distorting
    meter = audio.createAnalyser();
    meter.fftSize = 512;
    wave = new Float32Array(512);
    master.connect(meter).connect(audio.destination);
  }
  if (audio.state !== "running") audio.resume().catch(() => {});
}

// How foul a fart is: long, loud and low.
function foulness(fart) {
  let power = 0, flips = 0;
  for (let i = 1; i < fart.length; i++) {
    power += fart[i] * fart[i];
    if (fart[i] > 0 !== fart[i - 1] > 0) flips++;
  }
  return Math.min(3, fart.length / fart.rate) * Math.sqrt(power / fart.length) / (flips / fart.length + 0.04);
}

function play(heinous) {
  if (!heinous) worker.postMessage(0);
  const fart = heinous || stock.shift();
  if (playing.length >= VOICES) {
    const oldest = playing.shift();
    oldest.gain.gain.setTargetAtTime(0, audio.currentTime, 0.02);
    oldest.source.stop(audio.currentTime + 0.12);
  }
  const buffer = audio.createBuffer(1, fart.length, fart.rate);
  buffer.copyToChannel(fart, 0);
  const voice = { source: audio.createBufferSource(), gain: audio.createGain() };
  voice.source.buffer = buffer;
  voice.gain.gain.value = 0.8;
  if (heinous) {                                // slower, deeper, with the bass turned up
    voice.source.playbackRate.value = 0.8;
    const bass = audio.createBiquadFilter();
    bass.type = "lowshelf";
    bass.frequency.value = 170;
    bass.gain.value = 9;
    voice.source.connect(bass).connect(voice.gain).connect(master);
    voice.source.addEventListener("ended", () => { if (body.heinous === voice) body.heinous = null; });
    body.heinous = voice;
  } else voice.source.connect(voice.gain).connect(master);
  voice.source.onended = () => { const i = playing.indexOf(voice); if (i >= 0) playing.splice(i, 1); };
  voice.source.start();
  playing.push(voice);
  count++;
  note.textContent = count === 1 ? "1 fart that never existed before" : `${count} farts that never existed before`;
  if (count === 5) note.textContent = "Psst. Poke the moon.";
  if (!visitor && count >= visitAt) sendVisitor();
}

// ---------- clench and release ----------
const held = new Set();
const body = { clench: 0, clenchV: 0, left: 0, leftV: 0, right: 0, rightV: 0, loud: 0, heinous: null };

function squeeze(id) { if (!failed) { openAudio(); held.add(id); } }
function release(id) {
  if (!held.delete(id)) return;
  openAudio();                                  // iPhone only unlocks sound when the finger lifts
  checkAudio();
  body.leftV -= 5 + Math.random() * 3;          // cheeks drop and bounce
  body.rightV -= 5 + Math.random() * 3;
  if (stock.length) play(); else if (owed < VOICES) owed++;
}

let moonPress = false;
// Opens on the finished tap, so the same tap can't also press a button on the card.
canvas.addEventListener("click", () => { if (moonPress) { moonPress = false; held.clear(); card.showModal(); } });
card.addEventListener("click", (e) => { if (e.target === card || e.target.closest("[data-close]")) card.close(); });

// Messages go to our Google Form from right here, so nobody has to leave the farts.
const letter = document.getElementById("letter"), words = document.getElementById("words"), sent = document.getElementById("sent");
letter.addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = words.value.trim(), button = letter.querySelector("button");
  if (!text) return words.focus();
  button.disabled = true;
  sent.textContent = "Sending...";
  try {
    // Google doesn't let a page read the answer, so only a lost connection shows up as an error.
    await fetch("https://docs.google.com/forms/d/e/1FAIpQLSfnPAdi5W6E6pvtYgptudSV_gNtUBwxyXxE1ZeuNoFJbd0YxQ/formResponse",
      { method: "POST", mode: "no-cors", body: new URLSearchParams({ "entry.1875617591": `[Unlimited Farts] ${text}` }) });
    words.value = "";
    sent.textContent = "Sent. Thank you!";
  } catch {
    sent.textContent = "That didn't send. Check your connection and try again.";
  }
  button.disabled = false;
});
words.addEventListener("input", () => { sent.textContent = ""; });
canvas.addEventListener("pointerdown", (e) => {
  if (e.button) return;
  if (hitVisitor(e)) return meetVisitor();
  if (moonPress = hitMoon(e)) return;
  canvas.setPointerCapture(e.pointerId);
  squeeze(e.pointerId);
});
canvas.addEventListener("pointerup", (e) => release(e.pointerId));
// Some phones only count these as a real tap for unlocking sound.
for (const tap of ["touchend", "click"]) canvas.addEventListener(tap, () => { if (audio && audio.state !== "running") openAudio(); });
canvas.addEventListener("pointercancel", (e) => held.delete(e.pointerId));
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
addEventListener("keydown", (e) => { if (e.code === "Space" && !e.repeat && !card.open) { e.preventDefault(); squeeze("key"); } });
addEventListener("keyup", (e) => { if (e.code === "Space") release("key"); });
addEventListener("blur", () => held.clear());

// ---------- the visiting ass planet ----------
// Tapping it gives your butt that planet's colors, and a new color always starts with something heinous.
let visitor = null;
let visitAt = 10 + Math.floor(Math.random() * 11);
const ray = new THREE.Raycaster();

function sendVisitor() {
  const s = (skin + 1 + Math.floor(Math.random() * (SKINS.length - 1))) % SKINS.length;
  visitor = new THREE.Mesh(farButt, makeSkin(s));
  visitor.scale.setScalar(0.3);
  visitor.userData = { skin: s, t: 0, side: Math.random() < 0.5 ? -1 : 1 };
  moveVisitor(0);
  scene.add(visitor);
  nasty.length = 0;
  worker.postMessage("nasty");
}
function moveVisitor(dt) {
  const u = visitor.userData;
  u.t += dt / 14;                               // 14 seconds to cross
  const edge = Math.tan(THREE.MathUtils.degToRad(19)) * camera.position.z * camera.aspect + 0.6;
  visitor.position.set(u.side * edge * (1 - 2 * u.t), 1.45 + Math.sin(u.t * 9) * 0.1, 0.3);
  visitor.rotation.set(0.1, Math.sin(u.t * 12) * 0.5, u.side * 0.2);
  if (u.t > 1) endVisit();
}
function endVisit() {
  scene.remove(visitor);
  visitor.material.dispose();
  visitor = null;
  visitAt = count + 10 + Math.floor(Math.random() * 11);
}
function hitVisitor(e) { return visitor && hit(e, visitor, 0.5); }
function hitMoon(e) {
  const hidden = moon.position.z < 0 && Math.abs(moon.position.x) < 1.1;   // behind the butt
  return !hidden && hit(e, moon, 0.36);
}
function hit(e, planet, reach) {
  ray.setFromCamera(new THREE.Vector2(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2), camera);
  return ray.ray.distanceToPoint(planet.position) < reach;   // generous, for thumbs
}
function meetVisitor() {
  skin = visitor.userData.skin;
  butt.material.dispose();
  butt.material = makeSkin(skin);
  endVisit();
  body.leftV += 6; body.rightV += 6;
  openAudio();
  const worst = [...nasty, ...stock].sort((a, b) => foulness(b) - foulness(a))[0];
  if (!worst) return;
  if (stock.includes(worst)) { stock.splice(stock.indexOf(worst), 1); worker.postMessage(0); }
  nasty.length = 0;
  play(worst);
  note.textContent = "New butt. Heinous.";
}

// ---------- animate ----------
const spot = new THREE.Object3D();
function spring(x, v, target, stiff, damp, dt) { const nv = v + ((target - x) * stiff - v * damp) * dt; return [x + nv * dt, nv]; }

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.033, (now - last) / 1000), t = now / 1000;
  last = now;

  let level = 0;
  if (meter && playing.length) {
    meter.getFloatTimeDomainData(wave);
    for (const s of wave) level += s * s;
    level = Math.min(1, Math.sqrt(level / wave.length) * 3.2);
  }
  body.loud += (level - body.loud) * (level > body.loud ? 0.6 : 0.2);
  const shove = calm ? 0 : body.loud;
  for (let i = 0; i < 2; i++) {                 // two small steps keep the springs stable
    const h = dt / 2;
    [body.clench, body.clenchV] = spring(body.clench, body.clenchV, held.size ? 1 : 0, 420, held.size ? 34 : 15, h);
    [body.left, body.leftV] = spring(body.left, body.leftV + (Math.random() - 0.5) * shove * 5, 0, 190, 6, h);
    [body.right, body.rightV] = spring(body.right, body.rightV + (Math.random() - 0.5) * shove * 5, 0, 190, 6, h);
  }
  const u = butt.material.uniforms;
  u.time.value = t % 100;
  u.loud.value = shove;
  u.clench.value = calm ? Math.min(1, held.size) : body.clench;
  u.left.value = calm ? 0 : THREE.MathUtils.clamp(body.left, -1.2, 1.2);
  u.right.value = calm ? 0 : THREE.MathUtils.clamp(body.right, -1.2, 1.2);
  butt.rotation.set(0.05, calm ? 0 : Math.sin(t * 0.6) * 0.2, calm ? 0 : Math.sin(t * 0.43) * 0.05);

  // All the way around the butt. It passes the front up high, clear of where people tap to fart.
  const orbit = calm ? 0.8 : t * 0.5;
  moon.position.set(Math.cos(orbit) * orbitSize, 0.2 + Math.sin(orbit) * 0.75, Math.sin(orbit) * 1.65);
  if (calm) moon.rotation.y = Math.PI;
  else moon.rotation.set(t * 0.7, t * 0.95, t * 0.45);   // tumbles every which way
  moon.scale.setScalar(0.19);
  // Heinous farts shake the whole screen.
  const quake = body.heinous && !calm ? body.loud * 0.09 : 0;
  camera.position.x = (Math.random() - 0.5) * quake;
  camera.position.y = 0.1 + (Math.random() - 0.5) * quake;
  if (visitor) moveVisitor(dt);
  if (!calm) stars.rotation.z = t * 0.006;

  const foul = body.heinous ? 2 : 1;
  for (let i = 0; i < 3 * foul; i++) if (Math.random() < body.loud * 0.9) {
    const p = puffs[nextPuff = (nextPuff + 1) % GAS];
    p.age = 0;
    p.size = (0.03 + Math.random() * 0.05) * foul;
    p.p.set((Math.random() - 0.5) * 0.08, -0.38, 0.75).applyEuler(butt.rotation);
    p.v.set((Math.random() - 0.5) * 1.5, -0.7 - Math.random() * 0.9, 0.8 + Math.random() * 1.3).multiplyScalar(0.5 + body.loud);
  }
  puffs.forEach((p, i) => {
    p.age += dt;
    p.p.addScaledVector(p.v, dt);
    p.v.multiplyScalar(1 - dt * 1.2);
    spot.position.copy(p.p);
    spot.scale.setScalar(p.age < 1.5 ? (p.size + p.age * 0.12) * (1 - (p.age / 1.5) ** 3) : 0);
    spot.updateMatrix();
    gas.setMatrixAt(i, spot.matrix);
  });
  gas.instanceMatrix.needsUpdate = true;
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
window.fartDebug = { stock, playing, body, get count() { return count; }, get visitor() { return visitor; }, sendVisitor, meetVisitor, hitMoon, get audio() { return audio; }, moon, camera, nasty, foulness, renderer };

import { Net } from "./net.js";
import { Bloom } from "./bloom.js";

const T = window.THREE;

const canvas = document.getElementById("view");
const menu = document.getElementById("menu");
const statusEl = document.getElementById("status");
const nameInput = document.getElementById("name");

const screenHome = document.getElementById("screenHome");
const screenCreate = document.getElementById("screenCreate");
const screenJoin = document.getElementById("screenJoin");
const btnQuick = document.getElementById("btnQuick");
const btnShowCreate = document.getElementById("btnShowCreate");
const btnShowJoin = document.getElementById("btnShowJoin");
const btnBackFromCreate = document.getElementById("btnBackFromCreate");
const btnBackFromJoin = document.getElementById("btnBackFromJoin");
const btnCreate = document.getElementById("btnCreate");
const btnJoin = document.getElementById("btnJoin");
const joinCode = document.getElementById("joinCode");
const mapSelect = document.getElementById("mapSelect");
const gfxSelect = document.getElementById("gfxSelect");
const modeCreateBtns = [document.getElementById("modeCreatePvp"), document.getElementById("modeCreateSurvival"), document.getElementById("modeCreateTeam")];
const modeJoinBtns = [document.getElementById("modeJoinPvp"), document.getElementById("modeJoinSurvival"), document.getElementById("modeJoinTeam")];

const hpBar = document.getElementById("hp-bar");
const hpText = document.getElementById("hp-text");
const scoreList = document.getElementById("scoreList");
const killfeed = document.getElementById("killfeed");
const deadBanner = document.getElementById("deadBanner");
const waveBanner = document.getElementById("waveBanner");
const roomTag = document.getElementById("roomTag");
const weaponBar = document.getElementById("weaponBar");
const touchControls = document.getElementById("touchControls");
const joyBase = document.getElementById("joyBase");
const joyStick = document.getElementById("joyStick");
const aimPad = document.getElementById("aimPad");
const fireBtn = document.getElementById("fireBtn");

// Không đoán theo loại thiết bị nữa (matchMedia "pointer: coarse" từng báo sai,
// khiến giao diện cảm ứng tự che mất canvas và chặn luôn chuột trên PC/laptop
// có màn hình cảm ứng). Mặc định là chuột; chỉ chuyển sang điều khiển cảm ứng
// khi thật sự có một cú CHẠM NGÓN TAY đầu tiên xảy ra.
let IS_TOUCH = false;
const net = new Net();
let createMode = "pvp";
let joinMode = "pvp";

// ---------- Menu: chuyển màn hình ----------
function showScreen(el) {
  for (const s of [screenCreate, screenJoin]) s.classList.remove("show");
  if (el) el.classList.add("show");
  screenHome.style.display = el ? "none" : "block";
}
btnShowCreate.addEventListener("click", () => showScreen(screenCreate));
btnShowJoin.addEventListener("click", () => showScreen(screenJoin));
btnBackFromCreate.addEventListener("click", () => showScreen(null));
btnBackFromJoin.addEventListener("click", () => showScreen(null));

function wireModeRow(btns, setter) {
  for (const b of btns) {
    b.addEventListener("click", () => {
      for (const o of btns) o.classList.remove("active");
      b.classList.add("active");
      setter(b.dataset.mode);
    });
  }
}
wireModeRow(modeCreateBtns, (m) => (createMode = m));
wireModeRow(modeJoinBtns, (m) => (joinMode = m));

// ---------- Đồ hoạ ----------
const GFX_KEY = "phoenix25dGraphics";
let gfxLevel = localStorage.getItem(GFX_KEY) || "high";
gfxSelect.value = gfxLevel;
gfxSelect.addEventListener("change", () => {
  gfxLevel = gfxSelect.value;
  localStorage.setItem(GFX_KEY, gfxLevel);
  applyGraphics();
});

// ---------- Renderer / Scene ----------
const renderer = new T.WebGLRenderer({ canvas, antialias: true });
renderer.outputEncoding = T.sRGBEncoding;

const scene = new T.Scene();
scene.background = new T.Color(0x16141c);
scene.fog = new T.Fog(0x16141c, 40, 95);

const camera = new T.PerspectiveCamera(50, 1, 0.1, 300);
const CAM_OFFSET = new T.Vector3(0, 34, 22); // camera nhìn chéo từ trên cao xuống — kiểu 2.5D

const bloom = new Bloom(0.7, 0.75);
let bloomOn = false;

function applyGraphics() {
  const level = gfxLevel;
  const ratios = { low: 1, medium: 1.5, high: 2, ultra: 3 };
  renderer.setPixelRatio(Math.min(ratios[level] || 2, window.devicePixelRatio || 1));

  if (level === "low") {
    renderer.shadowMap.enabled = false;
    sun.castShadow = false;
    bloomOn = false;
  } else {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    sun.castShadow = true;
    sun.shadow.mapSize.set(level === "ultra" ? 2048 : 1024, level === "ultra" ? 2048 : 1024);
    bloomOn = level === "high" || level === "ultra";
  }
  bloom.threshMat.uniforms.threshold.value = 0.75;
  bloom.compositeMat.uniforms.strength.value = level === "ultra" ? 0.95 : 0.65;

  resize();
}

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  bloom.setSize(w * renderer.getPixelRatio(), h * renderer.getPixelRatio());
}
window.addEventListener("resize", resize);

// ---------- Môi trường ----------
// Vẽ lưới ô vuông lên texture canvas để nền đấu trường bớt trơ trọi,
// đồng thời giúp người chơi ước lượng khoảng cách dễ hơn khi nhìn từ trên cao.
function buildGroundTexture() {
  const size = 512;
  const cvs = document.createElement("canvas");
  cvs.width = cvs.height = size;
  const ctx = cvs.getContext("2d");
  ctx.fillStyle = "#2a2e38";
  ctx.fillRect(0, 0, size, size);
  const cell = size / 16;
  ctx.strokeStyle = "rgba(255,255,255,0.05)";
  ctx.lineWidth = 2;
  for (let i = 0; i <= 16; i++) {
    ctx.beginPath(); ctx.moveTo(i * cell, 0); ctx.lineTo(i * cell, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, i * cell); ctx.lineTo(size, i * cell); ctx.stroke();
  }
  // Vài mảng cỏ/đất loang màu ngẫu nhiên cho đỡ phẳng lì
  for (let i = 0; i < 40; i++) {
    ctx.fillStyle = `rgba(${40 + Math.random() * 20},${44 + Math.random() * 20},${54 + Math.random() * 20},0.5)`;
    const r = 10 + Math.random() * 30;
    ctx.beginPath();
    ctx.arc(Math.random() * size, Math.random() * size, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new T.CanvasTexture(cvs);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.encoding = T.sRGBEncoding;
  return tex;
}

const ground = new T.Mesh(
  new T.PlaneGeometry(200, 200),
  new T.MeshStandardMaterial({ map: buildGroundTexture(), roughness: 1 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

// Tường bao quanh đấu trường để không còn cảm giác trôi nổi giữa nền trống
function buildArenaWalls(half) {
  const h = 2.2, mat = new T.MeshStandardMaterial({ color: 0x3a3d48, roughness: 0.8 });
  const sides = [
    { x: 0, z: -half, w: half * 2 + 2, d: 1 },
    { x: 0, z: half, w: half * 2 + 2, d: 1 },
    { x: -half, z: 0, w: 1, d: half * 2 + 2 },
    { x: half, z: 0, w: 1, d: half * 2 + 2 },
  ];
  for (const s of sides) {
    const wall = new T.Mesh(new T.BoxGeometry(s.w, h, s.d), mat);
    wall.position.set(s.x, h / 2, s.z);
    wall.castShadow = true;
    wall.receiveShadow = true;
    scene.add(wall);
  }
}

function buildDecor(half) {
  const barrelMat = new T.MeshStandardMaterial({ color: 0x8a5a2a, roughness: 0.7 });
  for (let i = 0; i < 16; i++) {
    const x = (Math.random() * 2 - 1) * (half - 4);
    const z = (Math.random() * 2 - 1) * (half - 4);
    const barrel = new T.Mesh(new T.CylinderGeometry(0.5, 0.5, 1.1, 10), barrelMat);
    barrel.position.set(x, 0.55, z);
    barrel.castShadow = true;
    scene.add(barrel);
  }
}

scene.add(new T.AmbientLight(0x8899bb, 0.7));
const sun = new T.DirectionalLight(0xffeecc, 0.9);
sun.position.set(20, 50, 10);
sun.shadow.camera.left = -60;
sun.shadow.camera.right = 60;
sun.shadow.camera.top = 60;
sun.shadow.camera.bottom = -60;
sun.shadow.camera.far = 150;
sun.shadow.bias = -0.0015;
scene.add(sun);

const DEMO_ARENA_HALF = 42; // khớp ARENA_HALF phía server — chỉ dùng để dựng cảnh nền menu
buildArenaWalls(DEMO_ARENA_HALF);
buildDecor(DEMO_ARENA_HALF);

applyGraphics();

const obstacleMeshes = [];
// Mỗi "kind" vật cản có chiều cao/màu riêng để bản đồ nhìn đa dạng hơn,
// dù va chạm (w, d) vẫn do máy chủ quyết định y hệt nhau.
const OBSTACLE_STYLES = {
  bunker: { height: 4.2, color: 0x565b66, roughness: 0.85 },
  wall: { height: 2.6, color: 0x5a4632, roughness: 0.95 },
  crate: { height: 3.0, color: 0x6b4a2a, roughness: 0.8 },
};

function buildObstacles(list) {
  for (const o of list) {
    const style = OBSTACLE_STYLES[o.kind] || OBSTACLE_STYLES.crate;
    const mesh = new T.Mesh(
      new T.BoxGeometry(o.w, style.height, o.d),
      new T.MeshStandardMaterial({ color: style.color, roughness: style.roughness })
    );
    mesh.position.set(o.x, style.height / 2, o.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    obstacleMeshes.push(o);
  }
}

// ---------- Nhân vật ----------
function buildPlayerMesh(color) {
  // CapsuleGeometry chỉ có từ Three.js r142 trở lên; CDN đang dùng r128 nên
  // ghép thủ công trụ + 2 nửa cầu để có hình viên nang tương đương.
  const group = new T.Group();
  const mat = new T.MeshStandardMaterial({ color });
  const cylinder = new T.Mesh(new T.CylinderGeometry(0.55, 0.55, 1.0, 10), mat);
  cylinder.position.y = 1.05;
  cylinder.castShadow = true;
  group.add(cylinder);
  const topCap = new T.Mesh(new T.SphereGeometry(0.55, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat);
  topCap.position.y = 1.55;
  topCap.castShadow = true;
  group.add(topCap);
  const bottomCap = new T.Mesh(new T.SphereGeometry(0.55, 10, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat);
  bottomCap.position.y = 0.55;
  group.add(bottomCap);
  const nose = new T.Mesh(new T.ConeGeometry(0.22, 0.6, 8), new T.MeshStandardMaterial({ color: 0xffffff }));
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 1.05, 0.65);
  group.add(nose);
  group.userData.bodyMat = mat; // để đổi màu đội sau khi biết team
  return group;
}

function colorForPlayer(team) {
  if (net.mode !== "team") return team === "me" ? 0x3ea6ff : 0xff5050;
  return team === "red" ? 0xe34b4b : 0x4b8ee3;
}

function buildEnemyMesh() {
  const group = new T.Group();
  const mat = new T.MeshStandardMaterial({ color: 0x3a7d3a, emissive: 0x0b2b0b });
  const body = new T.Mesh(new T.CylinderGeometry(0.5, 0.65, 1.3, 8), mat);
  body.position.y = 0.9;
  body.castShadow = true;
  group.add(body);
  const eyeMat = new T.MeshStandardMaterial({ color: 0xff2222, emissive: 0xff0000, emissiveIntensity: 1.5 });
  const eye = new T.Mesh(new T.SphereGeometry(0.12, 6, 6), eyeMat);
  eye.position.set(0, 1.4, 0.45);
  group.add(eye);
  return group;
}

const myMesh = buildPlayerMesh(0x3ea6ff);
scene.add(myMesh);

const otherMeshes = new Map(); // id -> group
const enemyMeshes = new Map(); // id -> group
const bulletTracers = []; // { line, until }

function spawnTracer(fromX, fromZ, dx, dz) {
  const toX = fromX + dx * 30, toZ = fromZ + dz * 30;
  const geo = new T.BufferGeometry().setFromPoints([
    new T.Vector3(fromX, 1.1, fromZ),
    new T.Vector3(toX, 1.1, toZ),
  ]);
  const mat = new T.LineBasicMaterial({ color: 0xffd060, transparent: true, opacity: 0.9 });
  const line = new T.Line(geo, mat);
  scene.add(line);
  bulletTracers.push({ line, mat, until: performance.now() + 110 });
}

// ---------- Trạng thái cục bộ ----------
let myX = 0, myZ = 0, myFacing = 0;
let myHp = 100, myAlive = true;
let myWeapon = "pistol";
const keys = new Set();
let aimWorld = new T.Vector2(0, -1); // hướng ngắm trên mặt phẳng XZ (chuẩn hoá)

window.addEventListener("keydown", (e) => {
  keys.add(e.code);
  if (e.code === "Digit1") selectWeapon("pistol");
  if (e.code === "Digit2") selectWeapon("rifle");
  if (e.code === "Digit3") selectWeapon("shotgun");
});
window.addEventListener("keyup", (e) => keys.delete(e.code));

function selectWeapon(id) {
  if (!net.weapons[id] || myWeapon === id) return;
  myWeapon = id;
  net.sendWeapon(id);
  renderWeaponBar();
}

function renderWeaponBar() {
  const order = ["pistol", "rifle", "shotgun"];
  weaponBar.innerHTML = order
    .filter((id) => net.weapons[id])
    .map((id, i) => `<div class="slot ${id === myWeapon ? "active" : ""}">${i + 1}. ${net.weapons[id].name}</div>`)
    .join("");
}

const groundPlane = new T.Plane(new T.Vector3(0, 1, 0), 0);
const raycaster = new T.Raycaster();
const mouseNDC = new T.Vector2();
let firingHeld = false;

canvas.addEventListener("mousemove", (e) => {
  mouseNDC.x = (e.clientX / window.innerWidth) * 2 - 1;
  mouseNDC.y = -(e.clientY / window.innerHeight) * 2 + 1;
});
canvas.addEventListener("mousedown", (e) => { if (e.button === 0) firingHeld = true; });
window.addEventListener("mouseup", (e) => { if (e.button === 0) firingHeld = false; });

function updateAimFromMouse() {
  raycaster.setFromCamera(mouseNDC, camera);
  const hit = new T.Vector3();
  if (raycaster.ray.intersectPlane(groundPlane, hit)) {
    const dx = hit.x - myX, dz = hit.z - myZ;
    const len = Math.hypot(dx, dz) || 1;
    aimWorld.set(dx / len, dz / len);
  }
}

// ---------- Điều khiển cảm ứng ----------
let joyVec = { x: 0, y: 0 };
let joyTouchId = null;
let aimTouchId = null;
let fireTouchId = null;

function setupTouchControls() {
  touchControls.classList.add("show");
  document.getElementById("hint").textContent = "Cần trái: di chuyển · Vuốt phải: ngắm · Nút BẮN để khai hoả";

  function updateJoy(t) {
    const rect = joyBase.getBoundingClientRect();
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    let dx = t.clientX - cx, dy = t.clientY - cy;
    const max = rect.width / 2;
    const len = Math.hypot(dx, dy) || 1;
    if (len > max) { dx = (dx / len) * max; dy = (dy / len) * max; }
    joyStick.style.transform = `translate(${dx}px, ${dy}px)`;
    joyVec.x = dx / max;
    joyVec.y = dy / max;
  }
  function endJoy() { joyTouchId = null; joyVec.x = 0; joyVec.y = 0; joyStick.style.transform = "translate(0,0)"; }

  // Dùng Pointer Events (không phải Touch Events) để vừa chạy trên điện thoại/máy
  // tính bảng thật, vừa chạy được bằng chuột trên máy có màn hình cảm ứng (laptop
  // 2-trong-1) — touchstart/touchend KHÔNG bắn khi click bằng chuột, gây ra lỗi
  // "bấm BẮN/joystick không ăn gì" trên những máy đó.
  joyBase.addEventListener("pointerdown", (e) => { joyTouchId = e.pointerId; updateJoy(e); e.preventDefault(); });

  aimPad.addEventListener("pointerdown", (e) => {
    aimTouchId = e.pointerId;
    setAimFromScreen(e.clientX, e.clientY);
    e.preventDefault();
  });

  window.addEventListener("pointermove", (e) => {
    if (e.pointerId === joyTouchId) { updateJoy(e); e.preventDefault(); }
    if (e.pointerId === aimTouchId) { setAimFromScreen(e.clientX, e.clientY); e.preventDefault(); }
  });

  window.addEventListener("pointerup", (e) => {
    if (e.pointerId === joyTouchId) endJoy();
    if (e.pointerId === aimTouchId) aimTouchId = null;
  });
  window.addEventListener("pointercancel", (e) => {
    if (e.pointerId === joyTouchId) endJoy();
    if (e.pointerId === aimTouchId) aimTouchId = null;
  });

  fireBtn.addEventListener("pointerdown", (e) => { fireTouchId = e.pointerId; firingHeld = true; e.preventDefault(); });
  window.addEventListener("pointerup", (e) => { if (e.pointerId === fireTouchId) { firingHeld = false; fireTouchId = null; } });
  window.addEventListener("pointercancel", (e) => { if (e.pointerId === fireTouchId) { firingHeld = false; fireTouchId = null; } });
}

function setAimFromScreen(clientX, clientY) {
  mouseNDC.x = (clientX / window.innerWidth) * 2 - 1;
  mouseNDC.y = -(clientY / window.innerHeight) * 2 + 1;
  updateAimFromMouse();
}

window.addEventListener("touchstart", function enableTouchMode() {
  window.removeEventListener("touchstart", enableTouchMode);
  if (IS_TOUCH) return;
  IS_TOUCH = true;
  setupTouchControls();
}, { passive: true });

// ---------- Va chạm vật cản đơn giản (chỉ cho người chơi của mình) ----------
const PLAYER_R = 0.6;
function resolveObstacles(x, z) {
  for (const o of obstacleMeshes) {
    const hw = o.w / 2 + PLAYER_R, hd = o.d / 2 + PLAYER_R;
    const dx = x - o.x, dz = z - o.z;
    if (Math.abs(dx) < hw && Math.abs(dz) < hd) {
      const overlapX = hw - Math.abs(dx), overlapZ = hd - Math.abs(dz);
      if (overlapX < overlapZ) x += Math.sign(dx || 1) * overlapX;
      else z += Math.sign(dz || 1) * overlapZ;
    }
  }
  return [x, z];
}

// ---------- HUD ----------
function updateHud() {
  hpBar.style.width = Math.max(0, myHp) + "%";
  hpText.textContent = `${Math.max(0, myHp)} / 100`;
  deadBanner.classList.toggle("show", !myAlive);

  const board = net.scoreboard();
  let header = "";
  if (net.mode === "team") {
    const redKills = board.filter((p) => p.team === "red").reduce((s, p) => s + (p.kills || 0), 0);
    const blueKills = board.filter((p) => p.team === "blue").reduce((s, p) => s + (p.kills || 0), 0);
    header = `<div class="row"><span>🔴 Đội Đỏ</span><span>${redKills}</span></div><div class="row"><span>🔵 Đội Xanh</span><span>${blueKills}</span></div><hr class="sep" style="margin:6px 0">`;
  }
  const rows = board.slice(0, 8).map((p) => {
    const name = p.id === net.id ? `${p.name || "Bạn"} (bạn)` : (p.name || "?");
    const tag = net.mode === "team" ? (p.team === "red" ? "🔴 " : "🔵 ") : "";
    return `<div class="row"><span>${tag}${name}</span><span>${p.kills || 0}/${p.deaths || 0}</span></div>`;
  });
  scoreList.innerHTML = header + rows.join("");
}

function pushKillfeed(text) {
  const div = document.createElement("div");
  div.textContent = text;
  killfeed.appendChild(div);
  requestAnimationFrame(() => div.classList.add("show"));
  setTimeout(() => { div.classList.remove("show"); setTimeout(() => div.remove(), 300); }, 3200);
  while (killfeed.children.length > 5) killfeed.removeChild(killfeed.firstChild);
}

let waveBannerTimer = null;
function showWaveBanner(text) {
  waveBanner.textContent = text;
  waveBanner.classList.add("show");
  clearTimeout(waveBannerTimer);
  waveBannerTimer = setTimeout(() => waveBanner.classList.remove("show"), 2800);
}

function nameOf(id) {
  if (id === net.id) return "Bạn";
  if (id === null || id === undefined) return "Quái vật";
  const p = net.players.get(id);
  return p ? p.name : "?";
}

// ---------- Vòng lặp chính ----------
const MOVE_SPEED = 9;
let lastSend = 0;
let lastT = performance.now();

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - lastT) / 1000);
  lastT = now;

  if (!net.onReady) {
    // Chưa vào trận: camera tự xoay quanh đấu trường demo làm nền động cho menu
    const t = now * 0.00012;
    const r = 30;
    camera.position.set(Math.sin(t) * r, 24, Math.cos(t) * r);
    camera.lookAt(0, 0, 0);
  }

  if (net.onReady) {
    if (!IS_TOUCH) updateAimFromMouse();

    if (myAlive) {
      let forward = (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0);
      let strafe = (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) - (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0);
      if (IS_TOUCH && (joyVec.x || joyVec.y)) { forward = -joyVec.y; strafe = joyVec.x; }

      if (forward || strafe) {
        const len = Math.hypot(forward, strafe) || 1;
        const nx = myX + (strafe / len) * MOVE_SPEED * dt;
        const nz = myZ - (forward / len) * MOVE_SPEED * dt;
        const half = net.arenaHalf - PLAYER_R;
        const [cx, cz] = resolveObstacles(
          Math.max(-half, Math.min(half, nx)),
          Math.max(-half, Math.min(half, nz))
        );
        myX = cx; myZ = cz;
      }

      myFacing = Math.atan2(aimWorld.x, aimWorld.y);

      if (firingHeld) net.sendShoot(aimWorld.x, aimWorld.y);
    }

    if (now - lastSend > 60) {
      lastSend = now;
      net.sendPose(myX, myZ, myFacing);
    }

    myMesh.position.set(myX, 0, myZ);
    myMesh.rotation.y = myFacing;
    myMesh.visible = myAlive;

    for (const [id, p] of net.players) {
      let mesh = otherMeshes.get(id);
      if (!mesh) { mesh = buildPlayerMesh(colorForPlayer(p.team)); scene.add(mesh); otherMeshes.set(id, mesh); }
      else if (net.mode === "team") mesh.userData.bodyMat.color.setHex(colorForPlayer(p.team));
      mesh.position.set(p.x, 0, p.z);
      mesh.rotation.y = p.facing || 0;
      mesh.visible = p.alive !== false;
    }
    for (const id of [...otherMeshes.keys()]) {
      if (!net.players.has(id)) { scene.remove(otherMeshes.get(id)); otherMeshes.delete(id); }
    }

    for (const [id, e] of net.enemies) {
      let mesh = enemyMeshes.get(id);
      if (!mesh) { mesh = buildEnemyMesh(); scene.add(mesh); enemyMeshes.set(id, mesh); }
      mesh.position.set(e.x, 0, e.z);
    }
    for (const id of [...enemyMeshes.keys()]) {
      if (!net.enemies.has(id)) { scene.remove(enemyMeshes.get(id)); enemyMeshes.delete(id); }
    }

    camera.position.set(myX + CAM_OFFSET.x, CAM_OFFSET.y, myZ + CAM_OFFSET.z);
    camera.lookAt(myX, 0, myZ);

    for (let i = bulletTracers.length - 1; i >= 0; i--) {
      const tr = bulletTracers[i];
      if (now > tr.until) { scene.remove(tr.line); bulletTracers.splice(i, 1); }
      else tr.mat.opacity = Math.max(0, (tr.until - now) / 110) * 0.9;
    }

    updateHud();
  }

  if (bloomOn) bloom.render(renderer, scene, camera);
  else renderer.render(scene, camera);
}
requestAnimationFrame(frame);

// ---------- Sự kiện mạng ----------
net.onShot = (id, dx, dz) => {
  const src = id === net.id ? { x: myX, z: myZ } : net.players.get(id);
  if (src) spawnTracer(src.x, src.z, dx, dz);
};
net.onKill = (victimId, byId, killerKills, victimDeaths) => {
  pushKillfeed(`💀 ${nameOf(byId)} đã hạ ${nameOf(victimId)}`);
  if (victimId === net.id) myAlive = false;
};
net.onRespawn = (id, x, z, hp) => {
  if (id === net.id) { myX = x; myZ = z; myHp = hp; myAlive = true; }
};
net.onHit = (id, hp) => {
  if (id === net.id) myHp = hp;
};
net.onJoin = (p) => pushKillfeed(`➕ ${p.name} đã vào đấu trường`);
net.onLeave = (id) => pushKillfeed(`➖ ${nameOf(id)} đã rời đi`);
net.onWave = (wave, state, extra) => {
  if (state === "start") showWaveBanner(`🧟 ĐỢT ${wave} BẮT ĐẦU — ${extra.count} quái vật!`);
  else if (state === "cleared") showWaveBanner(`✅ ĐÃ DỌN SẠCH ĐỢT ${wave}! Đợt sau tới sau ${Math.round((extra.nextWaveIn || 0) / 1000)}s`);
};
net.onEnemyDown = () => pushKillfeed("💥 Hạ gục 1 quái vật");

// ---------- Khởi động phiên chơi ----------
async function startSession(connectFn) {
  statusEl.textContent = "Đang kết nối...";
  for (const b of [btnQuick, btnCreate, btnJoin]) b.disabled = true;
  try {
    await connectFn();
    buildObstacles(net.obstacles); // tường/thùng phuy trang trí đã dựng sẵn làm nền menu, không cần dựng lại
    myX = net.me.x; myZ = net.me.z; myHp = net.me.hp; myAlive = net.me.alive; myWeapon = net.me.weapon;
    renderWeaponBar();
    if (net.mode === "team") myMesh.userData.bodyMat.color.setHex(colorForPlayer(net.me.team));
    const modeLabel = net.mode === "survival" ? "Sinh tồn 🧟" : net.mode === "team" ? `Đội ${net.me.team === "red" ? "Đỏ 🔴" : "Xanh 🔵"}` : "PvP ⚔️";
    roomTag.textContent = `Phòng: ${net.code} · ${modeLabel} · ${net.mapName || ""}`;
    menu.style.display = "none";
    statusEl.textContent = "";
  } catch (err) {
    statusEl.textContent = "Lỗi: " + err.message;
  } finally {
    for (const b of [btnQuick, btnCreate, btnJoin]) b.disabled = false;
  }
}

function currentName() {
  return (nameInput.value || "Khách").trim().slice(0, 16) || "Khách";
}

btnQuick.addEventListener("click", () => startSession(() => net.quickPlay(currentName())));
btnCreate.addEventListener("click", () => startSession(() => net.createRoom(currentName(), createMode, mapSelect.value)));
btnJoin.addEventListener("click", () => {
  const code = joinCode.value.trim();
  if (!code) { statusEl.textContent = "Nhập mã phòng trước đã."; return; }
  startSession(() => net.joinRoom(currentName(), code, joinMode));
});
nameInput.addEventListener("keydown", (e) => { if (e.key === "Enter") btnQuick.click(); });

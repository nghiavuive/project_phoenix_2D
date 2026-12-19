import { Net } from "./net.js";

const T = window.THREE;

const canvas = document.getElementById("view");
const menu = document.getElementById("menu");
const statusEl = document.getElementById("status");
const nameInput = document.getElementById("name");
const enterBtn = document.getElementById("enter");
const hpBar = document.getElementById("hp-bar");
const hpText = document.getElementById("hp-text");
const scoreList = document.getElementById("scoreList");
const killfeed = document.getElementById("killfeed");
const deadBanner = document.getElementById("deadBanner");
const touchControls = document.getElementById("touchControls");
const joyBase = document.getElementById("joyBase");
const joyStick = document.getElementById("joyStick");
const aimPad = document.getElementById("aimPad");
const fireBtn = document.getElementById("fireBtn");

const IS_TOUCH = matchMedia("(pointer: coarse)").matches || "ontouchstart" in window;
const net = new Net();

// ---------- Renderer / Scene ----------
const renderer = new T.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
renderer.outputEncoding = T.sRGBEncoding;

const scene = new T.Scene();
scene.background = new T.Color(0x16141c);
scene.fog = new T.Fog(0x16141c, 40, 95);

const camera = new T.PerspectiveCamera(50, 1, 0.1, 300);
const CAM_OFFSET = new T.Vector3(0, 34, 22); // camera nhìn chéo từ trên cao xuống — kiểu 2.5D

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

// ---------- Môi trường ----------
const ground = new T.Mesh(
  new T.PlaneGeometry(200, 200),
  new T.MeshStandardMaterial({ color: 0x2a2e38, roughness: 1 })
);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

scene.add(new T.AmbientLight(0x8899bb, 0.7));
const sun = new T.DirectionalLight(0xffeecc, 0.9);
sun.position.set(20, 50, 10);
scene.add(sun);

const obstacleMeshes = [];
function buildObstacles(list) {
  for (const o of list) {
    const mesh = new T.Mesh(
      new T.BoxGeometry(o.w, 3.4, o.d),
      new T.MeshStandardMaterial({ color: 0x4a4038, roughness: 0.9 })
    );
    mesh.position.set(o.x, 1.7, o.z);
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
  group.add(cylinder);
  const topCap = new T.Mesh(new T.SphereGeometry(0.55, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat);
  topCap.position.y = 1.55;
  group.add(topCap);
  const bottomCap = new T.Mesh(new T.SphereGeometry(0.55, 10, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), mat);
  bottomCap.position.y = 0.55;
  group.add(bottomCap);
  const nose = new T.Mesh(new T.ConeGeometry(0.22, 0.6, 8), new T.MeshStandardMaterial({ color: 0xffffff }));
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 1.05, 0.65);
  group.add(nose);
  return group;
}

const myMesh = buildPlayerMesh(0x3ea6ff);
scene.add(myMesh);

const otherMeshes = new Map(); // id -> group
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
const keys = new Set();
let aimWorld = new T.Vector2(0, -1); // hướng ngắm trên mặt phẳng XZ (chuẩn hoá)

window.addEventListener("keydown", (e) => keys.add(e.code));
window.addEventListener("keyup", (e) => keys.delete(e.code));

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

  joyBase.addEventListener("touchstart", (e) => { joyTouchId = e.changedTouches[0].identifier; updateJoy(e.changedTouches[0]); e.preventDefault(); }, { passive: false });

  aimPad.addEventListener("touchstart", (e) => {
    const t = e.changedTouches[0];
    aimTouchId = t.identifier;
    setAimFromScreen(t.clientX, t.clientY);
    e.preventDefault();
  }, { passive: false });

  window.addEventListener("touchmove", (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === joyTouchId) { updateJoy(t); e.preventDefault(); }
      if (t.identifier === aimTouchId) { setAimFromScreen(t.clientX, t.clientY); e.preventDefault(); }
    }
  }, { passive: false });

  window.addEventListener("touchend", (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === joyTouchId) endJoy();
      if (t.identifier === aimTouchId) aimTouchId = null;
    }
  });

  fireBtn.addEventListener("touchstart", (e) => { firingHeld = true; e.preventDefault(); }, { passive: false });
  fireBtn.addEventListener("touchend", (e) => { firingHeld = false; e.preventDefault(); });
}

function setAimFromScreen(clientX, clientY) {
  mouseNDC.x = (clientX / window.innerWidth) * 2 - 1;
  mouseNDC.y = -(clientY / window.innerHeight) * 2 + 1;
  updateAimFromMouse();
}

if (IS_TOUCH) setupTouchControls();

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

  const rows = net.scoreboard().slice(0, 8).map((p) => {
    const name = p.id === net.id ? `${p.name || "Bạn"} (bạn)` : (p.name || "?");
    return `<div class="row"><span>${name}</span><span>${p.kills || 0}/${p.deaths || 0}</span></div>`;
  });
  scoreList.innerHTML = rows.join("");
}

function pushKillfeed(text) {
  const div = document.createElement("div");
  div.textContent = text;
  killfeed.appendChild(div);
  requestAnimationFrame(() => div.classList.add("show"));
  setTimeout(() => { div.classList.remove("show"); setTimeout(() => div.remove(), 300); }, 3200);
  while (killfeed.children.length > 5) killfeed.removeChild(killfeed.firstChild);
}

function nameOf(id) {
  if (id === net.id) return "Bạn";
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
      if (!mesh) { mesh = buildPlayerMesh(0xff5050); scene.add(mesh); otherMeshes.set(id, mesh); }
      mesh.position.set(p.x, 0, p.z);
      mesh.rotation.y = p.facing || 0;
      mesh.visible = p.alive !== false;
    }
    for (const id of [...otherMeshes.keys()]) {
      if (!net.players.has(id)) { scene.remove(otherMeshes.get(id)); otherMeshes.delete(id); }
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

  renderer.render(scene, camera);
}
requestAnimationFrame(frame);

// ---------- Sự kiện mạng ----------
net.onShot = (id, dx, dz) => {
  const src = id === net.id ? { x: myX, z: myZ } : net.players.get(id);
  if (src) spawnTracer(src.x, src.z, dx, dz);
};
net.onKill = (victimId, byId, killerKills, victimDeaths) => {
  pushKillfeed(`💀 ${nameOf(byId)} đã hạ ${nameOf(victimId)}`);
  if (victimId === net.id) { myAlive = false; }
};
net.onRespawn = (id, x, z, hp) => {
  if (id === net.id) { myX = x; myZ = z; myHp = hp; myAlive = true; }
};
net.onHit = (id, hp) => {
  if (id === net.id) myHp = hp;
};
net.onJoin = (p) => pushKillfeed(`➕ ${p.name} đã vào đấu trường`);
net.onLeave = (id) => pushKillfeed(`➖ ${nameOf(id)} đã rời đi`);

// ---------- Khởi động ----------
enterBtn.addEventListener("click", async () => {
  const name = (nameInput.value || "Khách").trim().slice(0, 16) || "Khách";
  statusEl.textContent = "Đang kết nối...";
  enterBtn.disabled = true;
  try {
    await net.connect(name);
    buildObstacles(net.obstacles);
    myX = net.me.x; myZ = net.me.z; myHp = net.me.hp; myAlive = net.me.alive;
    menu.style.display = "none";
    statusEl.textContent = "";
  } catch (err) {
    statusEl.textContent = "Lỗi: " + err.message;
    enterBtn.disabled = false;
  }
});
nameInput.addEventListener("keydown", (e) => { if (e.key === "Enter") enterBtn.click(); });

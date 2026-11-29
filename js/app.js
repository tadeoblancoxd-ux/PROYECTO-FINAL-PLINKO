import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

// --- Configuración y estado ---
const FILAS = 12;
const MAX_BOLAS = 10;
const MULTIPLIER_COLORS = (m) => {
  if (m >= 10) return "good";
  if (m >= 2) return "mid";
  if (m >= 1) return "bad";
  return "very-bad";
};

const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const state = {
  user: null,
  perfil: null,
  multipliers: [], // índice = casillero
  saldo: 0,        // saldo visible (local)
  serverSaldo: 0,  // último saldo real conocido del servidor
  pendingBalls: 0, // bolas en juego (apuesta descontada, sin liquidar en UI)
  claimRemaining: 0,
  authMode: "login", // 'login' | 'register'
  board: { w: 0, h: 0, pegR: 3, ballR: 5, rowYs: [], pegXs: [], bucketYs: 0 },
  balls: [],
  animating: false,
  leaderboardTimer: null,
  claimTimer: null,
  shop: {
    items: [],
    owned: new Set(),
    equippedFondo: null,
    equippedBola: null,
    fondoStyle: { bg: "#0f212e", bg2: "#132735", pegs: "#4a6275", border: "#213743" },
    bolaStyle: { color: "#f0c040", stroke: "#ffe08a" },
    tab: "fondo",
    loading: false,
  },
};

// --- Referencias al DOM ---
const $ = (id) => document.getElementById(id);
const authView = $("auth-view");
const gameView = $("game-view");
const authForm = $("auth-form");
const authUsername = $("auth-username");
const authPassword = $("auth-password");
const authError = $("auth-error");
const authSubmit = $("auth-submit");
const tabLogin = $("tab-login");
const tabRegister = $("tab-register");
const saldoEl = $("saldo");
const currentUserEl = $("current-user");
const logoutBtn = $("logout-btn");
const claimBtn = $("claim-btn");
const betInput = $("bet-input");
const betHalf = $("bet-half");
const betDouble = $("bet-double");
const betMax = $("bet-max");
const playBtn = $("play-btn");
const gameMsg = $("game-msg");
const historyList = $("history");
const leaderboardBody = $("leaderboard-body");
const multipliersEl = $("multipliers");
const canvas = $("board");
const ctx = canvas.getContext("2d");
const shopBtn = $("shop-btn");
const shopModal = $("shop-modal");
const shopBackdrop = $("shop-backdrop");
const shopClose = $("shop-close");
const shopGrid = $("shop-grid");
const shopMsg = $("shop-msg");
const shopSaldo = $("shop-saldo");
const shopTabFondos = $("shop-tab-fondos");
const shopTabBolas = $("shop-tab-bolas");

// --- Utilidades ---
function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

function formatMoney(n) {
  const num = Number(n);
  return num.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function setGameMsg(text, type = "") {
  gameMsg.textContent = text || "";
  gameMsg.className = "msg" + (type ? " msg-" + type : "");
}

function setAuthError(text) {
  authError.textContent = text || "";
}

function usernameToEmail(username) {
  return `${username.trim().toLowerCase()}@plinko-app.com`;
}

function validarUsuario(username) {
  return /^[a-zA-Z0-9_]{3,16}$/.test(username);
}

function mapAuthError(err) {
  const msg = (err && err.message) || "";
  if (msg.includes("Invalid login credentials")) return "Usuario o contraseña incorrectos.";
  if (msg.includes("User already registered")) return "Ese usuario ya existe.";
  if (msg.includes("Password should be at least")) return "La contraseña es muy corta (mínimo 6 caracteres).";
  if (msg.includes("Unable to validate email")) return "El usuario no es válido.";
  if (msg.includes("Email rate limit exceeded")) return "Demasiados intentos. Probá en un rato.";
  return "Ocurrió un error. Revisá tu conexión e intentá de nuevo.";
}

// --- Vista de auth ---
function setAuthMode(mode) {
  state.authMode = mode;
  const isLogin = mode === "login";
  tabLogin.classList.toggle("active", isLogin);
  tabRegister.classList.toggle("active", !isLogin);
  tabLogin.setAttribute("aria-selected", String(isLogin));
  tabRegister.setAttribute("aria-selected", String(!isLogin));
  authSubmit.textContent = isLogin ? "Entrar" : "Crear cuenta";
  authPassword.autocomplete = isLogin ? "current-password" : "new-password";
  setAuthError("");
}

tabLogin.addEventListener("click", () => setAuthMode("login"));
tabRegister.addEventListener("click", () => setAuthMode("register"));

authForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  setAuthError("");
  const username = authUsername.value.trim();
  const password = authPassword.value;

  if (!validarUsuario(username)) {
    setAuthError("El usuario debe tener entre 3 y 16 caracteres (letras, números y guion bajo).");
    return;
  }
  if (password.length < 6) {
    setAuthError("La contraseña debe tener al menos 6 caracteres.");
    return;
  }

  authSubmit.disabled = true;
  const email = usernameToEmail(username);
  try {
    if (state.authMode === "register") {
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { username } },
      });
      if (error) throw error;
      await initSession();
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      await initSession();
    }
  } catch (err) {
    setAuthError(mapAuthError(err));
  } finally {
    authSubmit.disabled = false;
  }
});

logoutBtn.addEventListener("click", async () => {
  await supabase.auth.signOut();
  state.user = null;
  state.perfil = null;
  state.pendingBalls = 0;
  stopTimers();
  showAuth();
});

// --- Sesión y carga inicial ---
function showAuth() {
  authView.classList.remove("hidden");
  gameView.classList.add("hidden");
}

function showGame() {
  authView.classList.add("hidden");
  gameView.classList.remove("hidden");
}

async function initSession() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) {
    showAuth();
    return;
  }
  state.user = session.user;
  state.pendingBalls = 0;
  showGame();
  await Promise.all([cargarMultiplicadores(), cargarPerfil(), cargarTienda(), syncClaim(), cargarHistorial(), cargarLeaderboard()]);
  currentUserEl.textContent = state.perfil ? state.perfil.username : "";
  aplicarEquipados();
  startTimers();
  resizeBoard();
  draw();
}

async function cargarPerfil() {
  let { data, error } = await supabase
    .from("perfiles")
    .select("username, saldo, fondo_equipado, bola_equipada")
    .eq("id", state.user.id)
    .single();

  // Compatibilidad si todavía no se ejecutó shop.sql
  if (error) {
    const fallback = await supabase
      .from("perfiles")
      .select("username, saldo")
      .eq("id", state.user.id)
      .single();
    data = fallback.data;
    error = fallback.error;
  }

  if (error) {
    setGameMsg("No se pudo cargar tu perfil. Revisá tu conexión.", "error");
    return;
  }
  state.perfil = data;
  const saldoReal = round2(data.saldo);
  state.serverSaldo = saldoReal;
  if (state.pendingBalls === 0) {
    state.saldo = saldoReal;
    actualizarSaldoUI();
  }
  currentUserEl.textContent = data.username;
  state.shop.equippedFondo = data.fondo_equipado || null;
  state.shop.equippedBola = data.bola_equipada || null;
  aplicarEquipados();
}

function actualizarSaldoUI() {
  saldoEl.textContent = formatMoney(state.saldo);
  if (shopSaldo) shopSaldo.textContent = formatMoney(state.saldo);
}

async function cargarMultiplicadores() {
  const { data, error } = await supabase
    .from("multiplicadores")
    .select("casillero, multiplicador")
    .order("casillero");
  if (error || !data || data.length !== 13) {
    state.multipliers = [33, 11, 4, 2, 1.1, 0.6, 0.3, 0.6, 1.1, 2, 4, 11, 33];
  } else {
    state.multipliers = data.map((d) => Number(d.multiplicador));
  }
  renderMultipliers();
}

function renderMultipliers() {
  multipliersEl.innerHTML = "";
  state.multipliers.forEach((m, i) => {
    const div = document.createElement("div");
    div.className = `mult mono ${MULTIPLIER_COLORS(m)}`;
    div.dataset.idx = String(i);
    div.textContent = `${m}x`;
    multipliersEl.appendChild(div);
  });
}

function resaltarCasillero(idx) {
  const prev = multipliersEl.querySelector(".mult.hit");
  if (prev) prev.classList.remove("hit");
  if (idx == null) return;
  const el = multipliersEl.querySelector(`.mult[data-idx="${idx}"]`);
  if (el) {
    el.classList.add("hit");
    setTimeout(() => el.classList.remove("hit"), 900);
  }
}

// --- Bono / reclamar ---
async function syncClaim() {
  const { data, error } = await supabase.rpc("segundos_para_reclamar");
  if (error) {
    state.claimRemaining = 180;
  } else {
    state.claimRemaining = Math.max(0, Number(data) || 0);
  }
  updateClaimUI();
}

function updateClaimUI() {
  if (state.claimRemaining <= 0) {
    claimBtn.disabled = false;
    claimBtn.classList.add("ready");
    claimBtn.textContent = "Reclamar 100";
  } else {
    claimBtn.disabled = true;
    claimBtn.classList.remove("ready");
    const m = Math.floor(state.claimRemaining / 60);
    const s = state.claimRemaining % 60;
    claimBtn.textContent = `Reclamar en ${m}:${String(s).padStart(2, "0")}`;
  }
}

claimBtn.addEventListener("click", async () => {
  if (state.claimRemaining > 0) return;
  claimBtn.disabled = true;
  setGameMsg("");
  try {
    const { data, error } = await supabase.rpc("reclamar_bono");
    if (error) throw error;
    if (data && data.ok) {
      const nuevo = round2(data.saldo_nuevo);
      state.serverSaldo = nuevo;
      state.saldo = round2(state.saldo + 100); // suma al visible (respeta apuestas en curso)
      state.claimRemaining = Number(data.segundos_restantes) || 180;
      actualizarSaldoUI();
      setGameMsg("Sumaste 100 monedas.", "ok");
      cargarLeaderboard();
    } else {
      state.claimRemaining = Number((data && data.segundos_restantes) || 0);
      setGameMsg((data && data.mensaje) || "Todavía no podés reclamar.", "error");
    }
  } catch (err) {
    setGameMsg("No se pudo reclamar el bono. Revisá tu conexión.", "error");
  } finally {
    updateClaimUI();
  }
});

// --- Apuesta y juego ---
betHalf.addEventListener("click", () => {
  const v = Math.max(1, Math.floor(Number(betInput.value || 0) / 2));
  betInput.value = v;
});
betDouble.addEventListener("click", () => {
  const v = Math.max(1, Math.floor(Number(betInput.value || 0) * 2));
  betInput.value = Math.min(v, Math.max(1, Math.floor(state.saldo)));
});
betMax.addEventListener("click", () => {
  betInput.value = Math.max(1, Math.floor(state.saldo));
});

playBtn.addEventListener("click", async () => {
  const apuesta = round2(Number(betInput.value));
  if (!Number.isFinite(apuesta) || apuesta < 1) {
    setGameMsg("La apuesta mínima es 1.", "error");
    return;
  }
  if (state.pendingBalls >= MAX_BOLAS) {
    setGameMsg(`Máximo ${MAX_BOLAS} bolas en pantalla a la vez.`, "error");
    return;
  }
  if (apuesta > state.saldo) {
    setGameMsg("No tenés saldo suficiente para esa apuesta.", "error");
    return;
  }

  // Descuento optimista del saldo visible y reserva de bola
  setGameMsg("");
  state.saldo = round2(state.saldo - apuesta);
  state.pendingBalls += 1;
  actualizarSaldoUI();

  try {
    const { data, error } = await supabase.rpc("jugar_plinko", { p_apuesta: apuesta });
    if (error) throw error;

    state.serverSaldo = round2(data.saldo_nuevo);
    lanzarBola({
      camino: data.camino,
      casillero: Number(data.casillero),
      multiplicador: Number(data.multiplicador),
      ganancia: Number(data.ganancia),
      saldoNuevo: round2(data.saldo_nuevo),
      apuesta: apuesta,
    });
  } catch (err) {
    // Revertir la apuesta y liberar el cupo si el servidor rechazó
    state.saldo = round2(state.saldo + apuesta);
    state.pendingBalls -= 1;
    actualizarSaldoUI();

    const msg = (err && err.message) || "";
    if (msg.includes("Saldo insuficiente")) {
      setGameMsg("Saldo insuficiente.", "error");
    } else if (msg.includes("apuesta mínima") || msg.includes("apuesta minima")) {
      setGameMsg("La apuesta mínima es 1.", "error");
    } else if (msg.includes("No autenticado")) {
      setGameMsg("Tu sesión expiró. Volvé a iniciar sesión.", "error");
    } else {
      setGameMsg("No se pudo jugar. Revisá tu conexión.", "error");
    }
    if (state.pendingBalls === 0) {
      await cargarPerfil();
    }
  }
});

function agregarHistorial(item) {
  const li = document.createElement("li");
  const delta = round2(item.ganancia - item.apuesta);
  const win = delta >= 0;
  li.className = `history-item ${win ? "win" : "lose"}`;
  const signo = delta >= 0 ? "+" : "";
  li.innerHTML = `<span>${item.multiplicador}x</span><span>${signo}${formatMoney(delta)}</span>`;
  historyList.prepend(li);
  while (historyList.children.length > 10) {
    historyList.removeChild(historyList.lastChild);
  }
}

// --- Tablero y animación ---
function resizeBoard() {
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(280, Math.floor(rect.width));
  const h = Math.max(320, Math.floor(rect.width * 1.2));
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  canvas.style.height = h + "px";
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  computeGeometry(w, h);
  draw();
}

function computeGeometry(w, h) {
  const padX = 14;
  const padTop = 20;
  const padBottom = 18;
  const usableW = w - padX * 2;
  const usableH = h - padTop - padBottom;
  const rowSpacing = usableH / (FILAS + 1);
  const colSpacing = usableW / (FILAS + 2); // 14 columnas de clavos en la base
  state.board.w = w;
  state.board.h = h;
  state.board.pegR = Math.max(2.5, Math.min(4, colSpacing * 0.12));
  state.board.ballR = Math.max(4, Math.min(6, colSpacing * 0.22));
  state.board.rowYs = [];
  state.board.pegXs = [];
  state.board.colSpacing = colSpacing;
  state.board.startX = w / 2;
  state.board.startY = padTop - 4;

  for (let r = 0; r < FILAS; r++) {
    const y = padTop + rowSpacing * (r + 1);
    state.board.rowYs.push(y);
    const pegsInRow = r + 3; // 3..14
    const rowWidth = (pegsInRow - 1) * colSpacing;
    const startX = (w - rowWidth) / 2;
    const xs = [];
    for (let p = 0; p < pegsInRow; p++) xs.push(startX + p * colSpacing);
    state.board.pegXs.push(xs);
  }
  // centros de los 13 casilleros (debajo de la última fila de 14 clavos)
  const lastXs = state.board.pegXs[FILAS - 1];
  state.board.bucketXs = [];
  for (let i = 0; i < 13; i++) {
    state.board.bucketXs.push((lastXs[i] + lastXs[i + 1]) / 2);
  }
  state.board.bucketY = padTop + rowSpacing * (FILAS + 0.8);
}

function drawBoardBase() {
  const { w, h } = state.board;
  const f = state.shop.fondoStyle;
  ctx.clearRect(0, 0, w, h);
  // Fondo del tablero (degradado suave)
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, f.bg2 || f.bg);
  grad.addColorStop(1, f.bg);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = f.pegs || "#4a6275";
  for (let r = 0; r < FILAS; r++) {
    const y = state.board.rowYs[r];
    for (const x of state.board.pegXs[r]) {
      ctx.beginPath();
      ctx.arc(x, y, state.board.pegR, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function draw() {
  drawBoardBase();
  for (const b of state.balls) {
    ctx.beginPath();
    ctx.arc(b.x, b.y, state.board.ballR, 0, Math.PI * 2);
    ctx.fillStyle = b.color || state.shop.bolaStyle.color || "#f0c040";
    ctx.fill();
    if (b.stroke) {
      ctx.strokeStyle = b.stroke;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
}

function lanzarBola(info) {
  const startX = state.board.startX;
  const startY = state.board.startY;
  const ball = {
    ...info,
    step: 0,
    t: 0,
    x: startX,
    y: startY,
    currentX: startX,
    color: state.shop.bolaStyle.color || "#f0c040",
    stroke: state.shop.bolaStyle.stroke || null,
    settled: false,
  };
  let cx = startX;
  ball.stepXs = [startX];
  for (let i = 0; i < FILAS; i++) {
    cx += info.camino[i] === "der" ? state.board.colSpacing / 2 : -state.board.colSpacing / 2;
    ball.stepXs.push(cx);
  }
  ball.stepXs[FILAS] = state.board.bucketXs[info.casillero];
  state.balls.push(ball);
  if (!state.animating) {
    state.animating = true;
    requestAnimationFrame(tick);
  }
}

let lastTime = 0;
function tick(ts) {
  if (!lastTime) lastTime = ts;
  const dt = Math.min(0.05, (ts - lastTime) / 1000);
  lastTime = ts;

  const speed = 3.2; // pasos por segundo
  for (const b of state.balls) {
    if (b.settled) continue;
    b.t += dt * speed;
    while (b.t >= 1 && b.step < FILAS) {
      b.t -= 1;
      b.step += 1;
      b.currentX = b.stepXs[b.step];
    }
    if (b.step >= FILAS) {
      const p = Math.min(1, b.t);
      const fromY = state.board.rowYs[FILAS - 1];
      const toY = state.board.bucketY;
      const fromX = b.stepXs[FILAS - 1];
      const toX = b.stepXs[FILAS];
      b.x = fromX + (toX - fromX) * p;
      b.y = fromY + (toY - fromY) * easeIn(p);
      if (p >= 1) {
        b.settled = true;
        onBallSettled(b);
      }
    } else {
      const p = b.t;
      const fromStep = b.step;
      const toStep = b.step + 1;
      const fromY = fromStep === 0 ? state.board.startY : state.board.rowYs[fromStep - 1];
      const toY = state.board.rowYs[toStep - 1];
      const fromX = b.stepXs[fromStep];
      const toX = b.stepXs[toStep];
      b.x = fromX + (toX - fromX) * p;
      b.y = fromY + (toY - fromY) * easeInQuad(p);
    }
  }

  draw();

  state.balls = state.balls.filter((b) => !b.done);
  if (state.balls.length > 0) {
    requestAnimationFrame(tick);
  } else {
    state.animating = false;
    lastTime = 0;
  }
}

function easeInQuad(t) { return t * t; }
function easeIn(t) { return t * t; }

function onBallSettled(b) {
  // La apuesta ya se descontó al jugar: ahora se acredita la ganancia
  state.saldo = round2(state.saldo + b.ganancia);
  state.serverSaldo = b.saldoNuevo;
  actualizarSaldoUI();
  resaltarCasillero(b.casillero);
  agregarHistorial(b);
  cargarLeaderboard();

  state.pendingBalls = Math.max(0, state.pendingBalls - 1);
  setTimeout(() => {
    b.done = true;
    // Al terminar todas las bolas, sincronizar con el saldo real de la base
    if (state.pendingBalls === 0) {
      cargarPerfil();
    }
  }, 350);
}

// --- Historial ---
async function cargarHistorial() {
  const { data, error } = await supabase
    .from("jugadas")
    .select("apuesta, multiplicador, ganancia")
    .eq("user_id", state.user.id)
    .order("creada_en", { ascending: false })
    .limit(10);
  if (error) return;
  historyList.innerHTML = "";
  (data || []).reverse().forEach((j) => agregarHistorial({
    apuesta: Number(j.apuesta),
    multiplicador: Number(j.multiplicador),
    ganancia: Number(j.ganancia),
  }));
}

// --- Leaderboard ---
async function cargarLeaderboard() {
  const { data, error } = await supabase.rpc("obtener_leaderboard");
  if (error) return;
  leaderboardBody.innerHTML = "";
  const miUsuario = state.perfil ? state.perfil.username : null;
  (data || []).forEach((row) => {
    const tr = document.createElement("tr");
    if (row.username === miUsuario) tr.classList.add("me");
    tr.innerHTML = `<td>${row.posicion}</td><td>${escapeHtml(row.username)}</td><td>${formatMoney(row.saldo)}</td>`;
    leaderboardBody.appendChild(tr);
  });
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// --- Timers ---
function startTimers() {
  stopTimers();
  state.claimTimer = setInterval(() => {
    if (state.claimRemaining > 0) {
      state.claimRemaining -= 1;
      updateClaimUI();
    }
  }, 1000);
  state.leaderboardTimer = setInterval(() => {
    if (state.user) cargarLeaderboard();
  }, 15000);
}

function stopTimers() {
  if (state.claimTimer) { clearInterval(state.claimTimer); state.claimTimer = null; }
  if (state.leaderboardTimer) { clearInterval(state.leaderboardTimer); state.leaderboardTimer = null; }
}

// --- Tienda ---
function setShopMsg(text, type = "") {
  shopMsg.textContent = text || "";
  shopMsg.className = "msg" + (type ? " msg-" + type : "");
}

async function cargarTienda() {
  // Carga ítems y compras del usuario
  const [itemsRes, ownedRes] = await Promise.all([
    supabase.from("items").select("id, nombre, tipo, precio, estilo").eq("activo", true).order("precio").order("id"),
    supabase.from("user_items").select("item_id").eq("user_id", state.user.id),
  ]);

  if (itemsRes.error) {
    console.error("Error cargando tienda:", itemsRes.error.message);
    state.shop.items = [];
  } else {
    state.shop.items = itemsRes.data || [];
  }

  state.shop.owned = new Set((ownedRes.data || []).map((r) => Number(r.item_id)));
  // Los ítems gratis deben contar como poseídos aunque falte el registro
  state.shop.items.forEach((it) => { if (Number(it.precio) === 0) state.shop.owned.add(Number(it.id)); });
  aplicarEquipados();
}

function aplicarEquipados() {
  const fondo = state.shop.items.find((i) => Number(i.id) === Number(state.shop.equippedFondo));
  const bola = state.shop.items.find((i) => Number(i.id) === Number(state.shop.equippedBola));
  if (fondo && fondo.estilo) state.shop.fondoStyle = { ...state.shop.fondoStyle, ...fondo.estilo };
  if (bola && bola.estilo) state.shop.bolaStyle = { ...state.shop.bolaStyle, ...bola.estilo };
  // Actualizar borde del canvas para acompañar el fondo
  if (canvas) canvas.style.borderColor = state.shop.fondoStyle.border || "#213743";
  if (state.board.w > 0) draw();
}

function abrirTienda() {
  state.shop.tab = "fondo";
  shopTabFondos.classList.add("active");
  shopTabBolas.classList.remove("active");
  shopTabFondos.setAttribute("aria-selected", "true");
  shopTabBolas.setAttribute("aria-selected", "false");
  setShopMsg("");
  shopSaldo.textContent = formatMoney(state.saldo);
  renderTienda();
  shopModal.classList.remove("hidden");
  shopModal.setAttribute("aria-hidden", "false");
}

function cerrarTienda() {
  shopModal.classList.add("hidden");
  shopModal.setAttribute("aria-hidden", "true");
}

function renderTienda() {
  shopSaldo.textContent = formatMoney(state.saldo);
  shopGrid.innerHTML = "";
  const items = state.shop.items.filter((i) => i.tipo === state.shop.tab);
  items.forEach((item) => {
    const id = Number(item.id);
    const owned = state.shop.owned.has(id);
    const equipped = (item.tipo === "fondo" && Number(state.shop.equippedFondo) === id)
      || (item.tipo === "bola" && Number(state.shop.equippedBola) === id);

    const card = document.createElement("article");
    card.className = "shop-card" + (equipped ? " equipped" : "");

    const preview = document.createElement("div");
    preview.className = "shop-preview";
    if (item.tipo === "fondo") {
      preview.appendChild(crearPreviewFondo(item.estilo || {}));
    } else {
      preview.appendChild(crearPreviewBola(item.estilo || {}));
    }

    const name = document.createElement("div");
    name.className = "shop-name";
    name.textContent = item.nombre;

    const price = document.createElement("div");
    price.className = "shop-price";
    price.textContent = owned ? (equipped ? "Equipado" : "Comprado") : `${formatMoney(item.precio)} monedas`;

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn";
    if (equipped) {
      btn.className += " btn-equipped";
      btn.textContent = "Equipado";
      btn.disabled = true;
    } else if (owned) {
      btn.className += " btn-equip";
      btn.textContent = "Equipar";
      btn.addEventListener("click", () => equiparItem(id, btn));
    } else {
      btn.className += " btn-buy";
      btn.textContent = `Comprar`;
      btn.addEventListener("click", () => comprarItem(id, btn));
    }

    card.append(preview, name, price, btn);
    shopGrid.appendChild(card);
  });
}

function crearPreviewFondo(estilo) {
  const c = document.createElement("canvas");
  c.width = 240;
  c.height = 150;
  const g = c.getContext("2d");
  const grad = g.createLinearGradient(0, 0, 0, c.height);
  grad.addColorStop(0, estilo.bg2 || estilo.bg || "#0f212e");
  grad.addColorStop(1, estilo.bg || "#0f212e");
  g.fillStyle = grad;
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = estilo.pegs || "#4a6275";
  const rows = 4;
  for (let r = 0; r < rows; r++) {
    const y = 30 + r * 28;
    const count = r + 3;
    const spacing = 28;
    const rowW = (count - 1) * spacing;
    const startX = (c.width - rowW) / 2;
    for (let p = 0; p < count; p++) {
      g.beginPath();
      g.arc(startX + p * spacing, y, 3, 0, Math.PI * 2);
      g.fill();
    }
  }
  return c;
}

function crearPreviewBola(estilo) {
  const wrap = document.createElement("div");
  wrap.className = "ball-preview";
  wrap.style.background = "#0f212e";
  const dot = document.createElement("span");
  dot.style.background = estilo.color || "#f0c040";
  dot.style.boxShadow = `inset -4px -4px 0 rgba(0,0,0,0.15), 0 0 0 3px ${estilo.stroke || "transparent"}`;
  wrap.appendChild(dot);
  return wrap;
}

async function comprarItem(itemId, btn) {
  if (state.shop.loading) return;
  const item = state.shop.items.find((i) => Number(i.id) === Number(itemId));
  if (!item) return;
  if (state.saldo < Number(item.precio)) {
    setShopMsg("No te alcanza el saldo para comprar este ítem.", "error");
    return;
  }

  state.shop.loading = true;
  btn.disabled = true;
  setShopMsg("");
  try {
    const { data, error } = await supabase.rpc("comprar_item", { p_item_id: itemId });
    if (error) throw error;
    state.shop.owned.add(Number(itemId));
    state.serverSaldo = round2(data.saldo_nuevo);
    // Restar del visible para respetar apuestas en curso
    state.saldo = round2(state.saldo - Number(item.precio));
    if (state.saldo < 0) state.saldo = 0;
    actualizarSaldoUI();
    setShopMsg(`Compraste "${item.nombre}".`, "ok");
    renderTienda();
  } catch (err) {
    const msg = (err && err.message) || "";
    if (msg.includes("No te alcanza el saldo")) setShopMsg("No te alcanza el saldo para comprar este ítem.", "error");
    else if (msg.includes("Ya tenés este ítem")) { state.shop.owned.add(Number(itemId)); setShopMsg("Ya tenés este ítem.", "error"); renderTienda(); }
    else setShopMsg("No se pudo completar la compra. Revisá tu conexión.", "error");
  } finally {
    state.shop.loading = false;
  }
}

async function equiparItem(itemId, btn) {
  if (state.shop.loading) return;
  const item = state.shop.items.find((i) => Number(i.id) === Number(itemId));
  if (!item) return;

  state.shop.loading = true;
  btn.disabled = true;
  setShopMsg("");
  try {
    const { data, error } = await supabase.rpc("equipar_item", { p_item_id: itemId });
    if (error) throw error;
    if (data.tipo === "fondo") state.shop.equippedFondo = Number(itemId);
    if (data.tipo === "bola") state.shop.equippedBola = Number(itemId);
    aplicarEquipados();
    setShopMsg(`Equipaste "${item.nombre}".`, "ok");
    renderTienda();
  } catch (err) {
    const msg = (err && err.message) || "";
    if (msg.includes("No tenés este ítem")) setShopMsg("Primero tenés que comprar este ítem.", "error");
    else setShopMsg("No se pudo equipar el ítem. Revisá tu conexión.", "error");
  } finally {
    state.shop.loading = false;
  }
}

shopBtn.addEventListener("click", abrirTienda);
shopClose.addEventListener("click", cerrarTienda);
shopBackdrop.addEventListener("click", cerrarTienda);
shopTabFondos.addEventListener("click", () => {
  state.shop.tab = "fondo";
  shopTabFondos.classList.add("active"); shopTabBolas.classList.remove("active");
  shopTabFondos.setAttribute("aria-selected", "true"); shopTabBolas.setAttribute("aria-selected", "false");
  setShopMsg(""); renderTienda();
});
shopTabBolas.addEventListener("click", () => {
  state.shop.tab = "bola";
  shopTabBolas.classList.add("active"); shopTabFondos.classList.remove("active");
  shopTabBolas.setAttribute("aria-selected", "true"); shopTabFondos.setAttribute("aria-selected", "false");
  setShopMsg(""); renderTienda();
});

// --- Eventos globales y arranque ---
window.addEventListener("resize", () => {
  if (!gameView.classList.contains("hidden")) resizeBoard();
});

supabase.auth.onAuthStateChange((_event, session) => {
  if (!session && state.user) {
    state.user = null;
    stopTimers();
    showAuth();
  }
});

(async function main() {
  await initSession();
})();

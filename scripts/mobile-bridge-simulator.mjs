/**
 * Simulador HTTP de la App Móvil (Ovenbird Smart - Bridge)
 * Simula el flujo real:
 *   1. (Opcional) Pide un código en POST /v1/pairing/codes usando las credenciales del .env
 *   2. Vincula un dispositivo virtual en POST /v1/app/pair (o reutiliza sesión con --reuse)
 *   3. Envía telemetría GPS punto por punto a POST /v1/ingest
 *
 * Recorridos disponibles:
 *   - costa  (alias: 1) -> Caminata por la costa de Mar del Plata (Plaza Colón → Torreón → Varese)
 *   - parque (alias: 2) -> Circuito por Parque San Martín y Playa Grande (Mar del Plata)
 *   - quieto (alias: 3) -> Mascota quieta en un punto fijo con drift GPS leve (< 6 m)
 *
 * Uso:
 *   node scripts/mobile-bridge-simulator.mjs costa
 *   node scripts/mobile-bridge-simulator.mjs --route parque --reuse
 *   node scripts/mobile-bridge-simulator.mjs quieto --reuse
 *   PAIRING_CODE=849-210 node scripts/mobile-bridge-simulator.mjs costa
 *   INTERVAL_S=2 node scripts/mobile-bridge-simulator.mjs parque --once
 *   node scripts/mobile-bridge-simulator.mjs --help
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";

try {
  process.loadEnvFile(".env");
} catch {
  // .env opcional si las variables ya vienen en el entorno
}

const SESSION_FILE = path.join(os.tmpdir(), "huella-sim-bridge-session.json");

const BASE_URL = (
  process.env.OVENBIRD_URL ?? "https://iotplatform.ovenbirdconsulting.com.ar"
).replace(/\/$/, "");

const CLIENT_ID = process.env.OVENBIRD_CLIENT_ID;
const CLIENT_SECRET = process.env.OVENBIRD_CLIENT_SECRET;
const DEVICE_UID = process.env.DEVICE_UID ?? "SIM-HUELLA-001";
const DEVICE_NAME = process.env.DEVICE_NAME ?? "Collar Simulado";

// Recorridos disponibles (Mar del Plata)
const ROUTES = {
  costa: {
    name: "Costa (Plaza Colón → Torreón → Varese)",
    stationary: false,
    points: [
      { lat: -38.00550, lon: -57.54260, hdop: 1.1 },
      { lat: -38.00592, lon: -57.54185, hdop: 1.0 },
      { lat: -38.00635, lon: -57.54110, hdop: 1.2 },
      { lat: -38.00680, lon: -57.54032, hdop: 1.1 },
      { lat: -38.00728, lon: -57.53955, hdop: 0.9 },
      { lat: -38.00775, lon: -57.53878, hdop: 1.0 },
      { lat: -38.00825, lon: -57.53802, hdop: 1.3 },
      { lat: -38.00880, lon: -57.53730, hdop: 1.1 },
      { lat: -38.00938, lon: -57.53660, hdop: 1.0 },
      { lat: -38.00998, lon: -57.53595, hdop: 1.2 },
      { lat: -38.01060, lon: -57.53535, hdop: 1.1 },
      { lat: -38.01125, lon: -57.53482, hdop: 0.9 },
      { lat: -38.01192, lon: -57.53438, hdop: 1.0 },
      { lat: -38.01260, lon: -57.53405, hdop: 1.4 },
      { lat: -38.01330, lon: -57.53382, hdop: 1.2 },
      { lat: -38.01402, lon: -57.53370, hdop: 1.0 },
      { lat: -38.01475, lon: -57.53368, hdop: 1.1 },
      { lat: -38.01548, lon: -57.53378, hdop: 1.0 },
      { lat: -38.01620, lon: -57.53398, hdop: 1.2 },
      { lat: -38.01690, lon: -57.53430, hdop: 1.1 },
    ],
  },
  parque: {
    name: "Parque San Martín y Playa Grande (circuito)",
    stationary: false,
    points: [
      { lat: -38.02140, lon: -57.53360, hdop: 1.0 },
      { lat: -38.02210, lon: -57.53320, hdop: 1.1 },
      { lat: -38.02285, lon: -57.53285, hdop: 0.9 },
      { lat: -38.02365, lon: -57.53255, hdop: 1.0 },
      { lat: -38.02445, lon: -57.53230, hdop: 1.2 },
      { lat: -38.02525, lon: -57.53215, hdop: 1.1 },
      { lat: -38.02605, lon: -57.53210, hdop: 1.0 },
      { lat: -38.02685, lon: -57.53225, hdop: 1.3 },
      { lat: -38.02745, lon: -57.53295, hdop: 1.1 },
      { lat: -38.02770, lon: -57.53385, hdop: 1.0 },
      { lat: -38.02740, lon: -57.53475, hdop: 1.2 },
      { lat: -38.02680, lon: -57.53555, hdop: 1.0 },
      { lat: -38.02605, lon: -57.53615, hdop: 0.9 },
      { lat: -38.02520, lon: -57.53645, hdop: 1.1 },
      { lat: -38.02435, lon: -57.53630, hdop: 1.0 },
      { lat: -38.02350, lon: -57.53580, hdop: 1.2 },
      { lat: -38.02265, lon: -57.53510, hdop: 1.1 },
      { lat: -38.02190, lon: -57.53435, hdop: 1.0 },
    ],
  },
  quieto: {
    name: "Mascota quieta (drift GPS ±3-5 m, < 15 m)",
    stationary: true,
    // Offsets en grados respecto del punto ancla (~2 a 5 m de distancia real, siempre < 15 m)
    anchor: { lat: -38.00550, lon: -57.54260 },
    driftOffsets: [
      { dLat: 0.0, dLon: 0.0, hdop: 1.0 },
      { dLat: 0.00002, dLon: 0.00001, hdop: 1.2 },
      { dLat: -0.00001, dLon: 0.00003, hdop: 1.3 },
      { dLat: 0.00003, dLon: -0.00002, hdop: 1.1 },
      { dLat: -0.00002, dLon: -0.00002, hdop: 1.4 },
      { dLat: 0.00001, dLon: 0.00002, hdop: 1.0 },
    ],
  },
};

const ROUTE_ALIASES = {
  "1": "costa",
  ruta1: "costa",
  costa: "costa",
  "2": "parque",
  ruta2: "parque",
  parque: "parque",
  "3": "quieto",
  idle: "quieto",
  quieto: "quieto",
};

function printHelp() {
  console.log(`
Simulador HTTP de la App Móvil (Ovenbird Smart - Bridge)

Uso:
  node scripts/mobile-bridge-simulator.mjs [recorrido] [opciones]

Recorridos disponibles:
  costa   (alias: 1, ruta1)  ${ROUTES.costa.name}
  parque  (alias: 2, ruta2)  ${ROUTES.parque.name}
  quieto  (alias: 3, idle)   ${ROUTES.quieto.name}

Opciones:
  -r, --route <nombre>       Selecciona el recorrido (también env ROUTE)
  -i, --interval <segundos>  Segundos entre puntos (default: 3, también env INTERVAL_S)
  --once                     Recorre los puntos una sola vez y finaliza
  --reuse                    Reutiliza el último dispositivo emparejado (sin re-emparejar)
  --list                     Lista los recorridos disponibles
  -h, --help                 Muestra esta ayuda

Ejemplo para demostrar 2 recorridos separados en vivo:
  1) PAIRING_CODE=123-456 node scripts/mobile-bridge-simulator.mjs costa --once
  2) node scripts/mobile-bridge-simulator.mjs quieto --reuse
     (esperar a que pase TRIP_IDLE_TIMEOUT_S para cerrar el primer recorrido)
  3) node scripts/mobile-bridge-simulator.mjs parque --reuse --once
`);
}

function parseCliArgs(argv) {
  const opts = {
    routeInput: process.env.ROUTE ?? "costa",
    intervalS: Number(process.env.INTERVAL_S ?? 3),
    once: false,
    reuse: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "-h" || arg === "--help" || arg === "--list") {
      opts.help = true;
    } else if (arg === "--once") {
      opts.once = true;
    } else if (arg === "--reuse") {
      opts.reuse = true;
    } else if (arg === "-r" || arg === "--route") {
      opts.routeInput = argv[++i] ?? "";
    } else if (arg.startsWith("--route=")) {
      opts.routeInput = arg.slice("--route=".length);
    } else if (arg === "-i" || arg === "--interval") {
      opts.intervalS = Number(argv[++i]);
    } else if (arg.startsWith("--interval=")) {
      opts.intervalS = Number(arg.slice("--interval=".length));
    } else if (!arg.startsWith("-")) {
      opts.routeInput = arg;
    } else {
      throw new Error(`Opción desconocida: ${arg}. Usá --help para ver las opciones.`);
    }
  }

  if (opts.help) return opts;

  const routeKey = ROUTE_ALIASES[opts.routeInput.trim().toLowerCase()];
  if (!routeKey) {
    throw new Error(
      `Recorrido inválido "${opts.routeInput}". Opciones válidas: costa (1), parque (2), quieto (3).`
    );
  }

  opts.routeKey = routeKey;
  opts.intervalS = Number.isFinite(opts.intervalS)
    ? Math.max(1, opts.intervalS)
    : 3;

  return opts;
}

function loadSavedSession() {
  try {
    if (!fs.existsSync(SESSION_FILE)) return null;
    const raw = fs.readFileSync(SESSION_FILE, "utf8");
    const data = JSON.parse(raw);
    return data?.token ? data : null;
  } catch {
    return null;
  }
}

function saveSession(session) {
  try {
    fs.writeFileSync(SESSION_FILE, JSON.stringify(session, null, 2), "utf8");
  } catch {
    // No bloquear la simulación si /tmp no se puede escribir
  }
}

function buildPointsForRoute(routeKey, savedSession) {
  const route = ROUTES[routeKey];
  if (!route.stationary) {
    return {
      name: route.name,
      stationary: false,
      points: route.points,
    };
  }

  // Si venimos de otro recorrido con --reuse, nos quedamos quietos en el último punto enviado
  const anchor = savedSession?.lastPoint ?? route.anchor;
  const points = route.driftOffsets.map(({ dLat, dLon, hdop }) => ({
    lat: Number((anchor.lat + dLat).toFixed(5)),
    lon: Number((anchor.lon + dLon).toFixed(5)),
    hdop,
  }));

  return {
    name: `${route.name} @ (${anchor.lat}, ${anchor.lon})`,
    stationary: true,
    points,
  };
}

async function postJson(apiPath, body, token) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${BASE_URL}${apiPath}`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });

  const text = await res.text();
  let json;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }

  if (!res.ok) {
    throw new Error(`POST ${apiPath} falló (${res.status}): ${JSON.stringify(json)}`);
  }

  return json;
}

async function getPairingCode() {
  const providedCode = process.env.PAIRING_CODE?.trim();
  if (providedCode) {
    console.log(`1) Usando PAIRING_CODE provisto por entorno: ${providedCode}`);
    return providedCode;
  }

  if (!CLIENT_ID || !CLIENT_SECRET) {
    throw new Error(
      "Pasá PAIRING_CODE=<código>, usá --reuse, o configurá OVENBIRD_CLIENT_ID y OVENBIRD_CLIENT_SECRET en .env"
    );
  }

  console.log("1) Obteniendo Master JWT para generar código de emparejamiento...");
  const auth = await postJson("/v1/auth/token", {
    grantType: "client_credentials",
    clientId: CLIENT_ID,
    clientSecret: CLIENT_SECRET,
  });

  const pairing = await postJson(
    "/v1/pairing/codes",
    { label: "simulador-mobile" },
    auth.accessToken
  );

  console.log(`   Código generado: ${pairing.code} (vence: ${pairing.expiresAt})`);
  return pairing.code;
}

async function resolveBridgeSession(reuse) {
  const saved = loadSavedSession();

  if (process.env.BRIDGE_TOKEN) {
    console.log("Usando BRIDGE_TOKEN provisto por variable de entorno.");
    return {
      token: process.env.BRIDGE_TOKEN,
      deviceId: process.env.DEVICE_ID ?? saved?.deviceId ?? "(desconocido)",
      lastPoint: saved?.lastPoint ?? null,
    };
  }

  if (reuse && !process.env.PAIRING_CODE?.trim()) {
    if (!saved) {
      throw new Error(
        `No hay sesión guardada en ${SESSION_FILE}. Corré primero sin --reuse para emparejar un dispositivo.`
      );
    }
    console.log(`Reutilizando dispositivo emparejado -> deviceId=${saved.deviceId}`);
    return saved;
  }

  const code = await getPairingCode();

  console.log(`2) Emparejando en POST /v1/app/pair (uid=${DEVICE_UID})...`);
  const paired = await postJson("/v1/app/pair", {
    code,
    productId: "ob.lora.unit",
    uid: DEVICE_UID,
    name: DEVICE_NAME,
  });

  const token =
    paired?.bridgeToken ??
    paired?.token ??
    paired?.accessToken ??
    paired?.deviceKey;

  if (!token) {
    throw new Error(
      `No se encontró token de bridge en la respuesta de /v1/app/pair. Claves recibidas: ${Object.keys(paired ?? {}).join(", ")}`
    );
  }

  const session = {
    token,
    deviceId: paired.deviceId,
    uid: DEVICE_UID,
    lastPoint: null,
  };
  saveSession(session);

  console.log(`   Emparejado OK -> deviceId=${paired.deviceId}`);
  console.log("   (Podés pasar --reuse en próximas corridas para reutilizar este mismo collar)");
  return session;
}

async function main() {
  const cli = parseCliArgs(process.argv.slice(2));
  if (cli.help) {
    printHelp();
    return;
  }

  const session = await resolveBridgeSession(cli.reuse);
  const route = buildPointsForRoute(cli.routeKey, cli.reuse ? session : null);

  let seq = Math.floor(Date.now() / 1000);
  let idx = 0;
  let direction = 1;
  let batteryPct = 95;
  let timer = null;

  async function sendNextPoint() {
    const point = route.points[idx];
    seq += 1;

    const report = {
      seq,
      ts: Math.floor(Date.now() / 1000),
      dps: {
        location: {
          lat: point.lat,
          lon: point.lon,
          fix: "3d",
          hdop: point.hdop,
        },
        battery_pct: batteryPct,
        collar_online: true,
        link_rssi_dbm: -68 - Math.floor(Math.random() * 8),
        link_snr_db: 7,
        fw_version: "1.0.0",
      },
    };

    try {
      const res = await postJson("/v1/ingest", { reports: [report] }, session.token);
      saveSession({ ...session, lastPoint: { lat: point.lat, lon: point.lon } });
      const tag = route.stationary ? "QUIETO" : "INGEST";
      console.log(
        `[${tag}] ruta=${cli.routeKey} deviceId=${session.deviceId} punto=${idx + 1}/${route.points.length} seq=${seq} lat=${point.lat} lon=${point.lon} bat=${batteryPct}% ->`,
        JSON.stringify(res)
      );
    } catch (err) {
      console.error("[INGEST ERROR]", err.message);
    }

    if (cli.once && idx === route.points.length - 1) {
      if (timer) clearInterval(timer);
      console.log(`Recorrido "${cli.routeKey}" finalizado (--once).`);
      return;
    }

    if (route.stationary) {
      idx = (idx + 1) % route.points.length;
    } else {
      if (idx === route.points.length - 1) direction = -1;
      else if (idx === 0) direction = 1;
      idx += direction;
    }

    if (seq % 5 === 0 && batteryPct > 20) {
      batteryPct -= 1;
    }
  }

  console.log(`3) Recorrido seleccionado: [${cli.routeKey}] ${route.name}`);
  console.log(
    `   Enviando telemetría a POST /v1/ingest cada ${cli.intervalS}s${cli.once ? " (una sola pasada)" : " (Ctrl+C para detener)"}...`
  );

  await sendNextPoint();
  if (!(cli.once && route.points.length === 1)) {
    timer = setInterval(sendNextPoint, cli.intervalS * 1000);
  }

  process.on("SIGINT", () => {
    if (timer) clearInterval(timer);
    console.log("\nSimulador detenido.");
    process.exit(0);
  });
}

main().catch((err) => {
  console.error("Error fatal:", err.message);
  process.exit(1);
});

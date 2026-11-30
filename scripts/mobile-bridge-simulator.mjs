/**
 * Simulador HTTP de la App Móvil (Ovenbird Smart - Bridge)
 * Simula el flujo real:
 *   1. (Opcional) Pide un código en POST /v1/pairing/codes usando las credenciales del .env
 *   2. Vincula un dispositivo virtual en POST /v1/app/pair
 *   3. Envía una ruta GPS realista punto por punto a POST /v1/ingest
 *
 * Uso:
 *   node scripts/mobile-bridge-simulator.mjs
 *   PAIRING_CODE=849-210 node scripts/mobile-bridge-simulator.mjs
 *   BRIDGE_TOKEN=<token> node scripts/mobile-bridge-simulator.mjs
 *   INTERVAL_S=2 node scripts/mobile-bridge-simulator.mjs
 */

try {
  process.loadEnvFile(".env");
} catch {
  // .env opcional si las variables ya vienen en el entorno
}

const BASE_URL = (
  process.env.OVENBIRD_URL ?? "https://iotplatform.ovenbirdconsulting.com.ar"
).replace(/\/$/, "");

const CLIENT_ID = process.env.OVENBIRD_CLIENT_ID;
const CLIENT_SECRET = process.env.OVENBIRD_CLIENT_SECRET;
const parsedInterval = Number(process.env.INTERVAL_S ?? 3);
const INTERVAL_S = Number.isFinite(parsedInterval)
  ? Math.max(1, parsedInterval)
  : 3;
const DEVICE_UID = process.env.DEVICE_UID ?? "SIM-HUELLA-001";
const DEVICE_NAME = process.env.DEVICE_NAME ?? "Collar Simulado";

// Ruta realista de caminata por la costa de Mar del Plata (~1.4 km: Plaza Colón → Torreón → Varese)
const ROUTE_POINTS = [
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
];

async function postJson(path, body, token) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${BASE_URL}${path}`, {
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
    throw new Error(`POST ${path} falló (${res.status}): ${JSON.stringify(json)}`);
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
      "Pasá PAIRING_CODE=<código> o configurá OVENBIRD_CLIENT_ID y OVENBIRD_CLIENT_SECRET en .env"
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

async function resolveBridgeToken() {
  if (process.env.BRIDGE_TOKEN) {
    console.log("Usando BRIDGE_TOKEN provisto por variable de entorno.");
    return { token: process.env.BRIDGE_TOKEN, deviceId: process.env.DEVICE_ID ?? "(desconocido)" };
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

  console.log(`   Emparejado OK -> deviceId=${paired.deviceId}`);
  console.log("   (Podés reutilizar BRIDGE_TOKEN en próximas corridas para no crear otro dispositivo)");
  return { token, deviceId: paired.deviceId };
}

async function main() {
  const { token, deviceId } = await resolveBridgeToken();

  let seq = Math.floor(Date.now() / 1000);
  let idx = 0;
  let direction = 1; // ida y vuelta por la ruta
  let batteryPct = 95;

  async function sendNextPoint() {
    const point = ROUTE_POINTS[idx];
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
      const res = await postJson("/v1/ingest", { reports: [report] }, token);
      console.log(
        `[INGEST] deviceId=${deviceId} punto=${idx + 1}/${ROUTE_POINTS.length} seq=${seq} lat=${point.lat} lon=${point.lon} bat=${batteryPct}% ->`,
        JSON.stringify(res)
      );
    } catch (err) {
      console.error("[INGEST ERROR]", err.message);
    }

    // Avanzar al siguiente punto (rebota en los extremos para simular ida y vuelta)
    if (idx === ROUTE_POINTS.length - 1) direction = -1;
    else if (idx === 0) direction = 1;
    idx += direction;

    if (seq % 5 === 0 && batteryPct > 20) {
      batteryPct -= 1;
    }
  }

  console.log(
    `3) Enviando telemetría a POST /v1/ingest cada ${INTERVAL_S}s (Ctrl+C para detener)...`
  );
  await sendNextPoint();
  const timer = setInterval(sendNextPoint, INTERVAL_S * 1000);

  process.on("SIGINT", () => {
    clearInterval(timer);
    console.log("\nSimulador detenido.");
    process.exit(0);
  });
}

main().catch((err) => {
  console.error("Error fatal:", err.message);
  process.exit(1);
});

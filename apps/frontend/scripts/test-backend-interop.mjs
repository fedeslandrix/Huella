#!/usr/bin/env node
/**
 * Suite de interoperabilidad para probar CUALQUIER backend del TP (Grupos 1..8)
 * según ESPECIFICACION_INTEROPERABILIDAD_COMPLETA.md (14 rutas comunes)
 * y finalizar emparejando + transmitiendo telemetría con el collar simulado.
 *
 * No requiere OVENBIRD_CLIENT_SECRET: usa el código de emparejamiento emitido
 * por el propio backend bajo prueba y el endpoint público POST /v1/app/pair
 * de Ovenbird Cloud.
 *
 * Uso:
 *   npm run test:backend -- http://localhost:3001/api/v1
 *   npm run test:backend -- --api http://192.168.1.50:3001/api/v1 --sim
 *   npm run test:backend -- --api http://localhost:3001/api/v1 --no-ovenbird
 *
 * Flags:
 *   --api <url>           URL base del backend (con /api/v1). También acepta 1er arg posicional o API_URL.
 *   --ovenbird <url>      URL base de Ovenbird Cloud (default: https://iotplatform.ovenbirdconsulting.com.ar).
 *   --pairing-path <path> Ruta de códigos de emparejamiento (default: /pairing-codes).
 *   --gpx <archivo>       Archivo GPX para la simulación (default: ../emulador recorrido/ruta-mar-del-plata.gpx).
 *   --points <N>          Cantidad de puntos GPS a enviar al final (default: 3).
 *   --interval <seg>      Segundos entre puntos del simulador (default: 1 en test, 4 con --sim).
 *   --sim                 Deja mascota + collar vinculados y transmite la ruta GPX en bucle (Ctrl+C para salir).
 *   --keep                No borra la mascota/collar de prueba al terminar (imprime credenciales para el front).
 *   --save-bridge         Guarda DEVICE_ID y BRIDGE_TOKEN en ../emulador recorrido/.bridge.env.
 *   --no-ovenbird         Omite emparejamiento e ingesta contra Ovenbird Cloud (solo valida endpoints REST puros).
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = path.resolve(__dirname, '..');
const DEFAULT_GPX = path.resolve(
  FRONTEND_DIR,
  '..',
  'emulador recorrido',
  'ruta-mar-del-plata.gpx',
);
const DEFAULT_BRIDGE_ENV = path.resolve(
  FRONTEND_DIR,
  '..',
  'emulador recorrido',
  '.bridge.env',
);

// Ruta de respaldo (costa de Mar del Plata) si no se encuentra el GPX local
const FALLBACK_ROUTE = [
  [-38.0124, -57.5305],
  [-38.0152, -57.5291],
  [-38.0185, -57.5284],
  [-38.0219, -57.5296],
  [-38.0254, -57.5318],
];

function loadEnvFile(filePath) {
  const out = {};
  if (!fs.existsSync(filePath)) return out;
  for (const rawLine of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || !line.includes('=')) continue;
    const idx = line.indexOf('=');
    out[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
  }
  return out;
}

function parseArgs(argv) {
  const envLocal = loadEnvFile(path.join(FRONTEND_DIR, '.env.local'));
  const opts = {
    api:
      process.env.API_URL ||
      process.env.NEXT_PUBLIC_API_URL ||
      envLocal.API_URL ||
      envLocal.NEXT_PUBLIC_API_URL ||
      'http://localhost:3001/api/v1',
    ovenbird:
      process.env.OVENBIRD_URL ||
      process.env.NEXT_PUBLIC_OVENBIRD_URL ||
      envLocal.NEXT_PUBLIC_OVENBIRD_URL ||
      'https://iotplatform.ovenbirdconsulting.com.ar',
    pairingPath:
      process.env.NEXT_PUBLIC_PAIRING_CODES_PATH ||
      envLocal.NEXT_PUBLIC_PAIRING_CODES_PATH ||
      '/pairing-codes',
    gpx: DEFAULT_GPX,
    points: 3,
    interval: null,
    sim: false,
    keep: false,
    saveBridge: false,
    noOvenbird: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--sim' || a === '--loop') opts.sim = true;
    else if (a === '--keep') opts.keep = true;
    else if (a === '--save-bridge') opts.saveBridge = true;
    else if (a === '--no-ovenbird') opts.noOvenbird = true;
    else if (a === '--api' && argv[i + 1]) opts.api = argv[++i];
    else if (a === '--ovenbird' && argv[i + 1]) opts.ovenbird = argv[++i];
    else if (a === '--pairing-path' && argv[i + 1]) opts.pairingPath = argv[++i];
    else if (a === '--gpx' && argv[i + 1]) opts.gpx = argv[++i];
    else if (a === '--points' && argv[i + 1]) opts.points = Number(argv[++i]);
    else if (a === '--interval' && argv[i + 1]) opts.interval = Number(argv[++i]);
    else if (!a.startsWith('-') && a.startsWith('http')) opts.api = a;
  }

  opts.api = opts.api.replace(/\/+$/, '');
  opts.ovenbird = opts.ovenbird.replace(/\/+$/, '');
  if (!opts.pairingPath.startsWith('/')) opts.pairingPath = `/${opts.pairingPath}`;
  if (opts.interval === null || Number.isNaN(opts.interval)) {
    opts.interval = opts.sim ? 4 : 1;
  }
  if (!Number.isFinite(opts.points) || opts.points < 1) opts.points = 3;
  if (opts.sim) opts.keep = true;
  return opts;
}

function parseGpx(filePath) {
  if (!fs.existsSync(filePath)) return FALLBACK_ROUTE;
  const content = fs.readFileSync(filePath, 'utf8');
  const points = [];
  const regex = /<trkpt\s+lat="([^"]+)"\s+lon="([^"]+)"/g;
  let m;
  while ((m = regex.exec(content)) !== null) {
    points.push([Number(m[1]), Number(m[2])]);
  }
  return points.length > 0 ? points : FALLBACK_ROUTE;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function httpJson(url, { method = 'GET', token, body, timeoutMs = 15000 } = {}) {
  const headers = {
    Accept: 'application/json, application/problem+json',
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const text = await res.text();
    let json = null;
    if (text) {
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
    }
    return {
      ok: res.ok,
      status: res.status,
      contentType: res.headers.get('content-type') || '',
      json,
      text,
    };
  } finally {
    clearTimeout(timer);
  }
}

const results = [];
function record(status, name, detail = '') {
  results.push({ status, name, detail });
  const tag =
    status === 'PASS'
      ? '\x1b[32mPASS\x1b[0m'
      : status === 'WARN'
        ? '\x1b[33mWARN\x1b[0m'
        : status === 'SKIP'
          ? '\x1b[36mSKIP\x1b[0m'
          : '\x1b[31mFAIL\x1b[0m';
  console.log(`  [${tag}] ${name}${detail ? ` — ${detail}` : ''}`);
}

function check(cond, name, detailOnPass = '', detailOnFail = '') {
  if (cond) {
    record('PASS', name, detailOnPass);
    return true;
  }
  record('FAIL', name, detailOnFail);
  return false;
}

function checkRfc9457(res, label) {
  if (!res.json || typeof res.json !== 'object') {
    record('WARN', `${label} formato RFC 9457`, 'Respuesta de error no es JSON');
    return;
  }
  const hasCore =
    typeof res.json.status === 'number' &&
    typeof res.json.detail === 'string' &&
    typeof res.json.code === 'string';
  if (!hasCore) {
    record(
      'WARN',
      `${label} formato RFC 9457`,
      `Faltan campos recomendados (status/detail/code): ${JSON.stringify(res.json).slice(0, 120)}`,
    );
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(
      'Uso: npm run test:backend -- [--api http://host:3001/api/v1] [--ovenbird url] [--points 3] [--sim] [--keep] [--save-bridge] [--no-ovenbird]',
    );
    process.exit(0);
  }

  console.log('==================================================================');
  console.log('  TEST DE INTEROPERABILIDAD DE BACKEND + SIMULADOR DE COLLAR');
  console.log('==================================================================');
  console.log(`  Backend  : ${opts.api}`);
  console.log(`  Ovenbird : ${opts.noOvenbird ? '(omitido por --no-ovenbird)' : opts.ovenbird}`);
  console.log(`  Modo sim : ${opts.sim ? `continuo (cada ${opts.interval}s, Ctrl+C para salir)` : `ráfaga (${opts.points} puntos)`}`);
  console.log('==================================================================\n');

  const stamp = Date.now();
  const userA = {
    name: 'Tester Interop A',
    email: `interop.a.${stamp}@test.local`,
    password: `InteropPass!${stamp}`,
  };
  const userB = {
    name: 'Tester Interop B',
    email: `interop.b.${stamp}@test.local`,
    password: `InteropPassB!${stamp}`,
  };

  let tokenA = null;
  let tokenB = null;
  let petId = null;
  let pet2Id = null;
  let pairingCode = null;
  let deviceId = null;
  let bridgeToken = null;
  let announcedVariants = [];

  // 1. GET /capabilities
  try {
    const cap = await httpJson(`${opts.api}/capabilities`);
    if (cap.status === 200 && cap.json && Array.isArray(cap.json.variants)) {
      announcedVariants = cap.json.variants;
      record(
        'PASS',
        'GET /capabilities',
        `apiVersion=${cap.json.apiVersion ?? '?'}, variants=[${announcedVariants.join(', ')}]`,
      );
    } else if (cap.status === 404) {
      record('WARN', 'GET /capabilities', '404 (modo base sin variantes anunciadas)');
    } else {
      record(
        'FAIL',
        'GET /capabilities',
        `HTTP ${cap.status}: ${cap.text.slice(0, 140)}`,
      );
    }
  } catch (err) {
    record(
      'FAIL',
      'Conexión con el backend',
      `No se pudo conectar a ${opts.api}: ${err.message}`,
    );
    printSummary();
    process.exit(1);
  }

  // 2. GET /auth/me sin token -> 401
  const meNoAuth = await httpJson(`${opts.api}/auth/me`);
  if (check(meNoAuth.status === 401, 'GET /auth/me sin token -> 401', '401', `HTTP ${meNoAuth.status}`)) {
    checkRfc9457(meNoAuth, 'GET /auth/me 401');
  }

  // 3. POST /auth/register
  const regA = await httpJson(`${opts.api}/auth/register`, {
    method: 'POST',
    body: userA,
  });
  if (
    check(
      (regA.status === 201 || regA.status === 200) && typeof regA.json?.accessToken === 'string',
      'POST /auth/register (usuario nuevo)',
      `HTTP ${regA.status}, expiresIn=${regA.json?.expiresIn ?? '?'}`,
      `HTTP ${regA.status}: ${regA.text.slice(0, 180)}`,
    )
  ) {
    if (regA.status !== 201) {
      record('WARN', 'POST /auth/register status', 'Se esperaba 201 Created, devolvió 200');
    }
    tokenA = regA.json.accessToken;
  } else {
    printSummary();
    process.exit(1);
  }

  // 4. POST /auth/register duplicado -> 409
  const regDup = await httpJson(`${opts.api}/auth/register`, {
    method: 'POST',
    body: userA,
  });
  if (check(regDup.status === 409, 'POST /auth/register duplicado -> 409', '409', `HTTP ${regDup.status}`)) {
    checkRfc9457(regDup, 'POST /auth/register 409');
  }

  // 5. POST /auth/login credenciales inválidas -> 401
  const loginBad = await httpJson(`${opts.api}/auth/login`, {
    method: 'POST',
    body: { email: userA.email, password: 'WrongPassword999' },
  });
  if (check(loginBad.status === 401, 'POST /auth/login clave incorrecta -> 401', '401', `HTTP ${loginBad.status}`)) {
    checkRfc9457(loginBad, 'POST /auth/login 401');
  }

  // 6. POST /auth/login válido -> 200
  const loginOk = await httpJson(`${opts.api}/auth/login`, {
    method: 'POST',
    body: { email: userA.email, password: userA.password },
  });
  if (
    check(
      (loginOk.status === 200 || loginOk.status === 201) &&
        typeof loginOk.json?.accessToken === 'string',
      'POST /auth/login válido',
      `HTTP ${loginOk.status}`,
      `HTTP ${loginOk.status}: ${loginOk.text.slice(0, 180)}`,
    )
  ) {
    tokenA = loginOk.json.accessToken;
  }

  // 7. GET /auth/me con Bearer -> 200 User
  const meOk = await httpJson(`${opts.api}/auth/me`, { token: tokenA });
  check(
    meOk.status === 200 &&
      typeof meOk.json?.id === 'string' &&
      meOk.json?.email === userA.email,
    'GET /auth/me con Bearer',
    `id=${meOk.json?.id}, name=${meOk.json?.name}`,
    `HTTP ${meOk.status}: ${meOk.text.slice(0, 160)}`,
  );

  // 8. POST /pets
  const createPet = await httpJson(`${opts.api}/pets`, {
    method: 'POST',
    token: tokenA,
    body: {
      name: 'Luna Interop',
      species: 'dog',
      breed: 'Mestizo',
      birthDate: '2022-05-10',
    },
  });
  if (
    check(
      createPet.status === 201 &&
        typeof createPet.json?.id === 'string' &&
        createPet.json?.deviceId === null,
      'POST /pets',
      `petId=${createPet.json?.id}`,
      `HTTP ${createPet.status}: ${createPet.text.slice(0, 180)}`,
    )
  ) {
    petId = createPet.json.id;
  }

  // 9. GET /pets?page=1&limit=20
  const listPets = await httpJson(`${opts.api}/pets?page=1&limit=20`, { token: tokenA });
  const hasPet =
    Array.isArray(listPets.json?.data) &&
    listPets.json.data.some((p) => p.id === petId);
  check(
    listPets.status === 200 &&
      hasPet &&
      typeof listPets.json?.meta?.total === 'number',
    'GET /pets?page=1&limit=20',
    `total=${listPets.json?.meta?.total}`,
    `HTTP ${listPets.status}: ${listPets.text.slice(0, 180)}`,
  );

  // 10. GET /pets/{petId} y 404 en inexistente
  if (petId) {
    const getPet = await httpJson(`${opts.api}/pets/${encodeURIComponent(petId)}`, {
      token: tokenA,
    });
    check(
      getPet.status === 200 && getPet.json?.id === petId,
      'GET /pets/{petId}',
      `name=${getPet.json?.name}`,
      `HTTP ${getPet.status}: ${getPet.text.slice(0, 140)}`,
    );

    const getMissing = await httpJson(`${opts.api}/pets/pet-inexistente-interop-999`, {
      token: tokenA,
    });
    check(
      getMissing.status === 404,
      'GET /pets/{inexistente} -> 404',
      '404',
      `HTTP ${getMissing.status}`,
    );

    // 11. PATCH /pets/{petId}
    const patchPet = await httpJson(`${opts.api}/pets/${encodeURIComponent(petId)}`, {
      method: 'PATCH',
      token: tokenA,
      body: { name: 'Luna Interop Editada' },
    });
    check(
      patchPet.status === 200 && patchPet.json?.name === 'Luna Interop Editada',
      'PATCH /pets/{petId}',
      `name=${patchPet.json?.name}`,
      `HTTP ${patchPet.status}: ${patchPet.text.slice(0, 140)}`,
    );

    // 12. Aislamiento entre usuarios (User B no puede ver mascota de A -> 404)
    const regB = await httpJson(`${opts.api}/auth/register`, {
      method: 'POST',
      body: userB,
    });
    tokenB = regB.json?.accessToken ?? null;
    if (tokenB) {
      const alienPet = await httpJson(`${opts.api}/pets/${encodeURIComponent(petId)}`, {
        token: tokenB,
      });
      check(
        alienPet.status === 404,
        'Aislamiento por usuario: GET mascota ajena -> 404',
        '404 (no filtra existencia)',
        `HTTP ${alienPet.status} (el contrato exige 404, nunca 403 ni 200)`,
      );
    }
  }

  // 13. POST /embed-token sin collares -> 409 NO_LINKED_DEVICES
  const embedBefore = await httpJson(`${opts.api}/embed-token`, {
    method: 'POST',
    token: tokenA,
    body: {},
  });
  check(
    embedBefore.status === 409,
    'POST /embed-token sin collares -> 409',
    `409 (${embedBefore.json?.code ?? 'sin code'})`,
    `HTTP ${embedBefore.status}: ${embedBefore.text.slice(0, 140)}`,
  );

  // 14. POST /pairing-codes
  const pairing = await httpJson(`${opts.api}${opts.pairingPath}`, {
    method: 'POST',
    token: tokenA,
    body: { label: 'Collar Interop Simulado' },
  });
  if (
    check(
      (pairing.status === 201 || pairing.status === 200) &&
        typeof pairing.json?.code === 'string' &&
        pairing.json.code.length > 0,
      `POST ${opts.pairingPath}`,
      `code=${pairing.json?.code}, expiresAt=${pairing.json?.expiresAt ?? '?'}`,
      `HTTP ${pairing.status}: ${pairing.text.slice(0, 180)}`,
    )
  ) {
    pairingCode = pairing.json.code;
  }

  // 15. Emparejar collar simulado en Ovenbird Cloud usando el código del backend
  if (opts.noOvenbird) {
    record('SKIP', 'Emparejamiento en Ovenbird Cloud', 'omitido por --no-ovenbird');
  } else if (!pairingCode) {
    record('SKIP', 'Emparejamiento en Ovenbird Cloud', 'sin pairing code válido');
  } else {
    const uid = `SIMINT${String(stamp).slice(-6)}`;
    try {
      const pairRes = await httpJson(`${opts.ovenbird}/v1/app/pair`, {
        method: 'POST',
        body: {
          code: pairingCode,
          productId: 'ob.lora.unit',
          uid,
          name: `Collar Interop ${String(stamp).slice(-4)}`,
        },
      });
      if (
        check(
          (pairRes.status === 200 || pairRes.status === 201) &&
            typeof pairRes.json?.deviceId === 'string' &&
            typeof pairRes.json?.bridgeToken === 'string',
          'Ovenbird POST /v1/app/pair (collar simulado)',
          `deviceId=${pairRes.json?.deviceId}`,
          `HTTP ${pairRes.status}: ${pairRes.text.slice(0, 180)}`,
        )
      ) {
        deviceId = pairRes.json.deviceId;
        bridgeToken = pairRes.json.bridgeToken;

        if (opts.saveBridge) {
          fs.mkdirSync(path.dirname(DEFAULT_BRIDGE_ENV), { recursive: true });
          fs.writeFileSync(
            DEFAULT_BRIDGE_ENV,
            `DEVICE_ID=${deviceId}\nBRIDGE_TOKEN=${bridgeToken}\n`,
            { mode: 0o600 },
          );
          record('PASS', 'Guardar .bridge.env', DEFAULT_BRIDGE_ENV);
        }
      }
    } catch (err) {
      record(
        'FAIL',
        'Ovenbird POST /v1/app/pair (collar simulado)',
        `Error de red hacia ${opts.ovenbird}: ${err.message}`,
      );
    }
  }

  // 16. GET /devices
  let foundDeviceInBackend = false;
  let lastDevicesRes = null;
  const maxPolls = deviceId ? 3 : 1;
  for (let attempt = 1; attempt <= maxPolls; attempt++) {
    lastDevicesRes = await httpJson(`${opts.api}/devices?page=1&limit=50`, {
      token: tokenA,
    });
    const list = Array.isArray(lastDevicesRes.json?.data)
      ? lastDevicesRes.json.data
      : [];
    if (deviceId && list.some((d) => d.deviceId === deviceId)) {
      foundDeviceInBackend = true;
      break;
    }
    if (attempt < maxPolls) await sleep(1000);
  }

  if (deviceId) {
    check(
      lastDevicesRes?.status === 200 && foundDeviceInBackend,
      'GET /devices muestra el collar recién emparejado',
      `deviceId=${deviceId}`,
      `HTTP ${lastDevicesRes?.status}: no apareció ${deviceId} en data[]`,
    );
  } else {
    check(
      lastDevicesRes?.status === 200 && Array.isArray(lastDevicesRes.json?.data),
      'GET /devices devuelve lista válida',
      `items=${lastDevicesRes?.json?.data?.length ?? 0}`,
      `HTTP ${lastDevicesRes?.status}: ${lastDevicesRes?.text?.slice(0, 140)}`,
    );
  }

  // 17-20. Vincular collar, idempotencia, conflicto 409 y embed-token
  if (petId && deviceId) {
    const link1 = await httpJson(
      `${opts.api}/pets/${encodeURIComponent(petId)}/device`,
      {
        method: 'PUT',
        token: tokenA,
        body: { deviceId },
      },
    );
    check(
      link1.status === 200 && link1.json?.deviceId === deviceId,
      'PUT /pets/{petId}/device (vincular)',
      `deviceId=${deviceId}`,
      `HTTP ${link1.status}: ${link1.text.slice(0, 160)}`,
    );

    const linkIdem = await httpJson(
      `${opts.api}/pets/${encodeURIComponent(petId)}/device`,
      {
        method: 'PUT',
        token: tokenA,
        body: { deviceId },
      },
    );
    check(
      linkIdem.status === 200 && linkIdem.json?.deviceId === deviceId,
      'PUT /pets/{petId}/device (idempotencia)',
      '200',
      `HTTP ${linkIdem.status}`,
    );

    // Conflicto 409 al intentar vincular el mismo collar a otra mascota
    const createPet2 = await httpJson(`${opts.api}/pets`, {
      method: 'POST',
      token: tokenA,
      body: { name: 'Mascota Conflicto', species: 'cat' },
    });
    pet2Id = createPet2.json?.id ?? null;
    if (pet2Id) {
      const linkConflict = await httpJson(
        `${opts.api}/pets/${encodeURIComponent(pet2Id)}/device`,
        {
          method: 'PUT',
          token: tokenA,
          body: { deviceId },
        },
      );
      check(
        linkConflict.status === 409,
        'PUT /pets/{otra}/device con collar ocupado -> 409',
        `409 (${linkConflict.json?.code ?? ''})`,
        `HTTP ${linkConflict.status}`,
      );
      await httpJson(`${opts.api}/pets/${encodeURIComponent(pet2Id)}`, {
        method: 'DELETE',
        token: tokenA,
      });
    }

    // POST /embed-token con collar vinculado
    const embedOk = await httpJson(`${opts.api}/embed-token`, {
      method: 'POST',
      token: tokenA,
      body: { deviceIds: [deviceId], petId, ttlS: 300 },
    });
    check(
      (embedOk.status === 200 || embedOk.status === 201) &&
        typeof embedOk.json?.token === 'string' &&
        embedOk.json.token.length > 0,
      'POST /embed-token con collar vinculado',
      `expiresAt=${embedOk.json?.expiresAt ?? '?'}`,
      `HTTP ${embedOk.status}: ${embedOk.text.slice(0, 160)}`,
    );
  } else {
    record(
      'SKIP',
      'PUT /pets/{petId}/device y POST /embed-token',
      'requieren collar emparejado en Ovenbird',
    );
  }

  // 21. Sondeo opcional de variante history-routes si el backend la anuncia
  if (petId && announcedVariants.includes('history-routes')) {
    const trips = await httpJson(
      `${opts.api}/pets/${encodeURIComponent(petId)}/trips?page=1&limit=10`,
      { token: tokenA },
    );
    check(
      trips.status === 200 && Array.isArray(trips.json?.data),
      'Variante history-routes: GET /pets/{petId}/trips',
      `trips=${trips.json?.data?.length ?? 0}`,
      `HTTP ${trips.status}: ${trips.text.slice(0, 140)}`,
    );

    const stats = await httpJson(
      `${opts.api}/pets/${encodeURIComponent(petId)}/stats?group=day`,
      { token: tokenA },
    );
    check(
      stats.status === 200 && Array.isArray(stats.json?.data),
      'Variante history-routes: GET /pets/{petId}/stats',
      `buckets=${stats.json?.data?.length ?? 0}`,
      `HTTP ${stats.status}: ${stats.text.slice(0, 140)}`,
    );
  }

  // 22. Simulador de collar: transmisión de telemetría GPX a Ovenbird /v1/ingest
  if (bridgeToken && !opts.noOvenbird) {
    const route = parseGpx(opts.gpx);
    console.log(
      `\n--- Simulador de collar (${route.length} puntos GPX cargados) ---`,
    );

    let seq = Math.floor(Date.now() / 1000);
    let battery = 95;
    let ingestOkCount = 0;

    const sendPoint = async (idx) => {
      const [lat, lon] = route[idx % route.length];
      const payload = {
        reports: [
          {
            seq,
            ts: Math.floor(Date.now() / 1000),
            dps: {
              location: { lat, lon, fix: '3d', hdop: 1.1 },
              battery_pct: battery,
              collar_online: true,
              link_rssi_dbm: -68,
              link_snr_db: 9,
            },
          },
        ],
      };
      const res = await httpJson(`${opts.ovenbird}/v1/ingest`, {
        method: 'POST',
        token: bridgeToken,
        body: payload,
      });
      seq += 1;
      if (seq % 5 === 0 && battery > 10) battery -= 1;
      return { res, lat, lon };
    };

    if (opts.sim) {
      console.log('  Sesión de prueba lista para abrir en el Frontend:');
      console.log(`    Email    : ${userA.email}`);
      console.log(`    Password : ${userA.password}`);
      console.log(`    Mascota  : Luna Interop Editada (${petId})`);
      console.log(`    DeviceId : ${deviceId}`);
      console.log('  Transmitiendo ruta GPX en vivo (Ctrl+C para detener)...\n');

      // Primer punto validado para el reporte
      const first = await sendPoint(0);
      check(
        first.res.ok,
        'Simulador POST /v1/ingest (primer punto GPS)',
        `HTTP ${first.res.status} (${first.lat.toFixed(5)}, ${first.lon.toFixed(5)})`,
        `HTTP ${first.res.status}: ${first.res.text.slice(0, 160)}`,
      );
      printSummary();

      let idx = 1;
      process.on('SIGINT', () => {
        console.log('\n[!] Simulación detenida. La mascota y el collar quedaron vinculados.');
        process.exit(hasFailures() ? 1 : 0);
      });

      while (true) {
        await sleep(opts.interval * 1000);
        try {
          const { res, lat, lon } = await sendPoint(idx);
          const step = (idx % route.length) + 1;
          console.log(
            `  [Paso ${String(step).padStart(2, '0')}/${route.length}] Lat=${lat.toFixed(6)} Lon=${lon.toFixed(6)} | Bat=${battery}% | HTTP ${res.status}`,
          );
        } catch (err) {
          console.error(`  [ERROR ingest] ${err.message}`);
        }
        idx += 1;
      }
    } else {
      for (let i = 0; i < opts.points; i++) {
        try {
          const { res, lat, lon } = await sendPoint(i);
          if (res.ok) {
            ingestOkCount += 1;
            console.log(
              `  [Simulador ${i + 1}/${opts.points}] Lat=${lat.toFixed(6)} Lon=${lon.toFixed(6)} | Bat=${battery}% -> HTTP ${res.status}`,
            );
          } else {
            console.log(
              `  [Simulador ${i + 1}/${opts.points}] Error HTTP ${res.status}: ${res.text.slice(0, 120)}`,
            );
          }
        } catch (err) {
          console.log(`  [Simulador ${i + 1}/${opts.points}] Error de red: ${err.message}`);
        }
        if (i < opts.points - 1) await sleep(opts.interval * 1000);
      }

      check(
        ingestOkCount === opts.points,
        `Simulador POST /v1/ingest (${opts.points} puntos GPX)`,
        `${ingestOkCount}/${opts.points} aceptados por Ovenbird`,
        `Solo ${ingestOkCount}/${opts.points} aceptados`,
      );
    }
  } else {
    record('SKIP', 'Simulador POST /v1/ingest', 'sin bridgeToken de Ovenbird');
  }

  // 23-24. Limpieza y verificación de DELETE /pets/{petId}/device y DELETE /pets/{petId}
  if (!opts.keep && petId) {
    if (deviceId) {
      const unlink = await httpJson(
        `${opts.api}/pets/${encodeURIComponent(petId)}/device`,
        { method: 'DELETE', token: tokenA },
      );
      check(
        unlink.status === 204,
        'DELETE /pets/{petId}/device -> 204',
        '204 No Content',
        `HTTP ${unlink.status}: ${unlink.text.slice(0, 140)}`,
      );
    }

    const delPet = await httpJson(
      `${opts.api}/pets/${encodeURIComponent(petId)}`,
      { method: 'DELETE', token: tokenA },
    );
    check(
      delPet.status === 204,
      'DELETE /pets/{petId} -> 204',
      '204 No Content',
      `HTTP ${delPet.status}: ${delPet.text.slice(0, 140)}`,
    );
  } else if (opts.keep) {
    console.log('\n  Datos conservados (--keep):');
    console.log(`    Email    : ${userA.email}`);
    console.log(`    Password : ${userA.password}`);
    console.log(`    PetId    : ${petId}`);
    if (deviceId) console.log(`    DeviceId : ${deviceId}`);
  }

  printSummary();
  process.exit(hasFailures() ? 1 : 0);
}

function hasFailures() {
  return results.some((r) => r.status === 'FAIL');
}

function printSummary() {
  const pass = results.filter((r) => r.status === 'PASS').length;
  const warn = results.filter((r) => r.status === 'WARN').length;
  const fail = results.filter((r) => r.status === 'FAIL').length;
  const skip = results.filter((r) => r.status === 'SKIP').length;
  console.log('\n==================================================================');
  console.log(`  RESUMEN: ${pass} PASS | ${warn} WARN | ${fail} FAIL | ${skip} SKIP`);
  console.log('==================================================================');
}

main().catch((err) => {
  console.error('\nError inesperado en el test de interoperabilidad:', err);
  process.exit(1);
});


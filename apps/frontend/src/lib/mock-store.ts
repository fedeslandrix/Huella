import { DEFAULT_PAGE_LIMIT, DEFAULT_TIMEZONE } from './config';
import type {
  AuthToken,
  CapabilitiesResponse,
  Device,
  EmbedTokenResponse,
  PairingCodeResponse,
  Pet,
  StatsGroup,
  TripDetail,
  TripPoint,
  TripStatItem,
  TripStatsResponse,
  TripSummary,
  User,
} from './types';

interface MockDeviceTelemetry {
  batteryPct: number;
  trail: TripPoint[];
}

interface MockStore {
  user: User;
  pets: Pet[];
  devices: Device[];
  telemetry: Record<string, MockDeviceTelemetry>;
  tripsByPet: Record<string, TripDetail[]>;
  nextPetSeq: number;
  nextDeviceSeq: number;
}

export interface MockHandlerResult {
  status: number;
  body?: unknown;
  contentType?: string;
}

function isoOffsetMinutes(minutesAgo: number): string {
  return new Date(Date.now() - minutesAgo * 60_000).toISOString();
}

function createFakeJwt(subject: string, ttlSeconds: number): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString(
    'base64url',
  );
  const payload = Buffer.from(
    JSON.stringify({
      sub: subject,
      exp: Math.floor(Date.now() / 1000) + ttlSeconds,
      mock: true,
    }),
  ).toString('base64url');
  return `${header}.${payload}.mock-signature`;
}

function createInitialStore(): MockStore {
  const nowIso = new Date().toISOString();

  const lunaTrail: TripPoint[] = [
    { ts: isoOffsetMinutes(24), lat: -38.0068, lon: -57.5452 },
    { ts: isoOffsetMinutes(20), lat: -38.0062, lon: -57.5441 },
    { ts: isoOffsetMinutes(15), lat: -38.0056, lon: -57.5432 },
    { ts: isoOffsetMinutes(10), lat: -38.0051, lon: -57.5424 },
    { ts: isoOffsetMinutes(5), lat: -38.0046, lon: -57.5418 },
    { ts: isoOffsetMinutes(1), lat: -38.0042, lon: -57.5411 },
  ];

  const miloTrail: TripPoint[] = [
    { ts: isoOffsetMinutes(18), lat: -38.0102, lon: -57.5495 },
    { ts: isoOffsetMinutes(12), lat: -38.0098, lon: -57.5488 },
    { ts: isoOffsetMinutes(6), lat: -38.0093, lon: -57.5481 },
    { ts: isoOffsetMinutes(1), lat: -38.0089, lon: -57.5474 },
  ];

  const tripClosed1: TripDetail = {
    id: 'trip_101',
    status: 'closed',
    startedAt: isoOffsetMinutes(60 * 26),
    endedAt: isoOffsetMinutes(60 * 25 + 14),
    durationS: 2760,
    distanceM: 3120,
    points: [
      { ts: isoOffsetMinutes(60 * 26), lat: -38.0055, lon: -57.5426 },
      { ts: isoOffsetMinutes(60 * 25 + 48), lat: -38.0064, lon: -57.5412 },
      { ts: isoOffsetMinutes(60 * 25 + 36), lat: -38.0082, lon: -57.5398 },
      { ts: isoOffsetMinutes(60 * 25 + 24), lat: -38.0096, lon: -57.5387 },
      { ts: isoOffsetMinutes(60 * 25 + 14), lat: -38.0108, lon: -57.5376 },
    ],
  };

  const tripClosed2: TripDetail = {
    id: 'trip_102',
    status: 'closed',
    startedAt: isoOffsetMinutes(60 * 50),
    endedAt: isoOffsetMinutes(60 * 49 + 25),
    durationS: 2100,
    distanceM: 2280,
    points: [
      { ts: isoOffsetMinutes(60 * 50), lat: -38.0048, lon: -57.5448 },
      { ts: isoOffsetMinutes(60 * 49 + 45), lat: -38.0039, lon: -57.5435 },
      { ts: isoOffsetMinutes(60 * 49 + 35), lat: -38.0031, lon: -57.5421 },
      { ts: isoOffsetMinutes(60 * 49 + 25), lat: -38.0024, lon: -57.5409 },
    ],
  };

  const tripOpen: TripDetail = {
    id: 'trip_103',
    status: 'open',
    startedAt: isoOffsetMinutes(24),
    endedAt: null,
    durationS: 1440,
    distanceM: 980,
    points: lunaTrail,
  };

  return {
    user: {
      id: 'usr_mock_1',
      email: 'lucas@mail.com',
      name: 'Lucas (Demo)',
    },
    pets: [
      {
        id: 'pet_1',
        name: 'Luna',
        species: 'dog',
        breed: 'Labrador',
        birthDate: '2021-03-14',
        deviceId: 'dev_9f3a',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      {
        id: 'pet_2',
        name: 'Milo',
        species: 'cat',
        breed: 'Mestizo',
        birthDate: '2022-08-05',
        deviceId: null,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ],
    devices: [
      {
        deviceId: 'dev_9f3a',
        name: 'Unidad LoRa 01',
        productId: 'ob.lora.unit',
        online: true,
        lastSeenAt: isoOffsetMinutes(1),
        petId: 'pet_1',
      },
      {
        deviceId: 'dev_4c2b',
        name: 'Unidad LoRa 02',
        productId: 'ob.lora.unit',
        online: true,
        lastSeenAt: isoOffsetMinutes(2),
        petId: null,
      },
    ],
    telemetry: {
      dev_9f3a: { batteryPct: 84, trail: lunaTrail },
      dev_4c2b: { batteryPct: 91, trail: miloTrail },
    },
    tripsByPet: {
      pet_1: [tripOpen, tripClosed1, tripClosed2],
    },
    nextPetSeq: 3,
    nextDeviceSeq: 3,
  };
}

const globalForMock = globalThis as unknown as {
  __petTrackerMockStore?: MockStore;
};

export function getMockStore(): MockStore {
  if (!globalForMock.__petTrackerMockStore) {
    globalForMock.__petTrackerMockStore = createInitialStore();
  }
  return globalForMock.__petTrackerMockStore;
}

function problem(
  status: number,
  code: string,
  title: string,
  detail: string,
  errors?: Array<{ field: string; message: string }>,
): MockHandlerResult {
  return {
    status,
    contentType: 'application/problem+json',
    body: {
      type: 'about:blank',
      title,
      status,
      detail,
      code,
      ...(errors ? { errors } : {}),
    },
  };
}

function toTripSummary(trip: TripDetail): TripSummary {
  const first = trip.points[0];
  const last = trip.points[trip.points.length - 1];
  return {
    id: trip.id,
    status: trip.status,
    startedAt: trip.startedAt,
    endedAt: trip.endedAt,
    durationS: trip.durationS,
    distanceM: trip.distanceM,
    pointCount: trip.points.length,
    start: first ? { lat: first.lat, lon: first.lon } : null,
    end: last ? { lat: last.lat, lon: last.lon } : null,
  };
}

function toDateKey(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function startOfMondayUtc(date: Date): Date {
  const day = date.getUTCDay(); // 0=dom, 1=lun
  const diff = day === 0 ? -6 : 1 - day;
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + diff),
  );
}

function computeStats(
  trips: TripDetail[],
  group: StatsGroup,
  fromStr: string,
  toStr: string,
  timezone: string,
): TripStatsResponse {
  const fromDate = new Date(`${fromStr}T00:00:00Z`);
  const toDate = new Date(`${toStr}T00:00:00Z`);
  const buckets = new Map<string, TripStatItem>();

  if (!Number.isNaN(fromDate.getTime()) && !Number.isNaN(toDate.getTime()) && fromDate <= toDate) {
    let cursor = group === 'week' ? startOfMondayUtc(fromDate) : new Date(fromDate);
    const stepDays = group === 'week' ? 7 : 1;
    let safety = 0;

    while (cursor <= toDate && safety < 180) {
      const key = toDateKey(cursor);
      buckets.set(key, {
        periodStart: key,
        tripCount: 0,
        distanceM: 0,
        durationS: 0,
      });
      cursor = new Date(cursor.getTime() + stepDays * 24 * 60 * 60 * 1000);
      safety += 1;
    }

    for (const trip of trips) {
      const started = new Date(trip.startedAt);
      if (Number.isNaN(started.getTime())) continue;
      const key =
        group === 'week'
          ? toDateKey(startOfMondayUtc(started))
          : toDateKey(started);
      const bucket = buckets.get(key);
      if (bucket) {
        bucket.tripCount += 1;
        bucket.distanceM += trip.distanceM;
        bucket.durationS += trip.durationS;
      }
    }
  }

  return {
    group,
    timezone,
    data: Array.from(buckets.values()),
  };
}

export function handleMockAuth(
  action: 'login' | 'register',
  payload: unknown,
): MockHandlerResult {
  const store = getMockStore();
  const data = (payload && typeof payload === 'object' ? payload : {}) as Record<
    string,
    unknown
  >;
  const email = typeof data.email === 'string' ? data.email.trim() : '';
  const password = typeof data.password === 'string' ? data.password : '';
  const name = typeof data.name === 'string' ? data.name.trim() : '';

  if (!email || !email.includes('@')) {
    return problem(400, 'VALIDATION_ERROR', 'Bad Request', 'Datos inválidos', [
      { field: 'email', message: 'Formato de correo inválido.' },
    ]);
  }

  if (action === 'register') {
    if (!name) {
      return problem(400, 'VALIDATION_ERROR', 'Bad Request', 'Datos inválidos', [
        { field: 'name', message: 'El nombre es obligatorio.' },
      ]);
    }
    if (password.length < 8) {
      return problem(400, 'VALIDATION_ERROR', 'Bad Request', 'Datos inválidos', [
        {
          field: 'password',
          message: 'La contraseña debe tener al menos 8 caracteres.',
        },
      ]);
    }
    store.user = { id: 'usr_mock_1', email, name };
  } else {
    if (!password) {
      return problem(
        401,
        'INVALID_CREDENTIALS',
        'Unauthorized',
        'Credenciales inválidas.',
      );
    }
    store.user = {
      ...store.user,
      email,
    };
  }

  const token: AuthToken = {
    accessToken: createFakeJwt(store.user.id, 3600),
    tokenType: 'Bearer',
    expiresIn: 3600,
  };

  return {
    status: action === 'register' ? 201 : 200,
    body: token,
  };
}

export function handleMockBff(
  method: string,
  segments: string[],
  searchParams: URLSearchParams,
  body: unknown,
): MockHandlerResult {
  const store = getMockStore();
  const m = method.toUpperCase();

  // GET /auth/me
  if (m === 'GET' && segments.length === 2 && segments[0] === 'auth' && segments[1] === 'me') {
    return { status: 200, body: store.user };
  }

  // GET /capabilities
  if (m === 'GET' && segments.length === 1 && segments[0] === 'capabilities') {
    const caps: CapabilitiesResponse = {
      apiVersion: '1',
      variants: ['history-routes'],
    };
    return { status: 200, body: caps };
  }

  // GET /pets
  if (m === 'GET' && segments.length === 1 && segments[0] === 'pets') {
    const page = Math.max(1, Number(searchParams.get('page')) || 1);
    const limit = Math.min(
      100,
      Math.max(1, Number(searchParams.get('limit')) || DEFAULT_PAGE_LIMIT),
    );
    const start = (page - 1) * limit;
    const data = store.pets.slice(start, start + limit);
    return {
      status: 200,
      body: {
        data,
        meta: { page, limit, total: store.pets.length },
      },
    };
  }

  // POST /pets
  if (m === 'POST' && segments.length === 1 && segments[0] === 'pets') {
    const input = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
    const name = typeof input.name === 'string' ? input.name.trim() : '';
    const species = typeof input.species === 'string' ? input.species : 'dog';

    if (!name) {
      return problem(400, 'VALIDATION_ERROR', 'Bad Request', 'Datos inválidos', [
        { field: 'name', message: 'El nombre es obligatorio.' },
      ]);
    }

    const now = new Date().toISOString();
    const created: Pet = {
      id: `pet_${store.nextPetSeq++}`,
      name,
      species,
      breed: typeof input.breed === 'string' && input.breed.trim() ? input.breed.trim() : null,
      birthDate:
        typeof input.birthDate === 'string' && input.birthDate.trim()
          ? input.birthDate.trim()
          : null,
      deviceId: null,
      createdAt: now,
      updatedAt: now,
    };
    store.pets.unshift(created);
    return { status: 201, body: created };
  }

  // /pets/:petId
  if (segments.length === 2 && segments[0] === 'pets') {
    const petId = segments[1];
    const index = store.pets.findIndex((p) => p.id === petId);
    if (index === -1) {
      return problem(404, 'PET_NOT_FOUND', 'Not Found', 'La mascota no existe.');
    }

    if (m === 'GET') {
      return { status: 200, body: store.pets[index] };
    }

    if (m === 'PATCH') {
      const input = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
      const current = store.pets[index];
      const updated: Pet = {
        ...current,
        name:
          typeof input.name === 'string' && input.name.trim()
            ? input.name.trim()
            : current.name,
        species:
          typeof input.species === 'string' ? input.species : current.species,
        breed:
          input.breed === null
            ? null
            : typeof input.breed === 'string'
              ? input.breed.trim() || null
              : current.breed,
        birthDate:
          input.birthDate === null
            ? null
            : typeof input.birthDate === 'string'
              ? input.birthDate.trim() || null
              : current.birthDate,
        updatedAt: new Date().toISOString(),
      };
      store.pets[index] = updated;
      return { status: 200, body: updated };
    }

    if (m === 'DELETE') {
      const [removed] = store.pets.splice(index, 1);
      if (removed.deviceId) {
        const dev = store.devices.find((d) => d.deviceId === removed.deviceId);
        if (dev) dev.petId = null;
      }
      return { status: 204 };
    }
  }

  // POST /pairing-codes o /pairingcodes
  if (
    m === 'POST' &&
    segments.length === 1 &&
    (segments[0] === 'pairing-codes' || segments[0] === 'pairingcodes')
  ) {
    // Asegurar que exista al menos un dispositivo libre para poder completar la demo
    const hasFree = store.devices.some((d) => d.petId === null);
    if (!hasFree) {
      const seq = store.nextDeviceSeq++;
      const newId = `dev_mock_${seq}`;
      store.devices.push({
        deviceId: newId,
        name: `Unidad LoRa 0${seq}`,
        productId: 'ob.lora.unit',
        online: true,
        lastSeenAt: new Date().toISOString(),
        petId: null,
      });
      store.telemetry[newId] = {
        batteryPct: 88,
        trail: [
          { ts: isoOffsetMinutes(10), lat: -38.0075, lon: -57.5461 },
          { ts: isoOffsetMinutes(5), lat: -38.0071, lon: -57.5453 },
          { ts: isoOffsetMinutes(1), lat: -38.0067, lon: -57.5446 },
        ],
      };
    }

    const code = String(Math.floor(100000 + Math.random() * 900000));
    const response: PairingCodeResponse = {
      code,
      expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
    };
    return { status: 201, body: response };
  }

  // GET /devices
  if (m === 'GET' && segments.length === 1 && segments[0] === 'devices') {
    return {
      status: 200,
      body: {
        data: store.devices,
        meta: { page: 1, limit: 20, total: store.devices.length },
      },
    };
  }

  // PUT / DELETE /pets/:petId/device
  if (segments.length === 3 && segments[0] === 'pets' && segments[2] === 'device') {
    const petId = segments[1];
    const pet = store.pets.find((p) => p.id === petId);
    if (!pet) {
      return problem(404, 'PET_NOT_FOUND', 'Not Found', 'La mascota no existe.');
    }

    if (m === 'PUT') {
      const input = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
      const deviceId = typeof input.deviceId === 'string' ? input.deviceId : '';
      const device = store.devices.find((d) => d.deviceId === deviceId);
      if (!device) {
        return problem(404, 'DEVICE_NOT_FOUND', 'Not Found', 'Dispositivo no encontrado.');
      }
      if (device.petId && device.petId !== pet.id) {
        return problem(
          409,
          'DEVICE_ALREADY_LINKED',
          'Conflict',
          'El dispositivo ya está vinculado a otra mascota.',
        );
      }
      if (pet.deviceId && pet.deviceId !== device.deviceId) {
        return problem(
          409,
          'PET_ALREADY_HAS_DEVICE',
          'Conflict',
          'La mascota ya tiene otro dispositivo vinculado.',
        );
      }

      pet.deviceId = device.deviceId;
      pet.updatedAt = new Date().toISOString();
      device.petId = pet.id;

      // Sembrar un recorrido de ejemplo si la mascota recién vinculada no tenía recorridos
      if (!store.tripsByPet[pet.id]) {
        const trail = store.telemetry[device.deviceId]?.trail ?? [];
        store.tripsByPet[pet.id] = [
          {
            id: `trip_${pet.id}_1`,
            status: 'closed',
            startedAt: isoOffsetMinutes(180),
            endedAt: isoOffsetMinutes(145),
            durationS: 2100,
            distanceM: 1850,
            points: trail.length
              ? trail
              : [
                  { ts: isoOffsetMinutes(180), lat: -38.007, lon: -57.546 },
                  { ts: isoOffsetMinutes(145), lat: -38.005, lon: -57.542 },
                ],
          },
        ];
      }

      return { status: 200, body: pet };
    }

    if (m === 'DELETE') {
      if (pet.deviceId) {
        const dev = store.devices.find((d) => d.deviceId === pet.deviceId);
        if (dev) dev.petId = null;
        pet.deviceId = null;
        pet.updatedAt = new Date().toISOString();
      }
      return { status: 204 };
    }
  }

  // POST /embed-token
  if (m === 'POST' && segments.length === 1 && segments[0] === 'embed-token') {
    const hasLinked = store.pets.some((p) => Boolean(p.deviceId));
    if (!hasLinked) {
      return problem(
        409,
        'NO_LINKED_DEVICES',
        'Conflict',
        'No hay dispositivos vinculados.',
      );
    }
    const res: EmbedTokenResponse = {
      token: createFakeJwt('embed', 900),
      expiresAt: new Date(Date.now() + 15 * 60_000).toISOString(),
    };
    return { status: 200, body: res };
  }

  // GET /pets/:petId/trips
  if (m === 'GET' && segments.length === 3 && segments[0] === 'pets' && segments[2] === 'trips') {
    const petId = segments[1];
    const pet = store.pets.find((p) => p.id === petId);
    if (!pet) {
      return problem(404, 'PET_NOT_FOUND', 'Not Found', 'La mascota no existe.');
    }

    const from = searchParams.get('from');
    const to = searchParams.get('to');
    const page = Math.max(1, Number(searchParams.get('page')) || 1);
    const limit = Math.min(
      100,
      Math.max(1, Number(searchParams.get('limit')) || DEFAULT_PAGE_LIMIT),
    );

    const allTrips = store.tripsByPet[petId] ?? [];
    const filtered = allTrips.filter((trip) => {
      const ts = new Date(trip.startedAt).getTime();
      if (from && ts < new Date(from).getTime()) return false;
      if (to && ts > new Date(to).getTime()) return false;
      return true;
    });

    const start = (page - 1) * limit;
    const pageItems = filtered.slice(start, start + limit).map(toTripSummary);

    return {
      status: 200,
      body: {
        data: pageItems,
        meta: { page, limit, total: filtered.length },
      },
    };
  }

  // GET /pets/:petId/trips/:tripId
  if (
    m === 'GET' &&
    segments.length === 4 &&
    segments[0] === 'pets' &&
    segments[2] === 'trips'
  ) {
    const [, petId, , tripId] = segments;
    const pet = store.pets.find((p) => p.id === petId);
    if (!pet) {
      return problem(404, 'PET_NOT_FOUND', 'Not Found', 'La mascota no existe.');
    }

    const trip = (store.tripsByPet[petId] ?? []).find((t) => t.id === tripId);
    if (!trip) {
      return problem(404, 'TRIP_NOT_FOUND', 'Not Found', 'El recorrido no existe.');
    }

    return { status: 200, body: trip };
  }

  // GET /pets/:petId/stats
  if (m === 'GET' && segments.length === 3 && segments[0] === 'pets' && segments[2] === 'stats') {
    const petId = segments[1];
    const pet = store.pets.find((p) => p.id === petId);
    if (!pet) {
      return problem(404, 'PET_NOT_FOUND', 'Not Found', 'La mascota no existe.');
    }

    const rawGroup = searchParams.get('group') || 'day';
    if (rawGroup !== 'day' && rawGroup !== 'week') {
      return problem(400, 'INVALID_GROUP', 'Bad Request', 'Agrupación inválida.');
    }

    const tz = searchParams.get('tz') || DEFAULT_TIMEZONE;
    const today = toDateKey(new Date());
    const defaultFrom = toDateKey(
      new Date(Date.now() - (rawGroup === 'week' ? 27 : 6) * 24 * 60 * 60 * 1000),
    );
    const from = searchParams.get('from') || defaultFrom;
    const to = searchParams.get('to') || today;

    if (from > to) {
      return problem(400, 'INVALID_RANGE', 'Bad Request', 'Rango de fechas inválido.');
    }

    const trips = store.tripsByPet[petId] ?? [];
    return {
      status: 200,
      body: computeStats(trips, rawGroup, from, to, tz),
    };
  }

  return problem(404, 'NOT_FOUND', 'Not Found', 'Ruta mock no implementada.');
}


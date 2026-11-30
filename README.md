# Huella

Plataforma IoT de seguimiento de mascotas integrada con **Ovenbird IoT Cloud** (collar LoRa con Arduino Nano, unidad puente BLE en ESP32, backend NestJS y portal web Next.js).

Además del núcleo interoperable —gestión de usuarios y mascotas, emparejamiento de dispositivos y mapa en vivo con estado de conexión y batería—, implementa la extensión **`history-routes`** (*Historial y recorridos*): Registro de paseos trazados en mapa con kilómetros y duración, y estadísticas agregadas por día y por semana.

## Arquitectura

```mermaid
flowchart LR
  subgraph COLLAR["Collar (Arduino Nano)"]
    GPS["GPS NMEA -> TinyGPS++"]
    CN["collar_node + IRadio"]
    ACT["Buzzer / LED"]
  end

  subgraph UNIDAD["Unidad puente (ESP32 Wemos D1 R32)"]
    UN["unit_node + IRadio"]
    BB["ble_bridge"]
    GATT["Servidor BLE GATT (ob.lora.unit)"]
  end

  APP["Ovenbird Smart (App móvil)"]
  CLOUD["Ovenbird IoT Cloud"]

  subgraph BACKEND["Backend NestJS (/api/v1)"]
    API["REST API + Swagger + Auth JWT"]
    SSE["OvenbirdEventsService (SSE)"]
    HIST["HistoryService (recorridos y stats)"]
    DB[("PostgreSQL (huella)")]
  end

  subgraph FRONTEND["Frontend Next.js"]
    BFF["BFF (cookie HttpOnly + CSRF + allowlist)"]
    UI["Portal Huella + @ovenbird/react + Leaflet"]
  end

  GPS --> CN --> ACT
  CN <-- "LoRa 433.175 MHz (AA 55, big-endian)" --> UN
  UN --> BB --> GATT
  GATT <-- "BLE GATT v1 (little-endian)" --> APP
  APP -- "HTTPS (/v1/app/pair, /v1/ingest)" --> CLOUD
  CLOUD -- "SSE (@ovenbird/node)" --> SSE --> HIST --> DB
  API <-- "@ovenbird/node" --> CLOUD
  API --> DB
  UI <-- "/api/auth/*, /api/bff/*" --> BFF <-- "HTTP + Bearer JWT" --> API
  UI <-- "@ovenbird/react + embed token" --> CLOUD
```

```text
.
├── apps/backend/        # NestJS 12 (ESM), TypeORM 1.x, @ovenbird/node, Swagger, Jest
├── apps/frontend/       # Next.js 14 (App Router + BFF), @ovenbird/react, Leaflet, Vitest, Playwright
├── firmware/            # PlatformIO: Collar (Nano) + Unidad (ESP32) + tests nativos Unity + Wokwi
├── scripts/             # Simulador HTTP de puente móvil (pairing + ruta GPS)
└── docker-compose.yml   # PostgreSQL por defecto; backend y frontend bajo profile "full"
```

---

## Arranque

**Requisitos:** Node.js 24 LTS, Docker Compose v2 y PlatformIO (para firmware). En el tenant de Ovenbird Cloud debe estar autorizado `http://localhost:3000` en `allowedOrigins`.

### Variables de entorno

- **Raíz (`.env`):** copiar `.env.example` y completar `OVENBIRD_CLIENT_ID`, `OVENBIRD_CLIENT_SECRET` y `JWT_SECRET` (mínimo 32 bytes). Opcionales con defaults: `OVENBIRD_URL`, `JWT_TTL` (`1h`), `PORT` (`3001`), `CORS_ORIGINS` (`*`), `TRIP_IDLE_TIMEOUT_S` (`300`), `TRIP_MIN_MOVE_M` (`15`), `DB_HOST/PORT/USER/PASSWORD/NAME` (`huella`) y `DB_SYNCHRONIZE` (`true`).
- **Frontend (`apps/frontend/.env.local`, solo local sin Docker):** copiar `apps/frontend/.env.example` (`NEXT_PUBLIC_MOCK_MODE=false`, `API_URL=http://localhost:3001/api/v1`, `NEXT_PUBLIC_OVENBIRD_URL`, `NEXT_PUBLIC_PAIRING_CODES_PATH=/pairing-codes`).

### Stack completo con Docker

```bash
cp .env.example .env
docker compose --profile full up -d --build
```

- Web: `http://localhost:3000`
- API REST: `http://localhost:3001/api/v1`
- Swagger UI / OpenAPI: `http://localhost:3001/api/docs` · `http://localhost:3001/api/docs-json`

Para bajar el stack: `docker compose --profile full down` (agregar `-v` para reiniciar PostgreSQL desde cero).

### Desarrollo local (DB en Docker + apps con `npm`)

```bash
npm install
docker compose up -d          # Levanta únicamente PostgreSQL
npm run dev:back              # Backend en :3001 (TypeORM sincroniza tablas)
npm run dev:front             # Frontend en :3000 (admite NEXT_PUBLIC_MOCK_MODE=true)
```

### Simulador sin hardware

Simula envío de datos desde la app móvil Ovenbird Smart hacia la Ovenbird Cloud Platform:

```bash
PAIRING_CODE=<codigo> DEVICE_UID=SIM-HUELLA-001 DEVICE_NAME="Collar Simulado" node scripts/mobile-bridge-simulator.mjs
```

### Firmware y simulación (Wokwi)

```bash
cd firmware
pio test -e native                                       # 17 tests unitarios/integración en PC
pio run -e collar -e unidad_wokwi                        # Compilación simulación (RadioSim UART)
pio run -e collar_lora -e unidad_lora -e unidad_ble_demo # Compilación hardware real (SX1278 + BLE)
pio run -e collar_lora -t upload                         # Flasheo collar (unidad: -e unidad_lora)
```

Simulación local con la extensión **Wokwi for VS Code** (compilar primero `collar` y `unidad_wokwi`):
- **Collar (Arduino Nano):** abrir `firmware/diagram.json` y ejecutar **Wokwi: Start Simulator** (expone UART virtual en `127.0.0.1:4000` vía `firmware/wokwi.toml`). Luego correr `python3 firmware/tools/test_collar_sim.py` y abrir `http://localhost:8050` para ver tramas LoRa/BLE y enviar comandos (`FIND_ME`, `SET_INTERVAL`, `REQUEST_TELEMETRY`).
- **Unidad (ESP32):** abrir `firmware/wokwi_unidad/diagram.json` y ejecutar **Wokwi: Start Simulator** (`firmware/wokwi_unidad/wokwi.toml`); el monitor serie muestra la demo autocontenida de conversión LoRa ↔ BLE.

> En placa real: usar conversión de niveles 5 V → 3,3 V y regulador externo de 3,3 V entre el Nano y el SX1278 Ra-01, y conectar siempre la antena de 433 MHz antes de energizar.

### Tests

```bash
npm test --workspace=backend                             # Jest unit (21 tests)
npm run test:e2e --workspace=backend                     # Supertest E2E (4 suites)
npm test --workspace=frontend                            # Vitest unit (33 tests)
npm run typecheck --workspace=frontend && npm run lint --workspace=frontend
npm run test:e2e --workspace=frontend                    # Playwright E2E
npm run test:interop -- http://localhost:3001/api/v1     # Verificación contrato REST
```

---

## Decisiones de diseño — Sistema base

### Firmware (`firmware/`)

1. **Separación entre lógica y hardware:**  
   Toda la lógica del protocolo y las máquinas de estado (`crc16`, `frame`, `messages`, `stream_framer`, `nmea_route`, `collar_node`, `unit_node`, `ble_bridge`) se concentra en `firmware/lib/protocol/` sin depender de `<Arduino.h>`. Los archivos `main.cpp` quedan reducidos a la integración con el hardware (GPIO, temporización y servidor BLE GATT), lo que permite correr 17 tests unitarios y validar los vectores binarios LoRa y BLE v1 directamente en PC (`pio test -e native`).
2. **Clase abstracta `IRadio`:**  
   Tanto el collar como la unidad utilizan una interfaz `IRadio*`. `RadioSim`, para la simulación en Wokwi, transporta tramas sobre UART a 115200 bps con re-sincronización byte a byte (`StreamFramer` buscando el preámbulo `AA 55`); `RadioLoRa`, cuando se utiliza en placa real, encapsula el transceptor SX1278 Ra-01 y se activa en compilación con `-D USE_RADIO_LORA=1`.
3. **Simulación GPS sobre parser real (`TinyGPS++`):**  
   El collar genera sentencias `$GPGGA` válidas con checksum a partir de una ruta pregrabada (`lib/protocol/nmea_route`) y las procesa con `TinyGPS++`, siguiendo el mismo camino de parseo que un módulo u-blox NEO-6M físico.
4. **Gestión de memoria y energía:**  
   Cero asignación dinámica (`malloc`/`String`) en el núcleo: buffers y colas son estáticos (`FRAME_MAX_LEN`, historial de 4 `SEQ`, cola FIFO de 4 comandos) y se usan temporizadores seguros ante desbordamiento de `millis()`. El collar abre una ventana RX de `500 ms` inmediatamente después de cada transmisión (si recibe un comando, la extiende `500 ms` extra) y apaga el transceptor con `radio->sleep()` el resto del ciclo.
5. **Traducción de protocolos en la unidad ESP32:**  
   Convierte tramas LoRa (big-endian, lat/lon × 10⁶) al perfil BLE `ob.lora.unit` (little-endian, lat/lon × 10⁷), manteniendo un contador `ble_seq`, deduplicación por `SEQ` con reseteo ante el flag `REINICIO=1`, cola de comandos con hasta 3 reintentos + timeout y detección de pérdida de enlace vía `T_offline` con notificación BLE inmediata.
6. **Interoperabilidad binaria:**  
   Descarta TLVs desconocidos sin fallar, responde `ACK_UNSUPPORTED` a opcodes de extensiones no soportadas y permite cambiar el `DEV_ID` objetivo mediante `-D UNIT_DEV_ID`.

### Backend (`apps/backend`)

1. **Entidades separadas por dominio (`User`, `Pet`, `Device`, `PairingWindow`):**  
   Cada módulo agrupa sus propias entidades (`src/<modulo>/entities/`). Separar `Device` de `Pet` (`0..1`) permite crear mascotas sin collar, cambiar dispositivos sin perder datos y desvincularlos automáticamente al borrar una mascota (`ON DELETE SET NULL`).
2. **NestJS 12 (ESM) + `@nestjs/authentication` (`JwtBearerProvider`):**  
   Configurado en modo **fail-closed**: un guard global exige JWT válido en todas las rutas excepto las marcadas con `@Public()` (`/health`, `/capabilities`, `/auth/register`, `/auth/login`). Las contraseñas se hashean con `PasswordHasher` (`crypto.scrypt` OWASP con verificación en tiempo constante), `refreshToken: false` mantiene el backend *stateless* (`JWT_TTL` configurable) y al arrancar se validan *fail-fast* todas las variables de entorno obligatorias.
3. **Ventana de emparejamiento en PostgreSQL (`pairing_windows`):**  
   Como Ovenbird no distingue usuarios finales, al generar un código (`POST /pairing-codes`) se guarda una ventana temporal por usuario en PostgreSQL. `GET /devices` muestra solo los dispositivos del usuario más los libres aparecidos dentro de su ventana activa, que se borra apenas se vincula (`PUT /pets/:petId/device`).
4. **Interoperabilidad REST y errores RFC 9457:**  
   Prefijo global `/api/v1`, `CORS_ORIGINS` configurable, `ValidationPipe({ whitelist: true, forbidNonWhitelisted: false, transform: true })` para ignorar campos extra de otros clientes sin rechazarlos, y `ProblemDetailsFilter` traduciendo `HttpException`, `AuthenticationError` y errores tipados de `@ovenbird/node` a `application/problem+json` sin exponer detalles internos. Ante recursos de otro usuario se responde `404` para evitar enumeración.

### Frontend (`apps/frontend`)

1. **Patrón BFF en Next.js (`/api/auth/*`, `/api/bff/[...path]`):**  
   El JWT nunca toca `localStorage` ni queda accesible desde JavaScript: el BFF lo guarda en una cookie `HttpOnly` (`huella_session`, `SameSite=Lax`, `Secure` bajo HTTPS) e inyecta `Authorization: Bearer` desde el servidor. El proxy aplica una **allowlist estricta** de rutas/métodos y validación **CSRF** por `Origin` resuelto mediante `X-Forwarded-Host` / `Host` y `X-Forwarded-Proto` (compatible con ejecución local, Docker y proxies inversos).
2. **Compatibilidad con el SDK (`React 18.3.1` + `Next.js 14.2` + `leaflet@1.9.4`):**  
   Fijado mediante `overrides` en el monorepo para alinearse con las *peer dependencies* de `@ovenbird/react@1.0.0` y evitar instancias duplicadas de Leaflet.
3. **Mapa y estado en vivo (`@ovenbird/react`):**  
   `OvenbirdProvider`, `DeviceMap` y `useDeviceStatus` (`OnlineBadge`, `BatteryIndicator`) consumen la ubicación y estado en tiempo real directo desde Ovenbird usando un *embed token* de corta duración emitido por el backend.
4. **Estado y formularios (TanStack Query + Formik/Zod):**  
   Todo el estado remoto vive en TanStack Query con invalidación en mutaciones (React Context queda restringido a `ToastContext`). Formik gestiona formularios y Zod centraliza los esquemas de validación en cliente.
5. **Modo desacoplado (`MOCK_MODE`):**  
   `NEXT_PUBLIC_MOCK_MODE=true` permite ejecutar y probar la interfaz completa en memoria sin backend ni nube externa.

---

## Decisiones de diseño — Variantes de historial y recorridos

### Firmware (`firmware/`)

1. **No hay impacto sobre el protocolo binario:**  
   `history-routes` se alimenta solamente de la telemetría estándar del contrato base sin alterar las tramas LoRa ni el perfil BLE v1. Cualquier collar/unidad que cumple el protocolo alimenta el historial de Huella, y el hardware de Huella mantiene compatibilidad total con backends sin historial.

### Backend (`apps/backend/src/history` + `OvenbirdEventsService`)

1. **Persistencia en 2 entidades (`Route` + `LocationPoint`) e idempotencia ante entrega *at-least-once*:**  
   Persistir `Route` con métricas acumuladas (`distanceM`, `durationS`, `pointCount`, `status`, coordenadas de inicio y fin) evita recalcular agregados en listados paginados. `LocationPoint` utiliza índice compuesto `(route_id, ts)` y restricción `UNIQUE (device_id, ts)` (`ON CONFLICT DO NOTHING`) como defensa en profundidad contra duplicados producidos por reconexiones SSE (`Last-Event-ID`), reintentos HTTP del puente móvil, re-notificaciones al reconectar BLE o múltiples réplicas del backend sobre la misma base de datos.

2. **Segmentación por radio mínimo (`TRIP_MIN_MOVE_M`) e inactividad (`TRIP_IDLE_TIMEOUT_S`):**  
   - Cada lectura válida se compara por **Haversine** contra el último punto guardado (ancla), descartando puntos sin fix (`fix === 'none'`), fuera de orden o con *drift* GPS `< TRIP_MIN_MOVE_M` sin sumar metros falsos ni reiniciar el reloj de inactividad.
   - El cierre es *stateless* y *lazy* en PostgreSQL (sin timers en RAM ni cron jobs): si pasan más de `TRIP_IDLE_TIMEOUT_S` sin reportes o sin salir del radio mínimo, el recorrido pasa a `closed` con `endedAt = lastPointAt` (independiente de `device.offline`).
   - Tras el cierre, los reportes dentro de `< TRIP_MIN_MOVE_M` se ignoran para no abrir recorridos vacíos hasta que la mascota vuelva a desplazarse.


### Frontend (`apps/frontend`)

1. **Descubrimiento dinámico por `/capabilities`:**  
   Al iniciar se consulta `GET /api/v1/capabilities`. Las pantallas de **Recorridos** (`/mascotas/[id]/recorridos`, `/recorridos/[tripId]`) y **Estadísticas** (`/estadisticas`) se habilitan únicamente cuando `variants` incluye `"history-routes"`, degradando sin errores al modo base contra backends que no implementen esta extensión.
2. **Mapa histórico separado (`TripMap`):**  
   Reutiliza la única instalación de `leaflet@1.9.4` (cargado dinámicamente solo en cliente) para renderizar la polilínea persistida, marcadores de inicio/fin y `fitBounds`, manteniendo `DeviceMap` exclusivo para tiempo real.
3. **Filtros y zona horaria automática:**  
   El listado de recorridos consulta por defecto los últimos 30 días paginados; las estadísticas envían automáticamente la zona horaria IANA del navegador (con *fallback* a `America/Argentina/Buenos_Aires`) y muestran períodos en cero para mantener continuidad temporal.

---

## Atributos de calidad y requisitos no funcionales

| Dimensión | Técnicas aplicadas |
| :--- | :--- |
| **Robustez y disponibilidad** | Auto-apagado local de `FIND_ME` (máx. 60 s) y pines en estado seguro (`LOW`) al arrancar; memoria estática acotada en firmware; reintento automático de `LoRa.begin()`, re-advertising BLE en desconexión y timeout de comandos sin bloqueo de cola; SSE con reconexión + `Last-Event-ID`; `healthcheck` y `restart: unless-stopped` en Docker; BFF devuelve `503` sin cerrar sesión ante indisponibilidad del backend. |
| **Confiabilidad de datos** | CRC-16/CCITT-FALSE y validación en 7 pasos en firmware; deduplicación por `SEQ` (+ `REINICIO=1`) en unidad y `UNIQUE (device_id, ts)` en PostgreSQL; idempotencia de comandos por `CMD_ID`; detección de desconexión (`T_offline`) y visibilidad de estado/última lectura en el portal; cierre de recorridos por inactividad temporal y radio mínimo (`TRIP_IDLE_TIMEOUT_S`, `TRIP_MIN_MOVE_M`). |
| **Seguridad** | Secretos aislados en `.env` (excluidos de Git y Docker) y nunca expuestos al cliente; JWT en cookie `HttpOnly` + `SameSite=Lax` + CSRF `Origin` + allowlist BFF; guard global fail-closed y hashing `scrypt` (OWASP); aislamiento multi-usuario (`404` sin enumeración, `pairing_windows` en DB, `embed-token` acotado); validación estricta en firmware, DTOs y Zod; identidad propia por dispositivo (`DEV_ID`, MAC BT, `bridgeToken`). |
| **Mantenibilidad y verificabilidad** | Arquitectura modular por dominio en los tres componentes; dependencias externas desacopladas (`IRadio`, `*Repository`, `MOCK_MODE`); configuración externalizada con chequeo *fail-fast*; cobertura automatizada en firmware (17 Unity), backend (21 unit + 4 E2E) y frontend (33 unit + Playwright); errores homogéneos RFC 9457. |
| **Interoperabilidad** | Contrato REST `/api/v1` verificado con pruebas cruzadas; `ValidationPipe` tolerante a campos extra; descubrimiento dinámico por `/capabilities`; cumplimiento de vectores binarios LoRa y BLE v1 con tolerancia a TLVs y opcodes desconocidos. |
| **Eficiencia y observabilidad** | Ventana RX de `500 ms` + `radio->sleep()` en el collar (el MCU mantiene el lazo principal activo y duerme el módulo de radio para priorizar respuesta determinista); intervalo de reporte configurable remotamente; paginación e índices en PostgreSQL; logs estructurados sin secretos y documentación OpenAPI en `/api/docs`. |

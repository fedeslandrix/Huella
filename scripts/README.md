# Simulador de Bridge Móvil (`mobile-bridge-simulator.mjs`)

Simula la app puente **Ovenbird Smart** por HTTP contra Ovenbird IoT Cloud: empareja un collar virtual (`POST /v1/app/pair`) y envía telemetría GPS punto por punto (`POST /v1/ingest`).

## Requisitos

- Node.js 20+ (usa `fetch` y `process.loadEnvFile` nativos).
- Archivo `.env` en la raíz del repo con `OVENBIRD_URL` (y `OVENBIRD_CLIENT_ID` / `OVENBIRD_CLIENT_SECRET` si no pasás `PAIRING_CODE` a mano).

## Recorridos disponibles

| Recorrido | Alias | Descripción |
| --- | --- | --- |
| `costa` *(default)* | `1`, `ruta1` | Caminata por la costa de Mar del Plata (Plaza Colón → Torreón → Varese, 20 puntos, ~1.6 km). |
| `parque` | `2`, `ruta2` | Circuito por Parque San Martín y Playa Grande (18 puntos, ~1.6 km). |
| `quieto` | `3`, `idle` | Mascota quieta con *drift* GPS leve (< 4 m, siempre menor a `TRIP_MIN_MOVE_M=15 m`). Con `--reuse` queda anclada en el último punto enviado. |

## Opciones de línea de comandos

```bash
node scripts/mobile-bridge-simulator.mjs [recorrido] [opciones]
```

| Opción | Descripción |
| --- | --- |
| `-r, --route <nombre>` | Selecciona el recorrido (`costa`, `parque`, `quieto` o `1`/`2`/`3`). También acepta posicional o env `ROUTE`. |
| `-i, --interval <seg>` | Intervalo en segundos entre puntos (default: `3`, también env `INTERVAL_S`). |
| `--once` | Envía el recorrido una sola vez y termina (sin rebotar ida y vuelta). |
| `--reuse` | Reutiliza el último dispositivo emparejado guardado en `/tmp/huella-sim-bridge-session.json` sin crear uno nuevo en Ovenbird. |
| `--list`, `-h`, `--help` | Muestra la ayuda y los recorridos disponibles. |

## Variables de entorno opcionales

| Variable | Default | Uso |
| --- | --- | --- |
| `PAIRING_CODE` | *(auto)* | Código generado desde el portal web o `POST /api/v1/devices/pairing-code`. Si se omite y no se usa `--reuse`, pide uno usando `OVENBIRD_CLIENT_ID`/`OVENBIRD_CLIENT_SECRET`. |
| `DEVICE_UID` | `SIM-HUELLA-001` | UID físico simulado enviado en `POST /v1/app/pair`. |
| `DEVICE_NAME` | `Collar Simulado` | Nombre visible del collar en Ovenbird y en el portal. |
| `BRIDGE_TOKEN` | *(auto)* | Token de un dispositivo ya emparejado (alternativa manual a `--reuse`). |
| `DEVICE_ID` | *(auto)* | UUID del dispositivo para logs cuando se usa `BRIDGE_TOKEN`. |
| `ROUTE` | `costa` | Recorrido por defecto si no se pasa por CLI. |
| `INTERVAL_S` | `3` | Segundos entre puntos. |

## Prueba en caliente: 2 recorridos + cierre por inactividad

> **Tip para demos:** configurá `TRIP_IDLE_TIMEOUT_S=20` en `.env` y reiniciá el backend para que los paseos cierren tras 20 segundos sin movimiento en vez de 5 minutos.

1. **Generar código de emparejamiento** en el portal web (por ejemplo `849-210`).

2. **Emparejar el collar y arrancar el Recorrido #1 (`costa`):**
   ```bash
   PAIRING_CODE=849-210 DEVICE_UID=SIM-DEMO-01 DEVICE_NAME="Collar Demo" \
     node scripts/mobile-bridge-simulator.mjs costa --interval 3
   ```
   Apenas imprime `Emparejado OK -> deviceId=...`, vinculá el collar a tu mascota en el portal. Dejá que entren varios puntos para ver armarse el Recorrido #1 y frená con `Ctrl+C`.

3. **Simular mascota quieta (`quieto`) para cerrar el Recorrido #1 en vivo:**
   ```bash
   node scripts/mobile-bridge-simulator.mjs quieto --reuse --interval 2
   ```
   - Manda puntos con *drift* `< 4 m` alrededor del último punto de `costa` (el backend los descarta por `< 15 m`).
   - Apenas pasa `TRIP_IDLE_TIMEOUT_S`, el siguiente punto de `quieto` **cierra el Recorrido #1** (`status = closed`) **sin abrir ningún paseo vacío**.
   - Frená con `Ctrl+C` cuando confirmes el cierre en el portal.

4. **Arrancar el Recorrido #2 (`parque`) con el mismo collar:**
   ```bash
   node scripts/mobile-bridge-simulator.mjs parque --reuse --interval 2 --once
   ```
   Al detectar desplazamiento `>= 15 m` después del cierre, el backend crea automáticamente el **Recorrido #2**.

## Notas útiles

- **Sesión temporal (`--reuse`):** al emparejar, el script guarda `{ token, deviceId, uid, lastPoint }` en `/tmp/huella-sim-bridge-session.json` (fuera del repositorio). Para empezar limpio con un collar nuevo, corré sin `--reuse` (o pasá un `PAIRING_CODE` nuevo).
- **Dispositivos de prueba en Ovenbird:** usar `--reuse` evita acumular collares duplicados en la nube. Si querés limpiar dispositivos viejos de prueba, podés eliminarlos desde la consola web de Ovenbird.

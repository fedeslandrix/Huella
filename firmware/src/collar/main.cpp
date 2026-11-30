#include <Arduino.h>
#include <TinyGPS++.h>
#include "collar_config.h"
#include "collar_node.h"
#include "nmea_route.h"
#include "radio_sim.h"
#include "radio_lora.h"

#if LOG_ENABLED
#include <SoftwareSerial.h>
static SoftwareSerial g_log_serial(PIN_LOG_RX, PIN_LOG_TX);
#define LOG_PRINT(x)   g_log_serial.print(x)
#define LOG_PRINTLN(x) g_log_serial.println(x)
#else
#define LOG_PRINT(x)   do {} while (0)
#define LOG_PRINTLN(x) do {} while (0)
#endif

#if USE_RADIO_LORA
static RadioLoRa g_radio(PIN_LORA_SS, PIN_LORA_RST, PIN_LORA_DIO0);
#else
static RadioSim g_radio(Serial);
#endif

static TinyGPSPlus g_gps;
static CollarState g_collar;
static size_t g_route_idx = 0;
static uint32_t g_tx_led_until_ms = 0;

// Alimenta a TinyGPS++ con la siguiente sentencia NMEA $GPGGA de la ruta pregrabada
// y vuelca la posicion parseada al estado del collar.
static void advance_simulated_gps() {
  RoutePoint pt = nmea_route_get(g_route_idx++);
  char nmea[84];
  size_t len = nmea_build_gpgga(&pt, nmea, sizeof(nmea));
  for (size_t i = 0; i < len; i++) {
    g_gps.encode(nmea[i]);
  }

  if (g_gps.location.isValid()) {
    int32_t lat_e6 = (int32_t)(g_gps.location.lat() * 1000000.0 +
                               (g_gps.location.lat() >= 0 ? 0.5 : -0.5));
    int32_t lon_e6 = (int32_t)(g_gps.location.lng() * 1000000.0 +
                               (g_gps.location.lng() >= 0 ? 0.5 : -0.5));
    collar_update_gps(&g_collar, GPS_FIX_3D, lat_e6, lon_e6,
                      0, (uint8_t)g_gps.satellites.value(), pt.hdop_x100);
  }
}

// Lee porcentaje de bateria desde ADC si COLLAR_BATTERY_MEASURE=1; si no, reporta 0xFF (desconocida).
static void update_battery_reading() {
#if COLLAR_BATTERY_MEASURE
  // Divisor resistivo 2:1 con referencia 5.0 V: Vbat_mV = raw * 10000 / 1023
  uint32_t raw = (uint32_t)analogRead(PIN_BATTERY_ADC);
  uint32_t mv  = (raw * 10000UL) / 1023UL;
  uint8_t pct;
  if (mv <= 3300UL) {
    pct = 0;
  } else if (mv >= 4200UL) {
    pct = 100;
  } else {
    pct = (uint8_t)(((mv - 3300UL) * 100UL) / 900UL);
  }
  collar_update_battery(&g_collar, pct);
#else
  collar_update_battery(&g_collar, 0xFF);
#endif
}

void setup() {
  pinMode(PIN_BUZZER, OUTPUT);
  pinMode(PIN_LED, OUTPUT);
  digitalWrite(PIN_BUZZER, LOW);
  digitalWrite(PIN_LED, LOW);

#if !USE_RADIO_LORA
  Serial.begin(RADIOSIM_BAUD);
#endif

#if LOG_ENABLED
  g_log_serial.begin(9600);
  LOG_PRINTLN(F("[COLLAR] Inicio Grupo 5 DEV_ID=0x0501"));
#endif

  while (!g_radio.begin()) {
    LOG_PRINTLN(F("[COLLAR] ERROR: fallo inicializacion de radio LoRa, reintentando..."));
    for (int i = 0; i < 5; i++) {
      digitalWrite(PIN_LED, HIGH);
      delay(150);
      digitalWrite(PIN_LED, LOW);
      delay(150);
    }
  }
  LOG_PRINTLN(F("[COLLAR] Radio inicializado OK"));
  collar_init(&g_collar, COLLAR_DEV_ID, COLLAR_DEFAULT_INTERVAL_S,
              COLLAR_ESCUCHA_CONTINUA != 0, millis());
  update_battery_reading();
  advance_simulated_gps();
}

void loop() {
  uint32_t now = millis();

  // Si ya paso el intervalo de reporte, avanzar un punto del recorrido antes de transmitir
  uint32_t interval_ms = (uint32_t)g_collar.report_interval_s * 1000UL;
  if ((uint32_t)(now - g_collar.last_tx_ms) >= interval_ms) {
    update_battery_reading();
    advance_simulated_gps();
  }

  bool sent = collar_tick(&g_collar, &g_radio, now);
  if (sent) {
    g_tx_led_until_ms = now + 120UL;  // Destello corto del LED al transmitir telemetria
    LOG_PRINT(F("[COLLAR] TX seq="));
    LOG_PRINTLN(g_collar.seq - 1);
  }

  // Buzzer activo solo durante FIND_ME; LED activo en FIND_ME o en el destello de TX
  bool tx_blink = ((int32_t)(g_tx_led_until_ms - now) > 0);
  digitalWrite(PIN_BUZZER, g_collar.buzzer_active ? HIGH : LOW);
  digitalWrite(PIN_LED, (g_collar.buzzer_active || tx_blink) ? HIGH : LOW);
}

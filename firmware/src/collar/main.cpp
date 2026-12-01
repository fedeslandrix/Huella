#include <Arduino.h>
#include <TinyGPS++.h>
#include "collar_config.h"
#include "collar_node.h"
#if !USE_REAL_GPS
#include "nmea_route.h"
#endif
#include "radio_sim.h"
#include "radio_lora.h"

#if LOG_ENABLED || (USE_REAL_GPS && !GPS_USE_HW_SERIAL)
#include <SoftwareSerial.h>
#endif

#if LOG_ENABLED
static SoftwareSerial g_log_serial(PIN_LOG_RX, PIN_LOG_TX);
#define LOG_PRINT(x)   g_log_serial.print(x)
#define LOG_PRINTLN(x) g_log_serial.println(x)
#else
#define LOG_PRINT(x)   do {} while (0)
#define LOG_PRINTLN(x) do {} while (0)
#endif

#if USE_REAL_GPS
#if GPS_USE_HW_SERIAL
#if !USE_RADIO_LORA
#error "GPS_USE_HW_SERIAL=1 requiere USE_RADIO_LORA=1 (Serial esta ocupado por RadioSim)"
#endif
static HardwareSerial& g_gps_serial = Serial;
#else
static SoftwareSerial g_gps_serial(PIN_GPS_RX, PIN_GPS_TX);
#endif
#endif

#if USE_RADIO_LORA
static RadioLoRa g_radio(PIN_LORA_SS, PIN_LORA_RST, PIN_LORA_DIO0);
#else
static RadioSim g_radio(Serial);
#endif

static TinyGPSPlus g_gps;
static CollarState g_collar;
#if !USE_REAL_GPS
static size_t g_route_idx = 0;
#endif
static uint32_t g_tx_led_until_ms = 0;
static bool g_buzzer_was_active = false;

#if USE_REAL_GPS
// Drena los bytes NMEA que llegan del modulo GPS fisico (ej. NEO-6M) hacia TinyGPS++.
static void poll_real_gps() {
  while (g_gps_serial.available() > 0) {
    g_gps.encode((char)g_gps_serial.read());
  }
}

// Vuelca el ultimo estado parseado de TinyGPS++ al estado del collar.
static void sync_real_gps_to_collar() {
  uint8_t sats = g_gps.satellites.isValid() ? (uint8_t)g_gps.satellites.value() : 0;
  uint16_t hdop_x100 = 0xFFFF;
  if (g_gps.hdop.isValid()) {
    int32_t raw_hdop = g_gps.hdop.value();
    if (raw_hdop >= 0 && raw_hdop <= 65534L) {
      hdop_x100 = (uint16_t)raw_hdop;
    }
  }

  if (g_gps.location.isValid()) {
    int32_t lat_e6 = (int32_t)(g_gps.location.lat() * 1000000.0 +
                               (g_gps.location.lat() >= 0 ? 0.5 : -0.5));
    int32_t lon_e6 = (int32_t)(g_gps.location.lng() * 1000000.0 +
                               (g_gps.location.lng() >= 0 ? 0.5 : -0.5));
    uint32_t age_s = g_gps.location.age() / 1000UL;
    uint16_t fix_age_s = (age_s > 65534UL) ? 65534U : (uint16_t)age_s;
    GpsFixType fix = (g_gps.altitude.isValid() || sats >= 4) ? GPS_FIX_3D : GPS_FIX_2D;
    collar_update_gps(&g_collar, fix, lat_e6, lon_e6, fix_age_s, sats, hdop_x100);
  } else {
    collar_update_gps(&g_collar, GPS_FIX_NONE, 0, 0, 0xFFFF, sats, hdop_x100);
  }
}
#else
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
#endif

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

#if USE_REAL_GPS
  g_gps_serial.begin(GPS_BAUD);
  LOG_PRINTLN(F("[COLLAR] GPS fisico habilitado (UART NMEA)"));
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
#if USE_REAL_GPS
  sync_real_gps_to_collar();
#else
  advance_simulated_gps();
#endif
}

void loop() {
  uint32_t now = millis();

#if USE_REAL_GPS
  poll_real_gps();
#endif

  // Si ya paso el intervalo de reporte (o hay pedido inmediato), actualizar sensores antes de transmitir
  uint32_t interval_ms = (uint32_t)g_collar.report_interval_s * 1000UL;
  if ((uint32_t)(now - g_collar.last_tx_ms) >= interval_ms || g_collar.force_immediate_tx) {
    update_battery_reading();
#if USE_REAL_GPS
    sync_real_gps_to_collar();
#else
    advance_simulated_gps();
#endif
  }

  bool sent = collar_tick(&g_collar, &g_radio, now);
  if (sent) {
    g_tx_led_until_ms = now + 120UL;  // Destello corto del LED al transmitir telemetria
    LOG_PRINT(F("[COLLAR] TX seq="));
    LOG_PRINTLN(g_collar.seq - 1);
  }

  // Buzzer activo solo durante FIND_ME (usa tone/noTone para sonar en piezo pasivo y Wokwi);
  // LED D6 activo durante todo FIND_ME o en el destello corto de TX (120 ms)
  if (g_collar.buzzer_active && !g_buzzer_was_active) {
    tone(PIN_BUZZER, 2000);
    g_buzzer_was_active = true;
  } else if (!g_collar.buzzer_active && g_buzzer_was_active) {
    noTone(PIN_BUZZER);
    g_buzzer_was_active = false;
  }
  bool tx_blink = ((int32_t)(g_tx_led_until_ms - now) > 0);
  digitalWrite(PIN_LED, (g_collar.buzzer_active || tx_blink) ? HIGH : LOW);
}
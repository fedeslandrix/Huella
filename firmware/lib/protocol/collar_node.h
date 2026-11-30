#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include "messages.h"
#include "radio.h"

// Estado del Collar desacoplado de Arduino para poder testear toda su logica
// (idempotencia, ventana RX de 500 ms, comandos SET_INTERVAL / FIND_ME / REQUEST_TELEMETRY,
// bandera REINICIO en las primeras 3 tramas y modo ahorro >= 100 s) en native.
struct CollarState {
  uint16_t dev_id;
  uint16_t seq;
  uint16_t report_interval_s;
  bool     escucha_continua;
  bool     modo_ahorro;
  uint8_t  boot_frames_left;  // 3 al iniciar -> REINICIO=1 y TLV FW_VERSION en las primeras 3 tramas
  bool     force_immediate_tx;
  bool     include_fw_next;

  // Ventana RX post-TX (§4.1)
  bool     rx_window_open;
  uint32_t rx_window_deadline_ms;
  uint32_t last_tx_ms;

  // Posicion y bateria actual
  int32_t  lat_e6;
  int32_t  lon_e6;
  GpsFixType fix_type;
  uint16_t fix_age_s;
  uint8_t  sats;
  uint16_t hdop_x100;
  uint8_t  battery_pct;

  // Estado de FIND_ME (buzzer + LED con auto-apagado local obligatorio §3.5)
  bool     buzzer_active;
  uint32_t buzzer_deadline_ms;

  // Idempotencia del ultimo comando (§4.2)
  bool     has_last_cmd;
  uint8_t  last_cmd_id;
  uint8_t  last_cmd_code;
  uint8_t  last_cmd_result;
};

void collar_init(CollarState* st, uint16_t dev_id, uint16_t initial_interval_s,
                 bool escucha_continua, uint32_t now_ms);

void collar_update_gps(CollarState* st, GpsFixType fix, int32_t lat_e6, int32_t lon_e6,
                       uint16_t fix_age_s, uint8_t sats, uint16_t hdop_x100);

// Actualiza porcentaje de bateria (0..100, o 0xFF si es desconocida §3.2).
void collar_update_battery(CollarState* st, uint8_t battery_pct);

// Procesa una trama cruda recibida por radio. Si es un comando valido para este dev_id,
// lo ejecuta (o aplica idempotencia), envia el ACK por radio y extiende la ventana RX 500 ms.
void collar_on_rx_frame(CollarState* st, IRadio* radio,
                        const uint8_t* raw, size_t len, uint32_t now_ms);

// Paso periodico no bloqueante:
// - Auto-apaga el buzzer si vencio el timer de FIND_ME.
// - Envia telemetria cuando vence report_interval_s o cuando hay force_immediate_tx.
// - Abre/cierra la ventana RX de 500 ms (llamando a radio->sleep() al cerrar).
// Devuelve true si en este tick se transmitio una trama de telemetria.
bool collar_tick(CollarState* st, IRadio* radio, uint32_t now_ms);

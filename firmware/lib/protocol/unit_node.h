#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include "ble_bridge.h"
#include "messages.h"
#include "radio.h"

#define UNIT_CMD_QUEUE_CAP      4
#define UNIT_SEQ_HISTORY_CAP    4
#define UNIT_MAX_CMD_ATTEMPTS   3
#define UNIT_CONTINUOUS_RETRY_MS 1000UL  // 1 s entre reintentos si ESCUCHA_CONTINUA=1 (§4.1)
#define UNIT_WINDOW_ACK_WAIT_MS   500UL  // 500 ms espera de ACK en ventana RX post-TX

struct UnitQueuedCmd {
  bool     active;
  bool     emit_ble_ack;   // true si vino de BLE COMMAND; false si es interno (ej. REQUEST_TELEMETRY)
  uint16_t ble_cmd_id;     // cmd_id original de 16 bits recibido por BLE
  uint8_t  lora_cmd_id;    // CMD_ID de 8 bits enviado al collar (igual en reintentos)
  uint8_t  lora_cmd_code;  // CMD_SET_INTERVAL, CMD_FIND_ME, CMD_REQUEST_TELEMETRY
  uint16_t arg;            // Parametro (segundos)
  uint8_t  attempts_sent;  // 0..UNIT_MAX_CMD_ATTEMPTS
  bool     waiting_ack;
  uint32_t last_tx_ms;
  uint32_t enqueued_ms;    // Instante de encolado (para timeout absoluto si no hay collar)
};

struct UnitState {
  uint16_t dev_id;

  // Historial de ultimos 4 SEQ del collar para descartar duplicados (§4.3)
  uint16_t seq_history[UNIT_SEQ_HISTORY_CAP];
  uint8_t  seq_history_count;
  uint8_t  seq_history_head;

  // Estado conocido del collar
  bool     ever_received;
  bool     collar_online;
  bool     collar_escucha_continua;
  bool     collar_modo_ahorro;
  bool     known_interval;
  uint16_t collar_interval_s;
  uint32_t last_valid_rx_ms;

  // Version de firmware del collar (actualizada desde TLV 0x01)
  char     fw_version_str[16];

  // Ultimos payloads listos para leer/notificar por BLE
  uint16_t    ble_seq;  // Contador monotonico propio de la unidad (§4.4)
  BleLocation last_ble_location;
  BleStatus   last_ble_status;
  bool        ble_notify_pending;         // true cuando hay nuevo LOCATION/STATUS para notificar
  bool        ble_status_notify_pending;  // true cuando cambia collar_online (ej. pasa a offline)

  // Cola FIFO de >= 4 comandos (§4.1)
  UnitQueuedCmd cmd_queue[UNIT_CMD_QUEUE_CAP];
  uint8_t       cmd_head;
  uint8_t       cmd_count;
  uint8_t       next_lora_cmd_id;

  // Ultimo COMMAND_ACK BLE listo para notificar a la app movil
  bool          has_pending_ble_ack;
  BleCommandAck pending_ble_ack;
};

void unit_init(UnitState* u, uint16_t dev_id);

// Calcula T_offline en milisegundos segun §4.5:
// - Si se conoce I: max(2 * I + 30 s, 60 s)
// - Si aun no se conoce I: 360 s en modo ahorro, 60 s en modo normal
uint32_t unit_compute_offline_timeout_ms(const UnitState* u);

// Recibe un comando desde la caracteristica BLE COMMAND (5 bytes).
// Si es invalido o la cola esta llena, deja listo inmediatamente un COMMAND_ACK BLE
// con BLE_RES_UNSUPPORTED (2) o BLE_RES_BUSY (1).
// Si entra en la cola y el collar esta en ESCUCHA_CONTINUA=1, transmite de inmediato.
void unit_on_ble_command(UnitState* u, IRadio* radio,
                         const BleCommand* ble_cmd, uint32_t now_ms);

// Encola un REQUEST_TELEMETRY (0x03) originado por la propia Unidad (arranque o conexion BLE)
// sin generar COMMAND_ACK hacia la app movil. Devuelve false si la cola esta llena o ya hay uno pendiente.
bool unit_request_telemetry(UnitState* u, IRadio* radio, uint32_t now_ms);

// Procesa una trama recibida por LoRa/RadioSim (Telemetria 0x01 o ACK 0x03).
// - En Telemetria: filtra duplicados, actualiza LOCATION y STATUS BLE, y si hay un comando
//   en frente de la cola lo transmite inmediatamente (<100 ms, dentro de la ventana RX de 500 ms).
// - En ACK: completa el comando en frente de la cola y genera COMMAND_ACK BLE.
void unit_on_rx_frame(UnitState* u, IRadio* radio,
                      const uint8_t* raw, size_t len,
                      uint32_t now_ms, uint32_t unix_ts);

// Paso periodico no bloqueante:
// - Actualiza collar_online y age_s en last_ble_status.
// - Maneja timeouts y reintentos (hasta 3 intentos) de comandos hacia el collar.
void unit_tick(UnitState* u, IRadio* radio, uint32_t now_ms);

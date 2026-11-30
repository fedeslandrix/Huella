#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include "messages.h"

// Tamanos fijos de las caracteristicas del Perfil BLE v1 (ob.lora.unit)
#define BLE_LOCATION_LEN     16
#define BLE_STATUS_LEN       8
#define BLE_COMMAND_LEN      5
#define BLE_COMMAND_ACK_LEN  3

// Opcodes BLE recibidos en COMMAND
enum BleOpcode : uint8_t {
  BLE_OP_FIND_ME      = 1,
  BLE_OP_SET_INTERVAL = 2,
};

// Resultados BLE enviados en COMMAND_ACK
enum BleAckResult : uint8_t {
  BLE_RES_OK          = 0,  // Confirmado por el collar
  BLE_RES_BUSY        = 1,  // Cola de comandos llena / ocupado
  BLE_RES_UNSUPPORTED = 2,  // Opcode desconocido o parametro rechazado
  BLE_RES_NO_RESPONSE = 3,  // Sin respuesta del collar tras reintentos
};

struct BleLocation {
  int32_t  lat_e7;     // Grados * 10^7 (0 si fix == 0)
  int32_t  lon_e7;     // Grados * 10^7 (0 si fix == 0)
  uint16_t hdop_x100;  // 0xFFFF = desconocido
  uint8_t  fix;        // 0 = sin fix, 2 = 2D, 3 = 3D
  uint8_t  reserved;   // Siempre 0
  uint32_t ts;         // Segundos Unix UTC (0 = desconocido)
};

struct BleStatus {
  uint8_t  battery_pct;    // 0..100, 255 = desconocido
  int8_t   link_rssi_dbm;
  int8_t   link_snr_db;
  uint8_t  flags;          // bit 0 = collar_online
  uint16_t seq;            // Contador monotonico propio de la unidad (§4.4)
  uint16_t age_s;          // Segundos desde ultima trama valida, saturado en 65535
};

struct BleCommand {
  uint16_t cmd_id;
  uint8_t  opcode;
  uint16_t arg;
};

struct BleCommandAck {
  uint16_t cmd_id;
  uint8_t  result;
};

// Serializacion / deserializacion little-endian exacta (independiente de alineacion)
void ble_encode_location(const BleLocation* loc, uint8_t out_buf[BLE_LOCATION_LEN]);
bool ble_decode_location(const uint8_t* raw, size_t len, BleLocation* out_loc);

void ble_encode_status(const BleStatus* st, uint8_t out_buf[BLE_STATUS_LEN]);
bool ble_decode_status(const uint8_t* raw, size_t len, BleStatus* out_st);

void ble_encode_command(const BleCommand* cmd, uint8_t out_buf[BLE_COMMAND_LEN]);
bool ble_decode_command(const uint8_t* raw, size_t len, BleCommand* out_cmd);

void ble_encode_command_ack(const BleCommandAck* ack, uint8_t out_buf[BLE_COMMAND_ACK_LEN]);
bool ble_decode_command_ack(const uint8_t* raw, size_t len, BleCommandAck* out_ack);

// Conversion LoRa TelemetryMsg (grados * 10^6, fix 0/1/2) -> BleLocation (grados * 10^7, fix 0/2/3)
void ble_location_from_telemetry(const TelemetryMsg* telem, uint32_t unix_ts,
                                 BleLocation* out_loc);

// Conversion resultado de ACK LoRa (0x00..0x03) -> resultado de COMMAND_ACK BLE (0..3)
uint8_t ble_result_from_lora_ack(uint8_t lora_ack_result);

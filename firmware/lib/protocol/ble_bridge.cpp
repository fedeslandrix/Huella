#include "ble_bridge.h"
#include <string.h>

static inline void write_le16(uint8_t* p, uint16_t v) {
  p[0] = (uint8_t)(v & 0xFF);
  p[1] = (uint8_t)(v >> 8);
}

static inline void write_le32(uint8_t* p, uint32_t v) {
  p[0] = (uint8_t)(v & 0xFF);
  p[1] = (uint8_t)((v >> 8) & 0xFF);
  p[2] = (uint8_t)((v >> 16) & 0xFF);
  p[3] = (uint8_t)((v >> 24) & 0xFF);
}

static inline uint16_t read_le16(const uint8_t* p) {
  return (uint16_t)((uint16_t)p[0] | ((uint16_t)p[1] << 8));
}

static inline uint32_t read_le32(const uint8_t* p) {
  return (uint32_t)p[0] |
         ((uint32_t)p[1] << 8) |
         ((uint32_t)p[2] << 16) |
         ((uint32_t)p[3] << 24);
}

void ble_encode_location(const BleLocation* loc, uint8_t out_buf[BLE_LOCATION_LEN]) {
  if (!loc || !out_buf) return;
  bool has_fix = (loc->fix == 2 || loc->fix == 3);
  int32_t lat = has_fix ? loc->lat_e7 : 0;
  int32_t lon = has_fix ? loc->lon_e7 : 0;

  write_le32(&out_buf[0], (uint32_t)lat);
  write_le32(&out_buf[4], (uint32_t)lon);
  write_le16(&out_buf[8], loc->hdop_x100);
  out_buf[10] = has_fix ? loc->fix : 0;
  out_buf[11] = 0;  // reserved siempre 0
  write_le32(&out_buf[12], loc->ts);
}

bool ble_decode_location(const uint8_t* raw, size_t len, BleLocation* out_loc) {
  if (!raw || len != BLE_LOCATION_LEN || !out_loc) return false;
  out_loc->lat_e7    = (int32_t)read_le32(&raw[0]);
  out_loc->lon_e7    = (int32_t)read_le32(&raw[4]);
  out_loc->hdop_x100 = read_le16(&raw[8]);
  out_loc->fix       = raw[10];
  out_loc->reserved  = raw[11];
  out_loc->ts        = read_le32(&raw[12]);
  return true;
}

void ble_encode_status(const BleStatus* st, uint8_t out_buf[BLE_STATUS_LEN]) {
  if (!st || !out_buf) return;
  out_buf[0] = st->battery_pct;
  out_buf[1] = (uint8_t)st->link_rssi_dbm;
  out_buf[2] = (uint8_t)st->link_snr_db;
  out_buf[3] = (uint8_t)(st->flags & 0x01);  // bit 0 = collar_online
  write_le16(&out_buf[4], st->seq);
  write_le16(&out_buf[6], st->age_s);
}

bool ble_decode_status(const uint8_t* raw, size_t len, BleStatus* out_st) {
  if (!raw || len != BLE_STATUS_LEN || !out_st) return false;
  out_st->battery_pct   = raw[0];
  out_st->link_rssi_dbm = (int8_t)raw[1];
  out_st->link_snr_db   = (int8_t)raw[2];
  out_st->flags         = raw[3];
  out_st->seq           = read_le16(&raw[4]);
  out_st->age_s         = read_le16(&raw[6]);
  return true;
}

void ble_encode_command(const BleCommand* cmd, uint8_t out_buf[BLE_COMMAND_LEN]) {
  if (!cmd || !out_buf) return;
  write_le16(&out_buf[0], cmd->cmd_id);
  out_buf[2] = cmd->opcode;
  write_le16(&out_buf[3], cmd->arg);
}

bool ble_decode_command(const uint8_t* raw, size_t len, BleCommand* out_cmd) {
  if (!raw || len != BLE_COMMAND_LEN || !out_cmd) return false;
  out_cmd->cmd_id = read_le16(&raw[0]);
  out_cmd->opcode = raw[2];
  out_cmd->arg    = read_le16(&raw[3]);
  return true;
}

void ble_encode_command_ack(const BleCommandAck* ack, uint8_t out_buf[BLE_COMMAND_ACK_LEN]) {
  if (!ack || !out_buf) return;
  write_le16(&out_buf[0], ack->cmd_id);
  out_buf[2] = ack->result;
}

bool ble_decode_command_ack(const uint8_t* raw, size_t len, BleCommandAck* out_ack) {
  if (!raw || len != BLE_COMMAND_ACK_LEN || !out_ack) return false;
  out_ack->cmd_id = read_le16(&raw[0]);
  out_ack->result = raw[2];
  return true;
}

void ble_location_from_telemetry(const TelemetryMsg* telem, uint32_t unix_ts,
                                 BleLocation* out_loc) {
  if (!telem || !out_loc) return;
  memset(out_loc, 0, sizeof(*out_loc));

  GpsFixType lora_fix = telem_get_fix(telem->flags);
  if (lora_fix == GPS_FIX_2D) {
    out_loc->fix = 2;
  } else if (lora_fix == GPS_FIX_3D) {
    out_loc->fix = 3;
  } else {
    out_loc->fix = 0;
  }

  if (out_loc->fix != 0) {
    out_loc->lat_e7 = telem->lat_e6 * 10L;
    out_loc->lon_e7 = telem->lon_e6 * 10L;
  } else {
    out_loc->lat_e7 = 0;
    out_loc->lon_e7 = 0;
  }

  out_loc->hdop_x100 = telem->has_gps_quality ? telem->gps_hdop_x100 : 0xFFFF;
  out_loc->reserved  = 0;
  out_loc->ts        = unix_ts;
}

uint8_t ble_result_from_lora_ack(uint8_t lora_ack_result) {
  switch (lora_ack_result) {
    case ACK_OK:
      return BLE_RES_OK;
    case ACK_UNSUPPORTED:
    case ACK_INVALID_PARAM:
    default:
      return BLE_RES_UNSUPPORTED;
  }
}

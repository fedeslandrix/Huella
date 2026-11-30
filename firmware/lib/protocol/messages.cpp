#include "messages.h"
#include <string.h>

size_t telemetry_encode(const TelemetryMsg* msg, uint8_t* out_buf, size_t out_cap) {
  if (!msg || !out_buf) return 0;

  uint8_t body[FRAME_MAX_BODY];
  // Si FIX == 0, lat y lon van obligatoriamente en 0 (§3.2)
  bool has_fix = (telem_get_fix(msg->flags) != GPS_FIX_NONE);
  int32_t lat = has_fix ? msg->lat_e6 : 0;
  int32_t lon = has_fix ? msg->lon_e6 : 0;

  // Bits 5-7 reservados siempre en 0
  uint8_t clean_flags = (uint8_t)(msg->flags & 0x1F);

  write_be16(&body[0], msg->seq);
  body[2] = clean_flags;
  write_be32(&body[3], lat);
  write_be32(&body[7], lon);
  body[11] = msg->battery_pct;
  write_be16(&body[12], msg->fix_age_s);

  uint8_t pos = 14;

  if (msg->has_fw_version) {
    if (pos + 5 > FRAME_MAX_BODY) return 0;
    body[pos++] = TLV_FW_VERSION;
    body[pos++] = 3;
    body[pos++] = msg->fw_major;
    body[pos++] = msg->fw_minor;
    body[pos++] = msg->fw_patch;
  }

  if (msg->has_gps_quality) {
    if (pos + 5 > FRAME_MAX_BODY) return 0;
    body[pos++] = TLV_GPS_QUALITY;
    body[pos++] = 3;
    body[pos++] = msg->gps_sats;
    write_be16(&body[pos], msg->gps_hdop_x100);
    pos = (uint8_t)(pos + 2);
  }

  return frame_encode(FRAME_TYPE_TELEMETRY, msg->dev_id, body, pos, out_buf, out_cap);
}

FrameStatus telemetry_decode(const uint8_t* raw, size_t raw_len,
                             uint16_t expected_dev_id, TelemetryMsg* out_msg) {
  FrameView view;
  FrameStatus st = frame_decode(raw, raw_len, expected_dev_id, &view);
  if (st != FRAME_OK) return st;
  if (view.type != FRAME_TYPE_TELEMETRY) return FRAME_ERR_TYPE;

  if (out_msg) {
    memset(out_msg, 0, sizeof(*out_msg));
    out_msg->dev_id      = view.dev_id;
    out_msg->seq         = read_be16(&view.body[0]);
    out_msg->flags       = view.body[2];
    out_msg->lat_e6      = read_be32(&view.body[3]);
    out_msg->lon_e6      = read_be32(&view.body[7]);
    out_msg->battery_pct = view.body[11];
    out_msg->fix_age_s   = read_be16(&view.body[12]);

    // Parsear TLVs opcionales; ignorar los desconocidos (compatibilidad de variantes §4)
    uint8_t pos = 14;
    while (pos < view.body_len) {
      uint8_t t = view.body[pos];
      uint8_t l = view.body[pos + 1];
      const uint8_t* v = &view.body[pos + 2];

      if (t == TLV_FW_VERSION && l == 3) {
        out_msg->has_fw_version = true;
        out_msg->fw_major = v[0];
        out_msg->fw_minor = v[1];
        out_msg->fw_patch = v[2];
      } else if (t == TLV_GPS_QUALITY && l == 3) {
        out_msg->has_gps_quality = true;
        out_msg->gps_sats = v[0];
        out_msg->gps_hdop_x100 = read_be16(&v[1]);
      }
      pos = (uint8_t)(pos + 2 + l);
    }
  }
  return FRAME_OK;
}

size_t command_encode(const CommandMsg* msg, uint8_t* out_buf, size_t out_cap) {
  if (!msg || !out_buf) return 0;
  if (msg->plen > CMD_MAX_PARAMS || (size_t)(3 + msg->plen) > FRAME_MAX_BODY) return 0;

  uint8_t body[3 + CMD_MAX_PARAMS];
  body[0] = msg->cmd_id;
  body[1] = msg->cmd_code;
  body[2] = msg->plen;
  if (msg->plen > 0) {
    memcpy(&body[3], msg->params, msg->plen);
  }
  return frame_encode(FRAME_TYPE_COMMAND, msg->dev_id, body, (uint8_t)(3 + msg->plen),
                      out_buf, out_cap);
}

FrameStatus command_decode(const uint8_t* raw, size_t raw_len,
                           uint16_t expected_dev_id, CommandMsg* out_msg) {
  FrameView view;
  FrameStatus st = frame_decode(raw, raw_len, expected_dev_id, &view);
  if (st != FRAME_OK) return st;
  if (view.type != FRAME_TYPE_COMMAND) return FRAME_ERR_TYPE;

  uint8_t plen = view.body[2];
  if (plen > CMD_MAX_PARAMS) return FRAME_ERR_BODY_LAYOUT;

  if (out_msg) {
    memset(out_msg, 0, sizeof(*out_msg));
    out_msg->dev_id   = view.dev_id;
    out_msg->cmd_id   = view.body[0];
    out_msg->cmd_code = view.body[1];
    out_msg->plen     = plen;
    if (plen > 0) {
      memcpy(out_msg->params, &view.body[3], plen);
    }
  }
  return FRAME_OK;
}

size_t command_encode_set_interval(uint16_t dev_id, uint8_t cmd_id, uint16_t interval_s,
                                   uint8_t* out_buf, size_t out_cap) {
  CommandMsg cmd = {};
  cmd.dev_id   = dev_id;
  cmd.cmd_id   = cmd_id;
  cmd.cmd_code = CMD_SET_INTERVAL;
  cmd.plen     = 2;
  write_be16(cmd.params, interval_s);
  return command_encode(&cmd, out_buf, out_cap);
}

size_t command_encode_find_me(uint16_t dev_id, uint8_t cmd_id, uint8_t duration_s,
                              uint8_t* out_buf, size_t out_cap) {
  CommandMsg cmd = {};
  cmd.dev_id    = dev_id;
  cmd.cmd_id    = cmd_id;
  cmd.cmd_code  = CMD_FIND_ME;
  cmd.plen      = 1;
  cmd.params[0] = duration_s;
  return command_encode(&cmd, out_buf, out_cap);
}

size_t command_encode_request_telemetry(uint16_t dev_id, uint8_t cmd_id,
                                        uint8_t* out_buf, size_t out_cap) {
  CommandMsg cmd = {};
  cmd.dev_id   = dev_id;
  cmd.cmd_id   = cmd_id;
  cmd.cmd_code = CMD_REQUEST_TELEMETRY;
  cmd.plen     = 0;
  return command_encode(&cmd, out_buf, out_cap);
}

size_t ack_encode(const AckMsg* msg, uint8_t* out_buf, size_t out_cap) {
  if (!msg || !out_buf) return 0;
  uint8_t body[3] = { msg->cmd_id, msg->cmd_code, msg->result };
  return frame_encode(FRAME_TYPE_ACK, msg->dev_id, body, 3, out_buf, out_cap);
}

FrameStatus ack_decode(const uint8_t* raw, size_t raw_len,
                       uint16_t expected_dev_id, AckMsg* out_msg) {
  FrameView view;
  FrameStatus st = frame_decode(raw, raw_len, expected_dev_id, &view);
  if (st != FRAME_OK) return st;
  if (view.type != FRAME_TYPE_ACK) return FRAME_ERR_TYPE;

  if (out_msg) {
    out_msg->dev_id   = view.dev_id;
    out_msg->cmd_id   = view.body[0];
    out_msg->cmd_code = view.body[1];
    out_msg->result   = view.body[2];
  }
  return FRAME_OK;
}

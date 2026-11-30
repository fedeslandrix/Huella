#include "frame.h"
#include "crc16.h"
#include <string.h>

static bool validate_body_layout(uint8_t type, const uint8_t* body, uint8_t body_len) {
  switch (type) {
    case FRAME_TYPE_TELEMETRY: {
      // Base de telemetria: 23 bytes totales -> 14 bytes de body (offsets 7..20)
      if (body_len < 14) return false;
      // Validar que los TLVs opcionales (offset 21..LEN-3 -> body[14..body_len-1]) encajen exacto
      uint8_t pos = 14;
      while (pos < body_len) {
        if (pos + 2 > body_len) return false;  // Falta T o L
        uint8_t tlv_len = body[pos + 1];
        if (pos + 2 + tlv_len > body_len) return false;  // V se sale de la trama
        pos = (uint8_t)(pos + 2 + tlv_len);
      }
      return true;
    }
    case FRAME_TYPE_COMMAND: {
      // Comando: 12 + PLEN bytes totales -> 3 + PLEN bytes de body
      if (body_len < 3) return false;
      uint8_t plen = body[2];  // offset 9 de la trama = body[2]
      return body_len == (uint8_t)(3 + plen);
    }
    case FRAME_TYPE_ACK: {
      // ACK: largo fijo 12 bytes totales -> 3 bytes de body
      return body_len == 3;
    }
    default:
      return false;
  }
}

size_t frame_encode(uint8_t type, uint16_t dev_id,
                    const uint8_t* body, uint8_t body_len,
                    uint8_t* out_buf, size_t out_cap) {
  if (!out_buf) return 0;
  if (body_len > 0 && !body) return 0;

  size_t total_len = (size_t)FRAME_OVERHEAD + body_len;
  if (total_len < FRAME_MIN_LEN || total_len > FRAME_MAX_LEN || total_len > out_cap) {
    return 0;
  }
  if (!validate_body_layout(type, body, body_len)) {
    return 0;
  }

  out_buf[0] = FRAME_SYNC_0;
  out_buf[1] = FRAME_SYNC_1;
  out_buf[2] = FRAME_VERSION;
  out_buf[3] = type;
  out_buf[4] = (uint8_t)total_len;
  write_be16(&out_buf[5], dev_id);

  if (body_len > 0) {
    memcpy(&out_buf[FRAME_HEADER_LEN], body, body_len);
  }

  // CRC sobre [2 .. LEN-3]
  uint16_t crc = crc16_ccitt_false(&out_buf[2], total_len - 4);
  write_be16(&out_buf[total_len - 2], crc);
  return total_len;
}

FrameStatus frame_decode(const uint8_t* raw, size_t raw_len,
                         uint16_t expected_dev_id, FrameView* out_view) {
  if (!raw || raw_len < 2) {
    return FRAME_ERR_SYNC;
  }

  // Paso 1: SYNC == 0xAA 0x55
  if (raw[0] != FRAME_SYNC_0 || raw[1] != FRAME_SYNC_1) {
    return FRAME_ERR_SYNC;
  }

  // Paso 2: VER == 0x01
  if (raw_len < 3 || raw[2] != FRAME_VERSION) {
    return FRAME_ERR_VERSION;
  }

  // Paso 3: LEN == bytes_recibidos y 12 <= LEN <= 64
  if (raw_len < 5) {
    return FRAME_ERR_LENGTH;
  }
  uint8_t len = raw[4];
  if (len < FRAME_MIN_LEN || len > FRAME_MAX_LEN || (size_t)len != raw_len) {
    return FRAME_ERR_LENGTH;
  }

  // Paso 4: CRC-16/CCITT-FALSE valido sobre [2 .. LEN-3]
  uint16_t expected_crc = read_be16(&raw[len - 2]);
  uint16_t calc_crc = crc16_ccitt_false(&raw[2], (size_t)len - 4);
  if (expected_crc != calc_crc) {
    return FRAME_ERR_CRC;
  }

  // Paso 5: TYPE conocido (0x01, 0x02 o 0x03)
  uint8_t type = raw[3];
  if (type != FRAME_TYPE_TELEMETRY &&
      type != FRAME_TYPE_COMMAND &&
      type != FRAME_TYPE_ACK) {
    return FRAME_ERR_TYPE;
  }

  // Paso 6: DEV_ID coincide
  uint16_t dev_id = read_be16(&raw[5]);
  if (expected_dev_id != 0 && dev_id != expected_dev_id) {
    return FRAME_ERR_DEV_ID;
  }

  // Paso 7: Largo minimo valido para TYPE y TLVs / PLEN dentro de LEN - 2
  const uint8_t* body = &raw[FRAME_HEADER_LEN];
  uint8_t body_len = (uint8_t)(len - FRAME_OVERHEAD);
  if (!validate_body_layout(type, body, body_len)) {
    return FRAME_ERR_BODY_LAYOUT;
  }

  if (out_view) {
    out_view->type = type;
    out_view->total_len = len;
    out_view->dev_id = dev_id;
    out_view->body = body;
    out_view->body_len = body_len;
  }
  return FRAME_OK;
}

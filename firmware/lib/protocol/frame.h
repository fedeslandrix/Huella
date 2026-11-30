#pragma once
#include <stddef.h>
#include <stdint.h>

// Constantes del protocolo Collar <-> Unidad v1
#define FRAME_SYNC_0      0xAA
#define FRAME_SYNC_1      0x55
#define FRAME_VERSION     0x01

#define FRAME_MIN_LEN     12
#define FRAME_MAX_LEN     64
#define FRAME_HEADER_LEN  7
#define FRAME_CRC_LEN     2
#define FRAME_OVERHEAD    (FRAME_HEADER_LEN + FRAME_CRC_LEN)  // 9 bytes
#define FRAME_MAX_BODY    (FRAME_MAX_LEN - FRAME_OVERHEAD)    // 55 bytes

enum FrameType : uint8_t {
  FRAME_TYPE_TELEMETRY = 0x01,
  FRAME_TYPE_COMMAND   = 0x02,
  FRAME_TYPE_ACK       = 0x03,
};

// Codigos de resultado siguiendo los 7 pasos estrictos de validacion (§2)
enum FrameStatus : uint8_t {
  FRAME_OK = 0,
  FRAME_ERR_SYNC,        // Paso 1: SYNC != 0xAA 0x55
  FRAME_ERR_VERSION,     // Paso 2: VER != 0x01
  FRAME_ERR_LENGTH,      // Paso 3: LEN != bytes_recibidos o fuera de [12..64]
  FRAME_ERR_CRC,         // Paso 4: CRC-16/CCITT-FALSE invalido
  FRAME_ERR_TYPE,        // Paso 5: TYPE desconocido
  FRAME_ERR_DEV_ID,      // Paso 6: DEV_ID no coincide con el esperado
  FRAME_ERR_BODY_LAYOUT, // Paso 7: Largo minimo de TYPE o TLVs/PLEN invalidos
  FRAME_ERR_BUFFER,      // Buffer de salida insuficiente al codificar
};

struct FrameView {
  uint8_t type;
  uint8_t total_len;
  uint16_t dev_id;
  const uint8_t* body;
  uint8_t body_len;
};

// Helpers big-endian
static inline uint16_t read_be16(const uint8_t* p) {
  return (uint16_t)(((uint16_t)p[0] << 8) | p[1]);
}

static inline int32_t read_be32(const uint8_t* p) {
  uint32_t u = ((uint32_t)p[0] << 24) | ((uint32_t)p[1] << 16) |
               ((uint32_t)p[2] << 8)  | (uint32_t)p[3];
  return (int32_t)u;
}

static inline void write_be16(uint8_t* p, uint16_t v) {
  p[0] = (uint8_t)(v >> 8);
  p[1] = (uint8_t)(v & 0xFF);
}

static inline void write_be32(uint8_t* p, int32_t v) {
  uint32_t u = (uint32_t)v;
  p[0] = (uint8_t)(u >> 24);
  p[1] = (uint8_t)(u >> 16);
  p[2] = (uint8_t)(u >> 8);
  p[3] = (uint8_t)(u & 0xFF);
}

// Arma una trama completa en out_buf. Devuelve el largo total (12..64) o 0 si hay error.
size_t frame_encode(uint8_t type, uint16_t dev_id,
                    const uint8_t* body, uint8_t body_len,
                    uint8_t* out_buf, size_t out_cap);

// Valida una trama recibida aplicando los 7 pasos estrictos en orden.
// Si expected_dev_id == 0, saltea la comparacion de DEV_ID (solo util para sniffer/debug).
FrameStatus frame_decode(const uint8_t* raw, size_t raw_len,
                         uint16_t expected_dev_id, FrameView* out_view);

#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include "frame.h"

// Bits de FLAGS en Telemetria (§3.2)
#define TELEM_FLAG_FIX_MASK          0x03  // bits 0-1: 0=none, 1=2D, 2=3D
#define TELEM_FLAG_ESCUCHA_CONTINUA  (1u << 2)
#define TELEM_FLAG_MODO_AHORRO       (1u << 3)
#define TELEM_FLAG_REINICIO          (1u << 4)

// Valores de FIX en FLAGS (bits 0-1)
enum GpsFixType : uint8_t {
  GPS_FIX_NONE = 0,
  GPS_FIX_2D   = 1,
  GPS_FIX_3D   = 2,
};

// Tipos de TLV comunes (§3.2)
enum TlvType : uint8_t {
  TLV_FW_VERSION  = 0x01,  // L=3: major, minor, patch
  TLV_GPS_QUALITY = 0x20,  // L=3: sats (u8), hdop_x100 (u16 BE)
};

// Catalogo comun obligatorio de comandos (§3.5)
enum CommandCode : uint8_t {
  CMD_SET_INTERVAL      = 0x01,  // PLEN=2: u16 seg (5..3600)
  CMD_FIND_ME           = 0x02,  // PLEN=1: u8 seg (0..60)
  CMD_REQUEST_TELEMETRY = 0x03,  // PLEN=0
};

// Codigos de resultado en ACK (§3.4)
enum AckResult : uint8_t {
  ACK_OK            = 0x00,
  ACK_UNSUPPORTED   = 0x01,
  ACK_INVALID_PARAM = 0x02,
  ACK_FAILED        = 0x03,
};

struct TelemetryMsg {
  uint16_t dev_id;
  uint16_t seq;
  uint8_t  flags;        // Combinacion de TELEM_FLAG_*
  int32_t  lat_e6;       // Grados * 10^6 (0 si fix == 0)
  int32_t  lon_e6;       // Grados * 10^6 (0 si fix == 0)
  uint8_t  battery_pct;  // 0..100, 0xFF = desconocida
  uint16_t fix_age_s;    // Segundos desde ultimo fix, 0xFFFF = nunca

  // TLV 0x01 FW_VERSION (opcional)
  bool     has_fw_version;
  uint8_t  fw_major;
  uint8_t  fw_minor;
  uint8_t  fw_patch;

  // TLV 0x20 GPS_QUALITY (opcional)
  bool     has_gps_quality;
  uint8_t  gps_sats;
  uint16_t gps_hdop_x100;  // 0xFFFF = desconocido
};

#define CMD_MAX_PARAMS (FRAME_MAX_BODY - 3)  // 52 bytes: acepta cualquier comando <= 64 B de otro grupo

struct CommandMsg {
  uint16_t dev_id;
  uint8_t  cmd_id;
  uint8_t  cmd_code;
  uint8_t  plen;
  uint8_t  params[CMD_MAX_PARAMS];
};

struct AckMsg {
  uint16_t dev_id;
  uint8_t  cmd_id;
  uint8_t  cmd_code;
  uint8_t  result;
};

// Helpers para armar y leer FLAGS de telemetria
static inline uint8_t telem_make_flags(GpsFixType fix, bool escucha_continua,
                                       bool modo_ahorro, bool reinicio) {
  uint8_t f = ((uint8_t)fix & TELEM_FLAG_FIX_MASK);
  if (escucha_continua) f |= TELEM_FLAG_ESCUCHA_CONTINUA;
  if (modo_ahorro)      f |= TELEM_FLAG_MODO_AHORRO;
  if (reinicio)         f |= TELEM_FLAG_REINICIO;
  return f;
}

static inline GpsFixType telem_get_fix(uint8_t flags) {
  return (GpsFixType)(flags & TELEM_FLAG_FIX_MASK);
}

// Codifica y decodifica Telemetria (TYPE 0x01)
size_t telemetry_encode(const TelemetryMsg* msg, uint8_t* out_buf, size_t out_cap);
FrameStatus telemetry_decode(const uint8_t* raw, size_t raw_len,
                             uint16_t expected_dev_id, TelemetryMsg* out_msg);

// Codifica y decodifica Comando (TYPE 0x02)
size_t command_encode(const CommandMsg* msg, uint8_t* out_buf, size_t out_cap);
FrameStatus command_decode(const uint8_t* raw, size_t raw_len,
                           uint16_t expected_dev_id, CommandMsg* out_msg);

// Constructores rapidos para los 3 comandos comunes obligatorios
size_t command_encode_set_interval(uint16_t dev_id, uint8_t cmd_id, uint16_t interval_s,
                                   uint8_t* out_buf, size_t out_cap);
size_t command_encode_find_me(uint16_t dev_id, uint8_t cmd_id, uint8_t duration_s,
                              uint8_t* out_buf, size_t out_cap);
size_t command_encode_request_telemetry(uint16_t dev_id, uint8_t cmd_id,
                                        uint8_t* out_buf, size_t out_cap);

// Codifica y decodifica ACK (TYPE 0x03)
size_t ack_encode(const AckMsg* msg, uint8_t* out_buf, size_t out_cap);
FrameStatus ack_decode(const uint8_t* raw, size_t raw_len,
                       uint16_t expected_dev_id, AckMsg* out_msg);

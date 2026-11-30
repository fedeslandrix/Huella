#include <unity.h>
#include <string.h>
#include "crc16.h"
#include "frame.h"
#include "messages.h"
#include "stream_framer.h"
#include "nmea_route.h"
#include "collar_node.h"
#include "ble_bridge.h"
#include "unit_node.h"

void setUp() {}
void tearDown() {}

// --- CRC-16 ---
void test_vector_estandar() {
  const uint8_t d[] = {'1','2','3','4','5','6','7','8','9'};
  TEST_ASSERT_EQUAL_HEX16(0x29B1, crc16_ccitt_false(d, sizeof(d)));
}

void test_trama_request_telemetry() {
  const uint8_t f[] = {0xAA,0x55,0x01,0x02,0x0C,0x04,0x01,0x04,0x03,0x00,0x6B,0xCC};
  TEST_ASSERT_EQUAL_HEX16(0x6BCC, crc16_ccitt_false(f + 2, sizeof(f) - 4));
}

void test_vacio() {
  TEST_ASSERT_EQUAL_HEX16(0xFFFF, crc16_ccitt_false(nullptr, 0));
}

// --- Vectores oficiales de la especificacion (§4) ---
void test_decode_todos_los_vectores_oficiales() {
  // 1) Telemetria base (SEQ 1, fix 3D + escucha 0x06, bat 85%, FIX_AGE 2s)
  const uint8_t v_telem_base[] = {
    0xAA,0x55,0x01,0x01,0x17,0x04,0x01,0x00,0x01,0x06,
    0xFD,0xEF,0xFD,0x36,0xFC,0x85,0x2A,0xE8,0x55,0x00,0x02,0xCD,0x69
  };
  // 2) Telemetria sin fix
  const uint8_t v_telem_nofix[] = {
    0xAA,0x55,0x01,0x01,0x17,0x04,0x01,0x00,0x02,0x04,
    0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x00,0x54,0xFF,0xFF,0xC7,0xDD
  };
  // 3) Telemetria reinicio + TLV FW_VERSION 1.0.0
  const uint8_t v_telem_rst[] = {
    0xAA,0x55,0x01,0x01,0x1C,0x04,0x01,0x00,0x00,0x16,
    0xFD,0xEF,0xFD,0x36,0xFC,0x85,0x2A,0xE8,0x64,0x00,0x00,
    0x01,0x03,0x01,0x00,0x00,0x32,0x6E
  };
  // 4) SET_INTERVAL 15 s
  const uint8_t v_cmd_interval[] = {
    0xAA,0x55,0x01,0x02,0x0E,0x04,0x01,0x01,0x01,0x02,0x00,0x0F,0x11,0x06
  };
  // 5) FIND_ME 10 s
  const uint8_t v_cmd_find10[] = {
    0xAA,0x55,0x01,0x02,0x0D,0x04,0x01,0x02,0x02,0x01,0x0A,0x2B,0x7E
  };
  // 6) FIND_ME 0 s
  const uint8_t v_cmd_find0[] = {
    0xAA,0x55,0x01,0x02,0x0D,0x04,0x01,0x03,0x02,0x01,0x00,0xFC,0x80
  };
  // 7) REQUEST_TELEMETRY
  const uint8_t v_cmd_req[] = {
    0xAA,0x55,0x01,0x02,0x0C,0x04,0x01,0x04,0x03,0x00,0x6B,0xCC
  };
  // 8) ACK OK de FIND_ME
  const uint8_t v_ack_ok[] = {
    0xAA,0x55,0x01,0x03,0x0C,0x04,0x01,0x02,0x02,0x00,0x52,0x3C
  };

  FrameView view;
  TEST_ASSERT_EQUAL(FRAME_OK, frame_decode(v_telem_base, sizeof(v_telem_base), 0x0401, &view));
  TEST_ASSERT_EQUAL(FRAME_OK, frame_decode(v_telem_nofix, sizeof(v_telem_nofix), 0x0401, &view));
  TEST_ASSERT_EQUAL(FRAME_OK, frame_decode(v_telem_rst, sizeof(v_telem_rst), 0x0401, &view));
  TEST_ASSERT_EQUAL(FRAME_OK, frame_decode(v_cmd_interval, sizeof(v_cmd_interval), 0x0401, &view));
  TEST_ASSERT_EQUAL(FRAME_OK, frame_decode(v_cmd_find10, sizeof(v_cmd_find10), 0x0401, &view));
  TEST_ASSERT_EQUAL(FRAME_OK, frame_decode(v_cmd_find0, sizeof(v_cmd_find0), 0x0401, &view));
  TEST_ASSERT_EQUAL(FRAME_OK, frame_decode(v_cmd_req, sizeof(v_cmd_req), 0x0401, &view));
  TEST_ASSERT_EQUAL(FRAME_OK, frame_decode(v_ack_ok, sizeof(v_ack_ok), 0x0401, &view));

  // Y re-codificar el ACK debe dar exactamente los mismos bytes
  uint8_t out[FRAME_MAX_LEN];
  size_t n = frame_encode(view.type, view.dev_id, view.body, view.body_len, out, sizeof(out));
  TEST_ASSERT_EQUAL(sizeof(v_ack_ok), n);
  TEST_ASSERT_EQUAL_UINT8_ARRAY(v_ack_ok, out, sizeof(v_ack_ok));
}

// --- Orden estricto de los 7 pasos de validacion ---
void test_7_pasos_validacion() {
  const uint8_t base[] = {0xAA,0x55,0x01,0x03,0x0C,0x04,0x01,0x02,0x02,0x00,0x52,0x3C};
  uint8_t buf[16];
  FrameView view;

  // Paso 1: SYNC
  memcpy(buf, base, sizeof(base));
  buf[0] = 0x00;
  TEST_ASSERT_EQUAL(FRAME_ERR_SYNC, frame_decode(buf, sizeof(base), 0x0401, &view));

  // Paso 2: VER
  memcpy(buf, base, sizeof(base));
  buf[2] = 0x02;
  TEST_ASSERT_EQUAL(FRAME_ERR_VERSION, frame_decode(buf, sizeof(base), 0x0401, &view));

  // Paso 3: LEN != raw_len
  memcpy(buf, base, sizeof(base));
  TEST_ASSERT_EQUAL(FRAME_ERR_LENGTH, frame_decode(buf, sizeof(base) - 1, 0x0401, &view));

  // Paso 4: CRC invalido
  memcpy(buf, base, sizeof(base));
  buf[11] ^= 0x01;
  TEST_ASSERT_EQUAL(FRAME_ERR_CRC, frame_decode(buf, sizeof(base), 0x0401, &view));

  // Paso 5: TYPE desconocido (con CRC recalculado para que pase el paso 4)
  memcpy(buf, base, sizeof(base));
  buf[3] = 0x99;
  write_be16(&buf[10], crc16_ccitt_false(&buf[2], 8));
  TEST_ASSERT_EQUAL(FRAME_ERR_TYPE, frame_decode(buf, sizeof(base), 0x0401, &view));

  // Paso 6: DEV_ID distinto (ej. esperando 0x0501 cuando la trama es 0x0401)
  TEST_ASSERT_EQUAL(FRAME_ERR_DEV_ID, frame_decode(base, sizeof(base), 0x0501, &view));

  // Paso 7: PLEN incoherente en comando (PLEN=5 pero trama mide 12)
  memcpy(buf, base, sizeof(base));
  buf[3] = FRAME_TYPE_COMMAND;
  buf[9] = 5;  // PLEN = 5 -> requeriria LEN=17, pero LEN=12
  write_be16(&buf[10], crc16_ccitt_false(&buf[2], 8));
  TEST_ASSERT_EQUAL(FRAME_ERR_BODY_LAYOUT, frame_decode(buf, sizeof(base), 0x0401, &view));
}

// --- Round-trip exacto byte a byte de mensajes vs vectores oficiales (§4) ---
void test_messages_encode_decode_vectores() {
  uint8_t buf[FRAME_MAX_LEN];

  // 1) Telemetria reinicio + FW_VERSION 1.0.0
  const uint8_t v_telem_rst[] = {
    0xAA,0x55,0x01,0x01,0x1C,0x04,0x01,0x00,0x00,0x16,
    0xFD,0xEF,0xFD,0x36,0xFC,0x85,0x2A,0xE8,0x64,0x00,0x00,
    0x01,0x03,0x01,0x00,0x00,0x32,0x6E
  };
  TelemetryMsg t = {};
  TEST_ASSERT_EQUAL(FRAME_OK, telemetry_decode(v_telem_rst, sizeof(v_telem_rst), 0x0401, &t));
  TEST_ASSERT_EQUAL_UINT16(0, t.seq);
  TEST_ASSERT_EQUAL_HEX8(0x16, t.flags);
  TEST_ASSERT_EQUAL_INT32(-34603722, t.lat_e6);
  TEST_ASSERT_EQUAL_INT32(-58381592, t.lon_e6);
  TEST_ASSERT_EQUAL_UINT8(100, t.battery_pct);
  TEST_ASSERT_EQUAL_UINT16(0, t.fix_age_s);
  TEST_ASSERT_TRUE(t.has_fw_version);
  TEST_ASSERT_EQUAL_UINT8(1, t.fw_major);
  TEST_ASSERT_EQUAL_UINT8(0, t.fw_minor);
  TEST_ASSERT_EQUAL_UINT8(0, t.fw_patch);

  size_t n = telemetry_encode(&t, buf, sizeof(buf));
  TEST_ASSERT_EQUAL(sizeof(v_telem_rst), n);
  TEST_ASSERT_EQUAL_UINT8_ARRAY(v_telem_rst, buf, sizeof(v_telem_rst));

  // 2) SET_INTERVAL 15 s (CMD_ID 1)
  const uint8_t v_cmd_interval[] = {
    0xAA,0x55,0x01,0x02,0x0E,0x04,0x01,0x01,0x01,0x02,0x00,0x0F,0x11,0x06
  };
  n = command_encode_set_interval(0x0401, 1, 15, buf, sizeof(buf));
  TEST_ASSERT_EQUAL(sizeof(v_cmd_interval), n);
  TEST_ASSERT_EQUAL_UINT8_ARRAY(v_cmd_interval, buf, sizeof(v_cmd_interval));

  CommandMsg cmd = {};
  TEST_ASSERT_EQUAL(FRAME_OK, command_decode(buf, n, 0x0401, &cmd));
  TEST_ASSERT_EQUAL_UINT8(1, cmd.cmd_id);
  TEST_ASSERT_EQUAL_UINT8(CMD_SET_INTERVAL, cmd.cmd_code);
  TEST_ASSERT_EQUAL_UINT16(15, read_be16(cmd.params));

  // 3) FIND_ME 10 s (CMD_ID 2) y FIND_ME 0 s (CMD_ID 3)
  const uint8_t v_cmd_find10[] = {
    0xAA,0x55,0x01,0x02,0x0D,0x04,0x01,0x02,0x02,0x01,0x0A,0x2B,0x7E
  };
  const uint8_t v_cmd_find0[] = {
    0xAA,0x55,0x01,0x02,0x0D,0x04,0x01,0x03,0x02,0x01,0x00,0xFC,0x80
  };
  TEST_ASSERT_EQUAL(sizeof(v_cmd_find10), command_encode_find_me(0x0401, 2, 10, buf, sizeof(buf)));
  TEST_ASSERT_EQUAL_UINT8_ARRAY(v_cmd_find10, buf, sizeof(v_cmd_find10));
  TEST_ASSERT_EQUAL(sizeof(v_cmd_find0), command_encode_find_me(0x0401, 3, 0, buf, sizeof(buf)));
  TEST_ASSERT_EQUAL_UINT8_ARRAY(v_cmd_find0, buf, sizeof(v_cmd_find0));

  // 4) REQUEST_TELEMETRY (CMD_ID 4)
  const uint8_t v_cmd_req[] = {
    0xAA,0x55,0x01,0x02,0x0C,0x04,0x01,0x04,0x03,0x00,0x6B,0xCC
  };
  TEST_ASSERT_EQUAL(sizeof(v_cmd_req), command_encode_request_telemetry(0x0401, 4, buf, sizeof(buf)));
  TEST_ASSERT_EQUAL_UINT8_ARRAY(v_cmd_req, buf, sizeof(v_cmd_req));

  // 5) ACK OK de FIND_ME (CMD_ID 2)
  const uint8_t v_ack_ok[] = {
    0xAA,0x55,0x01,0x03,0x0C,0x04,0x01,0x02,0x02,0x00,0x52,0x3C
  };
  AckMsg ack = { 0x0401, 2, CMD_FIND_ME, ACK_OK };
  TEST_ASSERT_EQUAL(sizeof(v_ack_ok), ack_encode(&ack, buf, sizeof(buf)));
  TEST_ASSERT_EQUAL_UINT8_ARRAY(v_ack_ok, buf, sizeof(v_ack_ok));
}

// --- StreamFramer: re-sincronizacion ante basura y falso AA 55 (§1) ---
void test_stream_framer_resync_falso_sync() {
  // Flujo con:
  // - 3 bytes de basura inicial (0x00, 0xFF, 0xAA suelto)
  // - Un falso "AA 55 01 02 0C" (LEN=12 valido!) seguido de la trama real pegada,
  //   lo que obliga a que falle por CRC al byte 12, descarte el primer AA y
  //   encuentre la trama real que empezaba adentro de esos bytes ya leidos.
  // - Seguido inmediatamente por una segunda trama valida (ACK).
  const uint8_t stream[] = {
    0x00, 0xFF, 0xAA,                          // basura inicial
    0xAA, 0x55, 0x01, 0x02, 0x0C, 0x99, 0x99,  // falso AA 55 con LEN=12 pero CRC invalido
    // Trama 1 real: REQUEST_TELEMETRY (12 bytes)
    0xAA, 0x55, 0x01, 0x02, 0x0C, 0x04, 0x01, 0x04, 0x03, 0x00, 0x6B, 0xCC,
    // Trama 2 real: ACK OK FIND_ME (12 bytes)
    0xAA, 0x55, 0x01, 0x03, 0x0C, 0x04, 0x01, 0x02, 0x02, 0x00, 0x52, 0x3C
  };

  StreamFramer sf;
  stream_framer_init(&sf);

  int found = 0;
  for (size_t i = 0; i < sizeof(stream); i++) {
    const uint8_t* frame_ptr = nullptr;
    uint8_t frame_len = 0;
    if (stream_framer_push(&sf, stream[i], &frame_ptr, &frame_len)) {
      found++;
      TEST_ASSERT_EQUAL_UINT8(12, frame_len);
      FrameView view;
      TEST_ASSERT_EQUAL(FRAME_OK, frame_decode(frame_ptr, frame_len, 0x0401, &view));
      if (found == 1) {
        TEST_ASSERT_EQUAL_UINT8(FRAME_TYPE_COMMAND, view.type);
      } else if (found == 2) {
        TEST_ASSERT_EQUAL_UINT8(FRAME_TYPE_ACK, view.type);
      }
    }
  }
  TEST_ASSERT_EQUAL_INT(2, found);
}

// Radio falso en memoria para testear CollarState en native
class MockRadio : public IRadio {
 public:
  uint8_t last_tx[FRAME_MAX_LEN];
  size_t  last_tx_len = 0;
  int     tx_count = 0;
  int     sleep_count = 0;

  bool begin() override { return true; }
  bool send(const uint8_t* data, size_t len) override {
    memcpy(last_tx, data, len);
    last_tx_len = len;
    tx_count++;
    return true;
  }
  size_t receive(uint8_t*, size_t) override { return 0; }
  void sleep() override { sleep_count++; }
  int8_t lastRssi() const override { return -70; }
  int8_t lastSnr() const override { return 9; }
};

void test_nmea_gpgga_checksum() {
  RoutePoint pt = nmea_route_get(0);
  char buf[84];
  size_t len = nmea_build_gpgga(&pt, buf, sizeof(buf));
  TEST_ASSERT_GREATER_THAN(30, len);
  TEST_ASSERT_EQUAL_CHAR('$', buf[0]);
  // Verificar que incluya 3800.3300,S,05732.5560,W (-38.0055, -57.5426)
  TEST_ASSERT_NOT_NULL(strstr(buf, "3800.3300,S,05732.5560,W"));
}

void test_collar_ventana_rx_comandos_e_idempotencia() {
  MockRadio radio;
  CollarState st;
  collar_init(&st, 0x0501, 15, false /* ESCUCHA_CONTINUA=0 */, 1000);
  collar_update_gps(&st, GPS_FIX_3D, -38005500L, -57542600L, 1, 8, 120);

  // 1) Primer tick: envia telemetria de arranque (SEQ=0, REINICIO=1, FW_VERSION=1.0.0) y abre ventana RX 500 ms
  TEST_ASSERT_TRUE(collar_tick(&st, &radio, 1000));
  TEST_ASSERT_EQUAL_INT(1, radio.tx_count);
  TEST_ASSERT_TRUE(st.rx_window_open);

  TelemetryMsg t = {};
  TEST_ASSERT_EQUAL(FRAME_OK, telemetry_decode(radio.last_tx, radio.last_tx_len, 0x0501, &t));
  TEST_ASSERT_EQUAL_UINT16(0, t.seq);
  TEST_ASSERT_TRUE((t.flags & TELEM_FLAG_REINICIO) != 0);
  TEST_ASSERT_TRUE(t.has_fw_version);

  // 2) Dentro de la ventana RX (t=1100 ms), llega FIND_ME 10 s (CMD_ID=7)
  uint8_t cmd_buf[FRAME_MAX_LEN];
  size_t cmd_len = command_encode_find_me(0x0501, 7, 10, cmd_buf, sizeof(cmd_buf));
  collar_on_rx_frame(&st, &radio, cmd_buf, cmd_len, 1100);

  TEST_ASSERT_TRUE(st.buzzer_active);
  TEST_ASSERT_EQUAL_UINT32(11100, st.buzzer_deadline_ms);
  TEST_ASSERT_EQUAL_UINT32(1600, st.rx_window_deadline_ms);  // Extendida 500 ms desde 1100

  AckMsg ack = {};
  TEST_ASSERT_EQUAL(FRAME_OK, ack_decode(radio.last_tx, radio.last_tx_len, 0x0501, &ack));
  TEST_ASSERT_EQUAL_UINT8(7, ack.cmd_id);
  TEST_ASSERT_EQUAL_UINT8(ACK_OK, ack.result);

  // 3) Retransmision del mismo CMD_ID=7 en t=1200 -> idempotente (no cambia deadline del buzzer, reenvia ACK)
  collar_on_rx_frame(&st, &radio, cmd_buf, cmd_len, 1200);
  TEST_ASSERT_EQUAL_UINT32(11100, st.buzzer_deadline_ms);
  TEST_ASSERT_EQUAL_INT(3, radio.tx_count);

  // 4) Al vencer los 500 ms desde el ultimo comando (t=1700 ms), cierra ventana RX y duerme la radio
  collar_tick(&st, &radio, 1700);
  TEST_ASSERT_FALSE(st.rx_window_open);
  TEST_ASSERT_EQUAL_INT(1, radio.sleep_count);

  // 5) En t=11100 ms se auto-apaga el buzzer localmente
  collar_tick(&st, &radio, 11100);
  TEST_ASSERT_FALSE(st.buzzer_active);

  // 6) SET_INTERVAL 150 s -> activa MODO_AHORRO automaticamente (>= 100 s)
  cmd_len = command_encode_set_interval(0x0501, 8, 150, cmd_buf, sizeof(cmd_buf));
  collar_on_rx_frame(&st, &radio, cmd_buf, cmd_len, 11200);
  TEST_ASSERT_EQUAL_UINT16(150, st.report_interval_s);
  TEST_ASSERT_TRUE(st.modo_ahorro);
}

// --- Vectores oficiales del Perfil BLE v1 (docs/ble-test-vectors.json) ---
void test_ble_profile_test_vectors() {
  uint8_t buf[16];

  // Caso 1: location-valid ("28 d2 58 e9 30 b2 b3 dd 78 00 03 00 e0 b5 2f 67")
  const uint8_t v_loc_valid[] = {
    0x28,0xD2,0x58,0xE9, 0x30,0xB2,0xB3,0xDD, 0x78,0x00, 0x03, 0x00, 0xE0,0xB5,0x2F,0x67
  };
  BleLocation loc = { -380055000L, -575426000L, 120, 3, 0, 1731180000UL };
  ble_encode_location(&loc, buf);
  TEST_ASSERT_EQUAL_UINT8_ARRAY(v_loc_valid, buf, BLE_LOCATION_LEN);

  // Y verificar conversion desde TelemetryMsg LoRa (grados * 10^6 -> grados * 10^7)
  TelemetryMsg t = {};
  t.flags = telem_make_flags(GPS_FIX_3D, false, false, false);
  t.lat_e6 = -38005500L;
  t.lon_e6 = -57542600L;
  t.has_gps_quality = true;
  t.gps_hdop_x100 = 120;
  BleLocation conv = {};
  ble_location_from_telemetry(&t, 1731180000UL, &conv);
  ble_encode_location(&conv, buf);
  TEST_ASSERT_EQUAL_UINT8_ARRAY(v_loc_valid, buf, BLE_LOCATION_LEN);

  // Caso 2: location-no-fix ("00 00 00 00 00 00 00 00 ff ff 00 00 00 00 00 00")
  const uint8_t v_loc_nofix[] = {
    0x00,0x00,0x00,0x00, 0x00,0x00,0x00,0x00, 0xFF,0xFF, 0x00, 0x00, 0x00,0x00,0x00,0x00
  };
  TelemetryMsg t_nofix = {};
  t_nofix.flags = telem_make_flags(GPS_FIX_NONE, false, false, false);
  ble_location_from_telemetry(&t_nofix, 0, &conv);
  ble_encode_location(&conv, buf);
  TEST_ASSERT_EQUAL_UINT8_ARRAY(v_loc_nofix, buf, BLE_LOCATION_LEN);

  // Caso 3: status-normal ("57 a4 07 01 29 00 03 00")
  const uint8_t v_st_normal[] = { 0x57, 0xA4, 0x07, 0x01, 0x29, 0x00, 0x03, 0x00 };
  BleStatus st_norm = { 87, -92, 7, 1, 41, 3 };
  ble_encode_status(&st_norm, buf);
  TEST_ASSERT_EQUAL_UINT8_ARRAY(v_st_normal, buf, BLE_STATUS_LEN);

  // Caso 4: status-extreme ("ff 88 fb 00 ff ff ff ff")
  const uint8_t v_st_ext[] = { 0xFF, 0x88, 0xFB, 0x00, 0xFF, 0xFF, 0xFF, 0xFF };
  BleStatus st_ext = { 255, -120, -5, 0, 65535, 65535 };
  ble_encode_status(&st_ext, buf);
  TEST_ASSERT_EQUAL_UINT8_ARRAY(v_st_ext, buf, BLE_STATUS_LEN);

  // Caso 5: command-find-me ("07 00 01 0a 00")
  const uint8_t v_cmd_find[] = { 0x07, 0x00, 0x01, 0x0A, 0x00 };
  BleCommand bcmd = {};
  TEST_ASSERT_TRUE(ble_decode_command(v_cmd_find, sizeof(v_cmd_find), &bcmd));
  TEST_ASSERT_EQUAL_UINT16(7, bcmd.cmd_id);
  TEST_ASSERT_EQUAL_UINT8(BLE_OP_FIND_ME, bcmd.opcode);
  TEST_ASSERT_EQUAL_UINT16(10, bcmd.arg);

  // Caso 6: command-ack-ok ("07 00 00")
  const uint8_t v_ack_ok[] = { 0x07, 0x00, 0x00 };
  BleCommandAck back = { 7, BLE_RES_OK };
  ble_encode_command_ack(&back, buf);
  TEST_ASSERT_EQUAL_UINT8_ARRAY(v_ack_ok, buf, BLE_COMMAND_ACK_LEN);
}

// --- Integracion CollarState <-> UnitState: deduplicacion, ventana RX, cola y T_offline ---
void test_unit_dedup_cola_comandos_y_collar_online() {
  MockRadio unit_radio;
  UnitState u;
  unit_init(&u, 0x0501);

  // 1) Llega comando BLE FIND_ME 10s (ble_cmd_id=7) antes de que el collar transmita.
  //    Como el collar usa ESCUCHA_CONTINUA=0, la unidad lo encola sin transmitir aun.
  BleCommand bcmd = { 7, BLE_OP_FIND_ME, 10 };
  unit_on_ble_command(&u, &unit_radio, &bcmd, 500);
  TEST_ASSERT_EQUAL_UINT8(1, u.cmd_count);
  TEST_ASSERT_EQUAL_INT(0, unit_radio.tx_count);

  // 2) En t=1000 ms llega telemetria del collar (SEQ=1, ESCUCHA_CONTINUA=0, REINICIO=0)
  TelemetryMsg t = {};
  t.dev_id      = 0x0501;
  t.seq         = 1;
  t.flags       = telem_make_flags(GPS_FIX_3D, false, false, false);
  t.lat_e6      = -38005500L;
  t.lon_e6      = -57542600L;
  t.battery_pct = 88;
  t.fix_age_s   = 1;
  uint8_t raw_telem[FRAME_MAX_LEN];
  size_t raw_len = telemetry_encode(&t, raw_telem, sizeof(raw_telem));

  unit_on_rx_frame(&u, &unit_radio, raw_telem, raw_len, 1000, 1731180000UL);
  TEST_ASSERT_TRUE(u.collar_online);
  TEST_ASSERT_EQUAL_UINT16(1, u.ble_seq);
  TEST_ASSERT_EQUAL_INT32(-380055000L, u.last_ble_location.lat_e7);
  // Y la unidad disparo automaticamente el comando encolado en la ventana RX!
  TEST_ASSERT_EQUAL_INT(1, unit_radio.tx_count);

  // 3) Si llega la misma telemetria duplicada (SEQ=1 sin REINICIO), la unidad la descarta (§4.3)
  unit_on_rx_frame(&u, &unit_radio, raw_telem, raw_len, 1050, 1731180000UL);
  TEST_ASSERT_EQUAL_UINT16(1, u.ble_seq);  // No incremento ble_seq

  // 4) El collar responde ACK OK al comando (lora_cmd_id=1) -> la unidad emite COMMAND_ACK BLE (cmd_id=7, result=0)
  AckMsg lora_ack = { 0x0501, 1, CMD_FIND_ME, ACK_OK };
  uint8_t raw_ack[FRAME_MAX_LEN];
  size_t ack_len = ack_encode(&lora_ack, raw_ack, sizeof(raw_ack));
  unit_on_rx_frame(&u, &unit_radio, raw_ack, ack_len, 1120, 1731180000UL);

  TEST_ASSERT_EQUAL_UINT8(0, u.cmd_count);
  TEST_ASSERT_TRUE(u.has_pending_ble_ack);
  TEST_ASSERT_EQUAL_UINT16(7, u.pending_ble_ack.cmd_id);
  TEST_ASSERT_EQUAL_UINT8(BLE_RES_OK, u.pending_ble_ack.result);

  // 5) Si pasan 61 s sin tramas (T_offline normal = 60 s), collar_online pasa a false (§4.5)
  //    y se marca ble_status_notify_pending para avisar a la app BLE.
  u.ble_status_notify_pending = false;
  unit_tick(&u, &unit_radio, 62200);
  TEST_ASSERT_FALSE(u.collar_online);
  TEST_ASSERT_EQUAL_UINT8(0, u.last_ble_status.flags & 0x01);
  TEST_ASSERT_TRUE(u.ble_status_notify_pending);

  // 6) Si se encola un comando BLE sin collar respondiendo, al vencer T_offline (60 s)
  //    se descarta con BLE_RES_NO_RESPONSE (3) y libera la cola.
  u.has_pending_ble_ack = false;
  BleCommand orphan_cmd = { 99, BLE_OP_FIND_ME, 5 };
  unit_on_ble_command(&u, &unit_radio, &orphan_cmd, 70000);
  TEST_ASSERT_EQUAL_UINT8(1, u.cmd_count);
  unit_tick(&u, &unit_radio, 129999);
  TEST_ASSERT_EQUAL_UINT8(1, u.cmd_count);
  TEST_ASSERT_FALSE(u.has_pending_ble_ack);
  unit_tick(&u, &unit_radio, 130000);
  TEST_ASSERT_EQUAL_UINT8(0, u.cmd_count);
  TEST_ASSERT_TRUE(u.has_pending_ble_ack);
  TEST_ASSERT_EQUAL_UINT16(99, u.pending_ble_ack.cmd_id);
  TEST_ASSERT_EQUAL_UINT8(BLE_RES_NO_RESPONSE, u.pending_ble_ack.result);
}

// Canal bidireccional RadioSim (con StreamFramer en ambos extremos) para probar
// Collar <-> Unidad <-> BLE de punta a punta.
class LoopbackWire {
 public:
  StreamFramer collar_to_unit;
  StreamFramer unit_to_collar;
  uint8_t c2u_frame[FRAME_MAX_LEN];
  size_t  c2u_len = 0;
  uint8_t u2c_frame[FRAME_MAX_LEN];
  size_t  u2c_len = 0;

  LoopbackWire() {
    stream_framer_init(&collar_to_unit);
    stream_framer_init(&unit_to_collar);
  }
};

class CollarEndRadio : public IRadio {
 public:
  explicit CollarEndRadio(LoopbackWire& w) : w_(w) {}
  bool begin() override { return true; }
  bool send(const uint8_t* data, size_t len) override {
    for (size_t i = 0; i < len; i++) {
      const uint8_t* f = nullptr;
      uint8_t flen = 0;
      if (stream_framer_push(&w_.collar_to_unit, data[i], &f, &flen)) {
        memcpy(w_.c2u_frame, f, flen);
        w_.c2u_len = flen;
      }
    }
    return true;
  }
  size_t receive(uint8_t* out_buf, size_t max_len) override {
    if (w_.u2c_len == 0 || w_.u2c_len > max_len) return 0;
    size_t n = w_.u2c_len;
    memcpy(out_buf, w_.u2c_frame, n);
    w_.u2c_len = 0;
    return n;
  }
  void sleep() override {}
  int8_t lastRssi() const override { return -75; }
  int8_t lastSnr() const override { return 8; }
 private:
  LoopbackWire& w_;
};

class UnitEndRadio : public IRadio {
 public:
  explicit UnitEndRadio(LoopbackWire& w) : w_(w) {}
  bool begin() override { return true; }
  bool send(const uint8_t* data, size_t len) override {
    for (size_t i = 0; i < len; i++) {
      const uint8_t* f = nullptr;
      uint8_t flen = 0;
      if (stream_framer_push(&w_.unit_to_collar, data[i], &f, &flen)) {
        memcpy(w_.u2c_frame, f, flen);
        w_.u2c_len = flen;
      }
    }
    return true;
  }
  size_t receive(uint8_t* out_buf, size_t max_len) override {
    if (w_.c2u_len == 0 || w_.c2u_len > max_len) return 0;
    size_t n = w_.c2u_len;
    memcpy(out_buf, w_.c2u_frame, n);
    w_.c2u_len = 0;
    return n;
  }
  void sleep() override {}
  int8_t lastRssi() const override { return -75; }
  int8_t lastSnr() const override { return 8; }
 private:
  LoopbackWire& w_;
};

void test_punta_a_punta_collar_unidad_ble() {
  LoopbackWire wire;
  CollarEndRadio r_collar(wire);
  UnitEndRadio   r_unit(wire);

  CollarState collar;
  UnitState   unidad;
  collar_init(&collar, 0x0501, 15, false /* ESCUCHA_CONTINUA=0 */, 1000);
  unit_init(&unidad, 0x0501);

  // Posicion del primer punto de la ruta (-38.005500, -57.542600)
  collar_update_gps(&collar, GPS_FIX_3D, -38005500L, -57542600L, 0, 8, 120);

  // 1) La App Movil escribe por BLE un COMMAND (5 bytes LE): cmd_id=42, opcode=1 (FIND_ME), arg=5 s
  const uint8_t ble_cmd_raw[BLE_COMMAND_LEN] = { 0x2A, 0x00, 0x01, 0x05, 0x00 };
  BleCommand ble_cmd = {};
  TEST_ASSERT_TRUE(ble_decode_command(ble_cmd_raw, sizeof(ble_cmd_raw), &ble_cmd));
  unit_on_ble_command(&unidad, &r_unit, &ble_cmd, 900);
  TEST_ASSERT_EQUAL_UINT8(1, unidad.cmd_count);  // Queda encolado esperando ventana RX del collar

  // 2) En t=1000 ms el Collar transmite su Telemetria (Collar -> Unidad) y abre ventana RX de 500 ms
  TEST_ASSERT_TRUE(collar_tick(&collar, &r_collar, 1000));
  TEST_ASSERT_TRUE(collar.rx_window_open);

  // 3) La Unidad recibe la Telemetria del cable serie, actualiza LOCATION/STATUS BLE
  //    y dispara automaticamente el comando FIND_ME hacia el Collar (Unidad -> Collar)
  uint8_t rx_buf[FRAME_MAX_LEN];
  size_t n = r_unit.receive(rx_buf, sizeof(rx_buf));
  TEST_ASSERT_GREATER_THAN(0, n);
  unit_on_rx_frame(&unidad, &r_unit, rx_buf, n, 1010, 1731180000UL);

  // Verificar bytes BLE de LOCATION (16 B LE) y STATUS (8 B LE) listos en la Unidad
  uint8_t ble_loc_bytes[BLE_LOCATION_LEN];
  uint8_t ble_st_bytes[BLE_STATUS_LEN];
  ble_encode_location(&unidad.last_ble_location, ble_loc_bytes);
  ble_encode_status(&unidad.last_ble_status, ble_st_bytes);

  BleLocation loc_check = {};
  BleStatus   st_check  = {};
  TEST_ASSERT_TRUE(ble_decode_location(ble_loc_bytes, sizeof(ble_loc_bytes), &loc_check));
  TEST_ASSERT_TRUE(ble_decode_status(ble_st_bytes, sizeof(ble_st_bytes), &st_check));
  TEST_ASSERT_EQUAL_INT32(-380055000L, loc_check.lat_e7);
  TEST_ASSERT_EQUAL_INT32(-575426000L, loc_check.lon_e7);
  TEST_ASSERT_EQUAL_UINT8(3, loc_check.fix);
  TEST_ASSERT_EQUAL_UINT8(0xFF, st_check.battery_pct);  // Sin sensor -> desconocida (§3.2)
  TEST_ASSERT_EQUAL_UINT8(1, st_check.flags & 0x01);  // collar_online = true
  TEST_ASSERT_EQUAL_UINT16(1, st_check.seq);

  // 4) El Collar (con su ventana RX abierta en t=1020 ms) recibe el comando de la Unidad,
  //    enciende su buzzer por 5 s y envia el ACK LoRa (Collar -> Unidad)
  collar_tick(&collar, &r_collar, 1020);
  TEST_ASSERT_TRUE(collar.buzzer_active);

  // 5) La Unidad recibe el ACK LoRa del Collar y genera la notificacion BLE COMMAND_ACK (3 B LE)
  n = r_unit.receive(rx_buf, sizeof(rx_buf));
  TEST_ASSERT_EQUAL(12, n);
  unit_on_rx_frame(&unidad, &r_unit, rx_buf, n, 1030, 1731180000UL);

  TEST_ASSERT_TRUE(unidad.has_pending_ble_ack);
  uint8_t ble_ack_bytes[BLE_COMMAND_ACK_LEN];
  ble_encode_command_ack(&unidad.pending_ble_ack, ble_ack_bytes);
  const uint8_t expected_ble_ack[BLE_COMMAND_ACK_LEN] = { 0x2A, 0x00, 0x00 };  // cmd_id=42, result=0 (OK)
  TEST_ASSERT_EQUAL_UINT8_ARRAY(expected_ble_ack, ble_ack_bytes, BLE_COMMAND_ACK_LEN);

  // 6) R12 + R14: Actualizar bateria del collar y probar REQUEST_TELEMETRY interno de la Unidad
  //    (no debe generar COMMAND_ACK BLE, pero si refrescar telemetria y FW_VERSION)
  collar_update_battery(&collar, 82);
  unidad.has_pending_ble_ack = false;
  TEST_ASSERT_TRUE(unit_request_telemetry(&unidad, &r_unit, 15000));
  TEST_ASSERT_FALSE(unit_request_telemetry(&unidad, &r_unit, 15001));  // No duplica si ya esta en cola

  // Collar transmite telemetria periodica en t=16000 -> Unidad dispara REQUEST_TELEMETRY en ventana RX
  TEST_ASSERT_TRUE(collar_tick(&collar, &r_collar, 16000));
  n = r_unit.receive(rx_buf, sizeof(rx_buf));
  TEST_ASSERT_GREATER_THAN(0, n);
  unit_on_rx_frame(&unidad, &r_unit, rx_buf, n, 16010, 1731180015UL);
  TEST_ASSERT_EQUAL_UINT8(82, unidad.last_ble_status.battery_pct);

  // Collar recibe REQUEST_TELEMETRY -> envia ACK + telemetria inmediata con FW_VERSION
  collar_tick(&collar, &r_collar, 16020);
  // (En LoopbackWire el segundo send sobrescribe c2u_frame con la telemetria inmediata)
  n = r_unit.receive(rx_buf, sizeof(rx_buf));
  TEST_ASSERT_GREATER_THAN(0, n);
  TelemetryMsg t_imm = {};
  TEST_ASSERT_EQUAL(FRAME_OK, telemetry_decode(rx_buf, n, 0x0501, &t_imm));
  TEST_ASSERT_TRUE(t_imm.has_fw_version);
  TEST_ASSERT_FALSE(unidad.has_pending_ble_ack);  // No genero COMMAND_ACK BLE espurio
}

// --- 13) Reinicio del collar (REINICIO=1): limpia historial SEQ y mantiene ble_seq monotonico (§4.3 y §4.4) ---
void test_unit_reinicio_limpia_seq_y_mantiene_ble_seq() {
  MockRadio radio;
  UnitState u;
  unit_init(&u, 0x0501);

  TelemetryMsg t = {};
  t.dev_id      = 0x0501;
  t.seq         = 0;
  t.flags       = telem_make_flags(GPS_FIX_3D, false, false, false);
  t.lat_e6      = -38005500L;
  t.lon_e6      = -57542600L;
  t.battery_pct = 90;
  t.fix_age_s   = 0;

  uint8_t raw[FRAME_MAX_LEN];
  size_t len = telemetry_encode(&t, raw, sizeof(raw));
  unit_on_rx_frame(&u, &radio, raw, len, 1000, 1731180000UL);
  TEST_ASSERT_EQUAL_UINT16(1, u.ble_seq);

  // Duplicado de SEQ=0 sin REINICIO -> descartado
  unit_on_rx_frame(&u, &radio, raw, len, 2000, 1731180001UL);
  TEST_ASSERT_EQUAL_UINT16(1, u.ble_seq);

  // El collar se resetea y vuelve a mandar SEQ=0 con REINICIO=1 -> aceptado y ble_seq sigue subiendo
  t.flags = telem_make_flags(GPS_FIX_3D, false, false, true /* REINICIO=1 */);
  t.has_fw_version = true;
  t.fw_major = 2; t.fw_minor = 1; t.fw_patch = 0;
  len = telemetry_encode(&t, raw, sizeof(raw));
  unit_on_rx_frame(&u, &radio, raw, len, 3000, 1731180002UL);
  TEST_ASSERT_EQUAL_UINT16(2, u.ble_seq);
  TEST_ASSERT_EQUAL_STRING("2.1.0", u.fw_version_str);
}

// --- 14) Interoperabilidad: TLVs desconocidos se saltean y comandos de otros grupos -> ACK_UNSUPPORTED ---
void test_interoperabilidad_tlvs_y_comandos_desconocidos() {
  // Armar manualmente una telemetria con TLV 0x70 (Grupo 7, 4 bytes) seguido de TLV 0x20 GPS_QUALITY
  uint8_t body[14 + 6 + 5];
  memset(body, 0, sizeof(body));
  write_be16(&body[0], 5);   // SEQ=5
  body[2] = telem_make_flags(GPS_FIX_3D, false, false, false);
  write_be32(&body[3], -38005500L);
  write_be32(&body[7], -57542600L);
  body[11] = 80;
  write_be16(&body[12], 1);
  // TLV desconocido 0x70 (L=4)
  body[14] = 0x70; body[15] = 4; body[16] = 1; body[17] = 2; body[18] = 3; body[19] = 4;
  // TLV conocido 0x20 GPS_QUALITY (L=3: sats=9, hdop=1.15)
  body[20] = TLV_GPS_QUALITY; body[21] = 3; body[22] = 9; write_be16(&body[23], 115);

  uint8_t raw[FRAME_MAX_LEN];
  size_t len = frame_encode(FRAME_TYPE_TELEMETRY, 0x0501, body, sizeof(body), raw, sizeof(raw));
  TEST_ASSERT_GREATER_THAN(0, len);

  TelemetryMsg decoded = {};
  TEST_ASSERT_EQUAL(FRAME_OK, telemetry_decode(raw, len, 0x0501, &decoded));
  TEST_ASSERT_TRUE(decoded.has_gps_quality);
  TEST_ASSERT_EQUAL_UINT8(9, decoded.gps_sats);
  TEST_ASSERT_EQUAL_UINT16(115, decoded.gps_hdop_x100);

  // Comando propio de otro grupo (0x40) con 24 bytes de parametros (>16 B) -> ACK_UNSUPPORTED
  MockRadio radio;
  CollarState collar;
  collar_init(&collar, 0x0501, 15, true, 0);

  CommandMsg foreign_cmd = {};
  foreign_cmd.dev_id   = 0x0501;
  foreign_cmd.cmd_id   = 11;
  foreign_cmd.cmd_code = 0x40;
  foreign_cmd.plen     = 24;
  memset(foreign_cmd.params, 0xAB, 24);
  len = command_encode(&foreign_cmd, raw, sizeof(raw));
  TEST_ASSERT_EQUAL(12 + 24, len);

  collar_on_rx_frame(&collar, &radio, raw, len, 500);
  AckMsg ack = {};
  TEST_ASSERT_EQUAL(FRAME_OK, ack_decode(radio.last_tx, radio.last_tx_len, 0x0501, &ack));
  TEST_ASSERT_EQUAL_UINT8(11, ack.cmd_id);
  TEST_ASSERT_EQUAL_UINT8(0x40, ack.cmd_code);
  TEST_ASSERT_EQUAL_UINT8(ACK_UNSUPPORTED, ack.result);
}

// --- 15) Cola llena (BLE_RES_BUSY) y validaciones negativas BLE y LoRa ---
void test_cola_llena_y_validaciones_negativas() {
  MockRadio radio;
  UnitState u;
  unit_init(&u, 0x0501);

  // Validaciones negativas BLE -> BLE_RES_UNSUPPORTED inmediato sin encolar
  BleCommand bad1 = { 1, BLE_OP_FIND_ME, 61 };       // > 60 s
  unit_on_ble_command(&u, &radio, &bad1, 100);
  TEST_ASSERT_TRUE(u.has_pending_ble_ack);
  TEST_ASSERT_EQUAL_UINT8(BLE_RES_UNSUPPORTED, u.pending_ble_ack.result);
  TEST_ASSERT_EQUAL_UINT8(0, u.cmd_count);

  u.has_pending_ble_ack = false;
  BleCommand bad2 = { 2, BLE_OP_SET_INTERVAL, 4 };   // < 5 s
  unit_on_ble_command(&u, &radio, &bad2, 100);
  TEST_ASSERT_TRUE(u.has_pending_ble_ack);
  TEST_ASSERT_EQUAL_UINT8(BLE_RES_UNSUPPORTED, u.pending_ble_ack.result);

  u.has_pending_ble_ack = false;
  BleCommand bad3 = { 3, 99 /* opcode invalido */, 0 };
  unit_on_ble_command(&u, &radio, &bad3, 100);
  TEST_ASSERT_TRUE(u.has_pending_ble_ack);
  TEST_ASSERT_EQUAL_UINT8(BLE_RES_UNSUPPORTED, u.pending_ble_ack.result);

  // Llenar la cola con 4 comandos validos -> el 5to devuelve BLE_RES_BUSY (1)
  u.has_pending_ble_ack = false;
  for (uint16_t i = 10; i < 14; i++) {
    BleCommand ok_cmd = { i, BLE_OP_FIND_ME, 5 };
    unit_on_ble_command(&u, &radio, &ok_cmd, 200);
  }
  TEST_ASSERT_EQUAL_UINT8(4, u.cmd_count);
  TEST_ASSERT_FALSE(u.has_pending_ble_ack);

  BleCommand fifth = { 14, BLE_OP_FIND_ME, 5 };
  unit_on_ble_command(&u, &radio, &fifth, 200);
  TEST_ASSERT_EQUAL_UINT8(4, u.cmd_count);
  TEST_ASSERT_TRUE(u.has_pending_ble_ack);
  TEST_ASSERT_EQUAL_UINT16(14, u.pending_ble_ack.cmd_id);
  TEST_ASSERT_EQUAL_UINT8(BLE_RES_BUSY, u.pending_ble_ack.result);

  // Validaciones negativas en el Collar por LoRa -> ACK_INVALID_PARAM
  CollarState c;
  collar_init(&c, 0x0501, 15, true, 0);
  uint8_t raw[FRAME_MAX_LEN];
  AckMsg ack = {};

  size_t len = command_encode_set_interval(0x0501, 1, 4, raw, sizeof(raw));
  collar_on_rx_frame(&c, &radio, raw, len, 100);
  TEST_ASSERT_EQUAL(FRAME_OK, ack_decode(radio.last_tx, radio.last_tx_len, 0x0501, &ack));
  TEST_ASSERT_EQUAL_UINT8(ACK_INVALID_PARAM, ack.result);

  len = command_encode_set_interval(0x0501, 2, 3601, raw, sizeof(raw));
  collar_on_rx_frame(&c, &radio, raw, len, 200);
  TEST_ASSERT_EQUAL(FRAME_OK, ack_decode(radio.last_tx, radio.last_tx_len, 0x0501, &ack));
  TEST_ASSERT_EQUAL_UINT8(ACK_INVALID_PARAM, ack.result);

  len = command_encode_find_me(0x0501, 3, 61, raw, sizeof(raw));
  collar_on_rx_frame(&c, &radio, raw, len, 300);
  TEST_ASSERT_EQUAL(FRAME_OK, ack_decode(radio.last_tx, radio.last_tx_len, 0x0501, &ack));
  TEST_ASSERT_EQUAL_UINT8(ACK_INVALID_PARAM, ack.result);
}

// --- 16) Collar en ESCUCHA_CONTINUA=1: envio inmediato, 3 reintentos cada 1 s con mismo CMD_ID y NO_RESPONSE (§4.1) ---
void test_unit_escucha_continua_reintentos_y_timeout() {
  MockRadio radio;
  UnitState u;
  unit_init(&u, 0x0501);

  // Recibir telemetria con ESCUCHA_CONTINUA=1 para que la unidad aprenda el modo del collar
  TelemetryMsg t = {};
  t.dev_id = 0x0501;
  t.seq    = 1;
  t.flags  = telem_make_flags(GPS_FIX_3D, true /* ESCUCHA_CONTINUA=1 */, false, false);
  t.lat_e6 = -38005500L;
  t.lon_e6 = -57542600L;
  t.battery_pct = 0xFF;
  uint8_t raw[FRAME_MAX_LEN];
  size_t len = telemetry_encode(&t, raw, sizeof(raw));
  unit_on_rx_frame(&u, &radio, raw, len, 1000, 0);
  TEST_ASSERT_TRUE(u.collar_escucha_continua);

  // Llega comando BLE -> se transmite de inmediato (intento 1)
  BleCommand cmd = { 55, BLE_OP_FIND_ME, 8 };
  unit_on_ble_command(&u, &radio, &cmd, 2000);
  TEST_ASSERT_EQUAL_INT(1, radio.tx_count);
  CommandMsg sent1 = {};
  TEST_ASSERT_EQUAL(FRAME_OK, command_decode(radio.last_tx, radio.last_tx_len, 0x0501, &sent1));
  uint8_t first_lora_cmd_id = sent1.cmd_id;

  // Sin ACK: a los 1000 ms reintenta (intento 2) con el MISMO CMD_ID
  unit_tick(&u, &radio, 3000);
  TEST_ASSERT_EQUAL_INT(2, radio.tx_count);
  CommandMsg sent2 = {};
  TEST_ASSERT_EQUAL(FRAME_OK, command_decode(radio.last_tx, radio.last_tx_len, 0x0501, &sent2));
  TEST_ASSERT_EQUAL_UINT8(first_lora_cmd_id, sent2.cmd_id);

  // Sin ACK: a los 2000 ms reintenta (intento 3) con el MISMO CMD_ID
  unit_tick(&u, &radio, 4000);
  TEST_ASSERT_EQUAL_INT(3, radio.tx_count);
  TEST_ASSERT_FALSE(u.has_pending_ble_ack);

  // Sin ACK tras el 3er intento (t=5000 ms) -> emite BLE_RES_NO_RESPONSE (3) y saca de la cola
  unit_tick(&u, &radio, 5000);
  TEST_ASSERT_EQUAL_UINT8(0, u.cmd_count);
  TEST_ASSERT_TRUE(u.has_pending_ble_ack);
  TEST_ASSERT_EQUAL_UINT16(55, u.pending_ble_ack.cmd_id);
  TEST_ASSERT_EQUAL_UINT8(BLE_RES_NO_RESPONSE, u.pending_ble_ack.result);
}

// --- 17) T_offline dinamico segun intervalo conocido y modo ahorro (§4.5) ---
void test_unit_t_offline_intervalo_y_ahorro() {
  MockRadio radio;
  UnitState u;
  unit_init(&u, 0x0501);

  // Sin intervalo conocido en modo normal -> 60 s
  TEST_ASSERT_EQUAL_UINT32(60000UL, unit_compute_offline_timeout_ms(&u));

  // Telemetria con MODO_AHORRO=1 pero sin intervalo conocido -> 360 s
  TelemetryMsg t = {};
  t.dev_id = 0x0501;
  t.seq    = 1;
  t.flags  = telem_make_flags(GPS_FIX_3D, true, true /* MODO_AHORRO=1 */, false);
  uint8_t raw[FRAME_MAX_LEN];
  size_t len = telemetry_encode(&t, raw, sizeof(raw));
  unit_on_rx_frame(&u, &radio, raw, len, 1000, 0);
  TEST_ASSERT_EQUAL_UINT32(360000UL, unit_compute_offline_timeout_ms(&u));

  // Confirmar SET_INTERVAL 150 s con ACK_OK -> T_offline = max(2*150 + 30, 60) = 330 s
  BleCommand set_i = { 20, BLE_OP_SET_INTERVAL, 150 };
  unit_on_ble_command(&u, &radio, &set_i, 2000);
  CommandMsg sent = {};
  TEST_ASSERT_EQUAL(FRAME_OK, command_decode(radio.last_tx, radio.last_tx_len, 0x0501, &sent));

  AckMsg ack = { 0x0501, sent.cmd_id, CMD_SET_INTERVAL, ACK_OK };
  len = ack_encode(&ack, raw, sizeof(raw));
  unit_on_rx_frame(&u, &radio, raw, len, 2100, 0);
  TEST_ASSERT_TRUE(u.known_interval);
  TEST_ASSERT_EQUAL_UINT32(330000UL, unit_compute_offline_timeout_ms(&u));
}

int main() {
  UNITY_BEGIN();
  RUN_TEST(test_vector_estandar);
  RUN_TEST(test_trama_request_telemetry);
  RUN_TEST(test_vacio);
  RUN_TEST(test_decode_todos_los_vectores_oficiales);
  RUN_TEST(test_7_pasos_validacion);
  RUN_TEST(test_messages_encode_decode_vectores);
  RUN_TEST(test_stream_framer_resync_falso_sync);
  RUN_TEST(test_nmea_gpgga_checksum);
  RUN_TEST(test_collar_ventana_rx_comandos_e_idempotencia);
  RUN_TEST(test_ble_profile_test_vectors);
  RUN_TEST(test_unit_dedup_cola_comandos_y_collar_online);
  RUN_TEST(test_punta_a_punta_collar_unidad_ble);
  RUN_TEST(test_unit_reinicio_limpia_seq_y_mantiene_ble_seq);
  RUN_TEST(test_interoperabilidad_tlvs_y_comandos_desconocidos);
  RUN_TEST(test_cola_llena_y_validaciones_negativas);
  RUN_TEST(test_unit_escucha_continua_reintentos_y_timeout);
  RUN_TEST(test_unit_t_offline_intervalo_y_ahorro);
  return UNITY_END();
}


#include "collar_node.h"
#include "collar_config.h"
#include <string.h>

void collar_init(CollarState* st, uint16_t dev_id, uint16_t initial_interval_s,
                 bool escucha_continua, uint32_t now_ms) {
  if (!st) return;
  memset(st, 0, sizeof(*st));
  st->dev_id             = dev_id;
  st->seq                = 0;
  st->report_interval_s  = initial_interval_s;
  st->escucha_continua   = escucha_continua;
  st->modo_ahorro        = (initial_interval_s >= 100);
  st->boot_frames_left   = 3;     // Primeras 3 tramas llevan REINICIO=1 + TLV FW_VERSION (§3.2)
  st->force_immediate_tx = true;  // Transmitir primera telemetria al arrancar
  st->include_fw_next    = true;
  st->rx_window_open     = escucha_continua;
  st->last_tx_ms         = now_ms;
  st->fix_type           = GPS_FIX_NONE;
  st->fix_age_s          = 0xFFFF;
  st->hdop_x100          = 0xFFFF;
  st->battery_pct        = 0xFF;  // Desconocida hasta medir bateria (§3.2)
}

void collar_update_battery(CollarState* st, uint8_t battery_pct) {
  if (!st) return;
  st->battery_pct = (battery_pct <= 100) ? battery_pct : 0xFF;
}

void collar_update_gps(CollarState* st, GpsFixType fix, int32_t lat_e6, int32_t lon_e6,
                       uint16_t fix_age_s, uint8_t sats, uint16_t hdop_x100) {
  if (!st) return;
  st->fix_type  = fix;
  st->lat_e6    = (fix != GPS_FIX_NONE) ? lat_e6 : 0;
  st->lon_e6    = (fix != GPS_FIX_NONE) ? lon_e6 : 0;
  st->fix_age_s = (fix != GPS_FIX_NONE) ? fix_age_s : 0xFFFF;
  st->sats      = sats;
  st->hdop_x100 = hdop_x100;
}

static void send_ack(const CollarState* st, IRadio* radio,
                     uint8_t cmd_id, uint8_t cmd_code, uint8_t result) {
  if (!radio) return;
  AckMsg ack = { st->dev_id, cmd_id, cmd_code, result };
  uint8_t buf[FRAME_MAX_LEN];
  size_t n = ack_encode(&ack, buf, sizeof(buf));
  if (n > 0) {
    radio->send(buf, n);
  }
}

static void send_telemetry(CollarState* st, IRadio* radio, uint32_t now_ms) {
  bool is_boot = (st->boot_frames_left > 0);
  bool send_fw = is_boot || st->include_fw_next;

  TelemetryMsg msg = {};
  msg.dev_id      = st->dev_id;
  msg.seq         = st->seq++;
  msg.flags       = telem_make_flags(st->fix_type, st->escucha_continua,
                                     st->modo_ahorro, is_boot);
  msg.lat_e6      = st->lat_e6;
  msg.lon_e6      = st->lon_e6;
  msg.battery_pct = st->battery_pct;
  msg.fix_age_s   = st->fix_age_s;

  if (send_fw) {
    msg.has_fw_version = true;
    msg.fw_major = COLLAR_FW_MAJOR;
    msg.fw_minor = COLLAR_FW_MINOR;
    msg.fw_patch = COLLAR_FW_PATCH;
  }

  uint8_t buf[FRAME_MAX_LEN];
  size_t n = telemetry_encode(&msg, buf, sizeof(buf));
  if (n > 0 && radio) {
    radio->send(buf, n);
  }

  if (st->boot_frames_left > 0) {
    st->boot_frames_left--;
  }
  st->include_fw_next    = false;
  st->force_immediate_tx = false;
  st->last_tx_ms         = now_ms;

  // Abrir ventana RX de 500 ms inmediatamente despues de transmitir (§4.1)
  st->rx_window_open        = true;
  st->rx_window_deadline_ms = now_ms + COLLAR_RX_WINDOW_MS;
}

void collar_on_rx_frame(CollarState* st, IRadio* radio,
                        const uint8_t* raw, size_t len, uint32_t now_ms) {
  if (!st || !raw || len == 0) return;

  CommandMsg cmd;
  if (command_decode(raw, len, st->dev_id, &cmd) != FRAME_OK) {
    return;  // Trama invalida, de otro DEV_ID o que no es comando -> descartar
  }

  // Extender ventana RX 500 ms por cada comando recibido (§4.1)
  if (!st->escucha_continua) {
    st->rx_window_open        = true;
    st->rx_window_deadline_ms = now_ms + COLLAR_RX_WINDOW_MS;
  }

  // Idempotencia (§4.2): si repite el ultimo CMD_ID, no re-ejecutar y reenviar el ACK
  if (st->has_last_cmd && st->last_cmd_id == cmd.cmd_id) {
    send_ack(st, radio, st->last_cmd_id, st->last_cmd_code, st->last_cmd_result);
    return;
  }

  uint8_t result = ACK_UNSUPPORTED;
  bool send_imm_telem = false;

  switch (cmd.cmd_code) {
    case CMD_SET_INTERVAL: {
      if (cmd.plen != 2) {
        result = ACK_INVALID_PARAM;
      } else {
        uint16_t seg = read_be16(cmd.params);
        if (seg < 5 || seg > 3600) {
          result = ACK_INVALID_PARAM;
        } else {
          st->report_interval_s = seg;
          st->modo_ahorro       = (seg >= 100);  // Regla §3.5: ahorro >= 100 s
          result                = ACK_OK;
        }
      }
      break;
    }

    case CMD_FIND_ME: {
      if (cmd.plen != 1) {
        result = ACK_INVALID_PARAM;
      } else {
        uint8_t duration_s = cmd.params[0];
        if (duration_s > 60) {
          result = ACK_INVALID_PARAM;
        } else if (duration_s == 0) {
          st->buzzer_active = false;
          result = ACK_OK;
        } else {
          st->buzzer_active      = true;
          st->buzzer_deadline_ms = now_ms + ((uint32_t)duration_s * 1000UL);
          result = ACK_OK;
        }
      }
      break;
    }

    case CMD_REQUEST_TELEMETRY: {
      if (cmd.plen != 0) {
        result = ACK_INVALID_PARAM;
      } else {
        st->include_fw_next = true;
        send_imm_telem      = true;
        result              = ACK_OK;
      }
      break;
    }

    default:
      // Comandos propios de variantes de otros grupos (0xN0..0xNF) -> UNSUPPORTED (§1 y §3.4)
      result = ACK_UNSUPPORTED;
      break;
  }

  st->has_last_cmd    = true;
  st->last_cmd_id     = cmd.cmd_id;
  st->last_cmd_code   = cmd.cmd_code;
  st->last_cmd_result = result;

  // Enviar ACK inmediatamente (en FIND_ME es al iniciar §3.5; en REQUEST_TELEMETRY antes de la telemetria)
  send_ack(st, radio, cmd.cmd_id, cmd.cmd_code, result);

  if (send_imm_telem) {
    send_telemetry(st, radio, now_ms);
  }
}

bool collar_tick(CollarState* st, IRadio* radio, uint32_t now_ms) {
  if (!st) return false;

  // 1) Auto-apagado local obligatorio del buzzer/LED al vencer FIND_ME (§3.5)
  if (st->buzzer_active && (int32_t)(now_ms - st->buzzer_deadline_ms) >= 0) {
    st->buzzer_active = false;
  }

  // 2) Escuchar radio solo si estamos en escucha continua o con la ventana RX de 500 ms abierta
  if (st->escucha_continua || st->rx_window_open) {
    if (radio) {
      uint8_t rx_buf[FRAME_MAX_LEN];
      size_t rx_len = radio->receive(rx_buf, sizeof(rx_buf));
      if (rx_len > 0) {
        collar_on_rx_frame(st, radio, rx_buf, rx_len, now_ms);
      }
    }

    // Cerrar ventana RX si vencio el plazo de 500 ms
    if (!st->escucha_continua && st->rx_window_open &&
        (int32_t)(now_ms - st->rx_window_deadline_ms) >= 0) {
      st->rx_window_open = false;
      if (radio) {
        radio->sleep();
      }
    }
  }

  // 3) Verificar si toca enviar telemetria periodica o inmediata
  uint32_t interval_ms = (uint32_t)st->report_interval_s * 1000UL;
  if (st->force_immediate_tx || (uint32_t)(now_ms - st->last_tx_ms) >= interval_ms) {
    send_telemetry(st, radio, now_ms);
    return true;
  }

  return false;
}

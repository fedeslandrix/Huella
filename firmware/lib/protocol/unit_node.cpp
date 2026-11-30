#include "unit_node.h"
#include <stdio.h>
#include <string.h>

void unit_init(UnitState* u, uint16_t dev_id) {
  if (!u) return;
  memset(u, 0, sizeof(*u));
  u->dev_id = dev_id;
  snprintf(u->fw_version_str, sizeof(u->fw_version_str), "1.0.0");

  // Valores iniciales de LOCATION (sin fix) y STATUS (desconocido, offline)
  u->last_ble_location.hdop_x100 = 0xFFFF;
  u->last_ble_location.fix       = 0;

  u->last_ble_status.battery_pct   = 255;
  u->last_ble_status.link_rssi_dbm = -120;
  u->last_ble_status.link_snr_db   = 0;
  u->last_ble_status.flags         = 0;
  u->last_ble_status.seq           = 0;
  u->last_ble_status.age_s         = 65535;

  u->next_lora_cmd_id = 1;
}

uint32_t unit_compute_offline_timeout_ms(const UnitState* u) {
  if (!u) return 60000UL;
  if (u->known_interval) {
    uint32_t candidate_s = 2UL * (uint32_t)u->collar_interval_s + 30UL;
    if (candidate_s < 60UL) candidate_s = 60UL;
    return candidate_s * 1000UL;
  }
  return u->collar_modo_ahorro ? 360000UL : 60000UL;
}

static bool is_duplicate_seq(const UnitState* u, uint16_t seq) {
  for (uint8_t i = 0; i < u->seq_history_count; i++) {
    if (u->seq_history[i] == seq) return true;
  }
  return false;
}

static void record_valid_seq(UnitState* u, uint16_t seq) {
  u->seq_history[u->seq_history_head] = seq;
  u->seq_history_head = (uint8_t)((u->seq_history_head + 1) % UNIT_SEQ_HISTORY_CAP);
  if (u->seq_history_count < UNIT_SEQ_HISTORY_CAP) {
    u->seq_history_count++;
  }
}

static void emit_ble_ack(UnitState* u, uint16_t ble_cmd_id, uint8_t result) {
  u->has_pending_ble_ack    = true;
  u->pending_ble_ack.cmd_id = ble_cmd_id;
  u->pending_ble_ack.result = result;
}

static void pop_front_cmd(UnitState* u) {
  if (u->cmd_count == 0) return;
  u->cmd_queue[u->cmd_head].active = false;
  u->cmd_head = (uint8_t)((u->cmd_head + 1) % UNIT_CMD_QUEUE_CAP);
  u->cmd_count--;
}

static void transmit_front_cmd(UnitState* u, IRadio* radio, uint32_t now_ms) {
  if (!u || u->cmd_count == 0) return;
  UnitQueuedCmd* front = &u->cmd_queue[u->cmd_head];

  uint8_t buf[FRAME_MAX_LEN];
  size_t n = 0;
  if (front->lora_cmd_code == CMD_FIND_ME) {
    n = command_encode_find_me(u->dev_id, front->lora_cmd_id, (uint8_t)front->arg,
                               buf, sizeof(buf));
  } else if (front->lora_cmd_code == CMD_SET_INTERVAL) {
    n = command_encode_set_interval(u->dev_id, front->lora_cmd_id, front->arg,
                                    buf, sizeof(buf));
  } else if (front->lora_cmd_code == CMD_REQUEST_TELEMETRY) {
    n = command_encode_request_telemetry(u->dev_id, front->lora_cmd_id,
                                         buf, sizeof(buf));
  }

  if (n > 0 && radio) {
    radio->send(buf, n);
  }
  front->attempts_sent++;
  front->waiting_ack = true;
  front->last_tx_ms  = now_ms;
}

static void refresh_status_age_and_online(UnitState* u, uint32_t now_ms) {
  if (!u->ever_received) {
    u->collar_online         = false;
    u->last_ble_status.flags = 0;
    u->last_ble_status.age_s = 65535;
    return;
  }

  bool prev_online = u->collar_online;
  uint32_t elapsed_ms = now_ms - u->last_valid_rx_ms;
  uint32_t timeout_ms = unit_compute_offline_timeout_ms(u);
  if (elapsed_ms >= timeout_ms) {
    u->collar_online = false;
  }

  uint32_t age_s = elapsed_ms / 1000UL;
  if (age_s > 65535UL) age_s = 65535UL;

  u->last_ble_status.flags = u->collar_online ? 0x01 : 0x00;
  u->last_ble_status.age_s = (uint16_t)age_s;

  if (prev_online && !u->collar_online) {
    u->ble_status_notify_pending = true;
  }
}

void unit_on_ble_command(UnitState* u, IRadio* radio,
                         const BleCommand* ble_cmd, uint32_t now_ms) {
  if (!u || !ble_cmd) return;

  // Validar opcode y rango de parametros antes de encolar
  uint8_t lora_code = 0;
  if (ble_cmd->opcode == BLE_OP_FIND_ME) {
    if (ble_cmd->arg > 60) {
      emit_ble_ack(u, ble_cmd->cmd_id, BLE_RES_UNSUPPORTED);
      return;
    }
    lora_code = CMD_FIND_ME;
  } else if (ble_cmd->opcode == BLE_OP_SET_INTERVAL) {
    if (ble_cmd->arg < 5 || ble_cmd->arg > 3600) {
      emit_ble_ack(u, ble_cmd->cmd_id, BLE_RES_UNSUPPORTED);
      return;
    }
    lora_code = CMD_SET_INTERVAL;
  } else {
    emit_ble_ack(u, ble_cmd->cmd_id, BLE_RES_UNSUPPORTED);
    return;
  }

  // Verificar espacio en la cola (>= 4 comandos §4.1)
  if (u->cmd_count >= UNIT_CMD_QUEUE_CAP) {
    emit_ble_ack(u, ble_cmd->cmd_id, BLE_RES_BUSY);
    return;
  }

  uint8_t slot = (uint8_t)((u->cmd_head + u->cmd_count) % UNIT_CMD_QUEUE_CAP);
  UnitQueuedCmd* q = &u->cmd_queue[slot];
  memset(q, 0, sizeof(*q));
  q->active        = true;
  q->emit_ble_ack  = true;
  q->ble_cmd_id    = ble_cmd->cmd_id;
  q->lora_cmd_id   = u->next_lora_cmd_id;
  u->next_lora_cmd_id = (uint8_t)((u->next_lora_cmd_id % 255) + 1);
  q->lora_cmd_code = lora_code;
  q->arg           = ble_cmd->arg;
  q->enqueued_ms   = now_ms;

  u->cmd_count++;

  // Si es el primer comando en la cola y el collar tiene ESCUCHA_CONTINUA=1,
  // transmitir de inmediato sin esperar telemetria (§4.1).
  if (u->cmd_count == 1 && u->collar_escucha_continua) {
    transmit_front_cmd(u, radio, now_ms);
  }
}

bool unit_request_telemetry(UnitState* u, IRadio* radio, uint32_t now_ms) {
  if (!u) return false;
  if (u->cmd_count >= UNIT_CMD_QUEUE_CAP) return false;

  // Evitar duplicar REQUEST_TELEMETRY si ya hay uno pendiente en la cola
  for (uint8_t i = 0; i < u->cmd_count; i++) {
    uint8_t idx = (uint8_t)((u->cmd_head + i) % UNIT_CMD_QUEUE_CAP);
    if (u->cmd_queue[idx].lora_cmd_code == CMD_REQUEST_TELEMETRY) {
      return false;
    }
  }

  uint8_t slot = (uint8_t)((u->cmd_head + u->cmd_count) % UNIT_CMD_QUEUE_CAP);
  UnitQueuedCmd* q = &u->cmd_queue[slot];
  memset(q, 0, sizeof(*q));
  q->active        = true;
  q->emit_ble_ack  = false;
  q->ble_cmd_id    = 0;
  q->lora_cmd_id   = u->next_lora_cmd_id;
  u->next_lora_cmd_id = (uint8_t)((u->next_lora_cmd_id % 255) + 1);
  q->lora_cmd_code = CMD_REQUEST_TELEMETRY;
  q->arg           = 0;
  q->enqueued_ms   = now_ms;

  u->cmd_count++;

  if (u->cmd_count == 1 && u->collar_escucha_continua) {
    transmit_front_cmd(u, radio, now_ms);
  }
  return true;
}

void unit_on_rx_frame(UnitState* u, IRadio* radio,
                      const uint8_t* raw, size_t len,
                      uint32_t now_ms, uint32_t unix_ts) {
  if (!u || !raw || len == 0) return;

  FrameView view;
  if (frame_decode(raw, len, u->dev_id, &view) != FRAME_OK) {
    return;  // Trama invalida o de otro DEV_ID -> descartar (§2)
  }

  if (view.type == FRAME_TYPE_TELEMETRY) {
    TelemetryMsg t;
    if (telemetry_decode(raw, len, u->dev_id, &t) != FRAME_OK) return;

    // Si viene con REINICIO=1, limpiar historial de SEQ (§4.3)
    if ((t.flags & TELEM_FLAG_REINICIO) != 0) {
      u->seq_history_count = 0;
      u->seq_history_head  = 0;
    } else if (is_duplicate_seq(u, t.seq)) {
      return;  // Telemetria duplicada -> descartar (§4.3)
    }

    record_valid_seq(u, t.seq);

    u->ever_received           = true;
    u->collar_online           = true;
    u->last_valid_rx_ms        = now_ms;
    u->collar_escucha_continua = ((t.flags & TELEM_FLAG_ESCUCHA_CONTINUA) != 0);
    u->collar_modo_ahorro      = ((t.flags & TELEM_FLAG_MODO_AHORRO) != 0);

    if (t.has_fw_version) {
      snprintf(u->fw_version_str, sizeof(u->fw_version_str), "%u.%u.%u",
               (unsigned)t.fw_major, (unsigned)t.fw_minor, (unsigned)t.fw_patch);
    }

    // Actualizar LOCATION y STATUS con el contador monotonico propio de la unidad (§4.4)
    ble_location_from_telemetry(&t, unix_ts, &u->last_ble_location);

    u->ble_seq++;
    u->last_ble_status.battery_pct   = t.battery_pct;
    u->last_ble_status.link_rssi_dbm = radio ? radio->lastRssi() : -70;
    u->last_ble_status.link_snr_db   = radio ? radio->lastSnr() : 9;
    u->last_ble_status.flags         = 0x01;  // collar_online = true
    u->last_ble_status.seq           = u->ble_seq;
    u->last_ble_status.age_s         = 0;
    u->ble_notify_pending            = true;

    // Si hay un comando encolado, el collar acaba de abrir su ventana RX de 500 ms:
    // enviarlo o reintentarlo inmediatamente (<100 ms, §4.1).
    if (u->cmd_count > 0) {
      UnitQueuedCmd* front = &u->cmd_queue[u->cmd_head];
      if (front->attempts_sent >= UNIT_MAX_CMD_ATTEMPTS) {
        if (front->emit_ble_ack) {
          emit_ble_ack(u, front->ble_cmd_id, BLE_RES_NO_RESPONSE);
        }
        pop_front_cmd(u);
      }
      if (u->cmd_count > 0) {
        transmit_front_cmd(u, radio, now_ms);
      }
    }
  } else if (view.type == FRAME_TYPE_ACK) {
    AckMsg ack;
    if (ack_decode(raw, len, u->dev_id, &ack) != FRAME_OK) return;

    u->ever_received    = true;
    u->collar_online    = true;
    u->last_valid_rx_ms = now_ms;
    refresh_status_age_and_online(u, now_ms);

    if (u->cmd_count > 0) {
      UnitQueuedCmd* front = &u->cmd_queue[u->cmd_head];
      if (front->lora_cmd_id == ack.cmd_id) {
        if (ack.result == ACK_OK && front->lora_cmd_code == CMD_SET_INTERVAL) {
          u->known_interval     = true;
          u->collar_interval_s  = front->arg;
          u->collar_modo_ahorro = (front->arg >= 100);
        }
        if (front->emit_ble_ack) {
          emit_ble_ack(u, front->ble_cmd_id, ble_result_from_lora_ack(ack.result));
        }
        pop_front_cmd(u);

        // Si quedo otro comando en la cola, el collar extendio su ventana RX 500 ms (§4.1):
        // enviarlo enseguida!
        if (u->cmd_count > 0) {
          transmit_front_cmd(u, radio, now_ms);
        }
      }
    }
  }
}

void unit_tick(UnitState* u, IRadio* radio, uint32_t now_ms) {
  if (!u) return;

  refresh_status_age_and_online(u, now_ms);

  if (u->cmd_count == 0) return;
  UnitQueuedCmd* front = &u->cmd_queue[u->cmd_head];
  if (!front->waiting_ack) {
    // En modo ventana (ESCUCHA_CONTINUA=0), si el collar no transmite dentro de T_offline,
    // descartar el comando y reportar BLE_RES_NO_RESPONSE para no bloquear la cola indefinidamente.
    uint32_t abs_timeout_ms = unit_compute_offline_timeout_ms(u);
    if ((uint32_t)(now_ms - front->enqueued_ms) >= abs_timeout_ms) {
      if (front->emit_ble_ack) {
        emit_ble_ack(u, front->ble_cmd_id, BLE_RES_NO_RESPONSE);
      }
      pop_front_cmd(u);
    }
    return;
  }

  uint32_t wait_limit_ms = u->collar_escucha_continua
                               ? UNIT_CONTINUOUS_RETRY_MS
                               : UNIT_WINDOW_ACK_WAIT_MS;

  if ((uint32_t)(now_ms - front->last_tx_ms) >= wait_limit_ms) {
    if (front->attempts_sent >= UNIT_MAX_CMD_ATTEMPTS) {
      // Agoto los 3 intentos sin ACK -> reportar BLE_RES_NO_RESPONSE (3)
      if (front->emit_ble_ack) {
        emit_ble_ack(u, front->ble_cmd_id, BLE_RES_NO_RESPONSE);
      }
      pop_front_cmd(u);
      if (u->cmd_count > 0 && u->collar_escucha_continua) {
        transmit_front_cmd(u, radio, now_ms);
      }
    } else if (u->collar_escucha_continua) {
      // En escucha continua reintenta cada 1 s con el mismo CMD_ID (§4.1)
      transmit_front_cmd(u, radio, now_ms);
    } else {
      // En ESCUCHA_CONTINUA=0 espera la proxima telemetria del collar para reintentar
      front->waiting_ack = false;
    }
  }
}

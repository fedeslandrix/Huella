#include "stream_framer.h"
#include "crc16.h"
#include <string.h>

void stream_framer_init(StreamFramer* sf) {
  if (!sf) return;
  sf->count = 0;
}

// Descarta el primer byte (0xAA fallido) y desplaza hasta el proximo posible 0xAA
// o 0xAA 0x55 ya presente en el buffer.
static void resync_discard_first(StreamFramer* sf) {
  if (sf->count <= 1) {
    sf->count = 0;
    return;
  }

  // Buscar desde indice 1 el proximo 0xAA
  uint8_t start = 1;
  while (start < sf->count) {
    if (sf->buf[start] == FRAME_SYNC_0) {
      // Si hay al menos un byte mas luego del 0xAA, tiene que ser 0x55
      if (start + 1 < sf->count && sf->buf[start + 1] != FRAME_SYNC_1) {
        start++;
        continue;
      }
      break;
    }
    start++;
  }

  uint8_t remaining = (uint8_t)(sf->count - start);
  if (remaining > 0) {
    memmove(sf->buf, &sf->buf[start], remaining);
  }
  sf->count = remaining;
}

bool stream_framer_push(StreamFramer* sf, uint8_t byte,
                        const uint8_t** out_frame, uint8_t* out_len) {
  if (!sf) return false;

  // Si en la llamada anterior se entrego una trama completa, reiniciar para la nueva
  if (sf->count >= 5) {
    uint8_t prev_target = sf->buf[4];
    if (prev_target >= FRAME_MIN_LEN && prev_target <= FRAME_MAX_LEN &&
        sf->count == prev_target) {
      sf->count = 0;
    }
  }

  if (sf->count < FRAME_MAX_LEN) {
    sf->buf[sf->count++] = byte;
  } else {
    // Seguridad: nunca deberia desbordar, pero si ocurriera re-sincronizamos
    resync_discard_first(sf);
    sf->buf[sf->count++] = byte;
  }

  // Bucle de re-evaluacion: tras un resync, los bytes ya acumulados pueden
  // necesitar otro descarte o incluso completar una trama.
  while (sf->count > 0) {
    // Byte 0 debe ser 0xAA
    if (sf->buf[0] != FRAME_SYNC_0) {
      resync_discard_first(sf);
      continue;
    }

    // Si hay al menos 2 bytes, byte 1 debe ser 0x55
    if (sf->count >= 2 && sf->buf[1] != FRAME_SYNC_1) {
      resync_discard_first(sf);
      continue;
    }

    // Si aun no llegamos al campo LEN (offset 4), esperamos mas bytes
    if (sf->count < 5) {
      return false;
    }

    uint8_t expected_len = sf->buf[4];
    if (expected_len < FRAME_MIN_LEN || expected_len > FRAME_MAX_LEN) {
      // LEN fuera de rango [12..64] -> falso AA 55, descartar primer byte
      resync_discard_first(sf);
      continue;
    }

    // Esperar hasta juntar expected_len bytes
    if (sf->count < expected_len) {
      return false;
    }

    // Verificar CRC-16/CCITT-FALSE sobre [2 .. LEN-3]
    uint16_t rx_crc = read_be16(&sf->buf[expected_len - 2]);
    uint16_t calc_crc = crc16_ccitt_false(&sf->buf[2], (size_t)expected_len - 4);
    if (rx_crc != calc_crc) {
      // CRC invalido -> descartar el primer 0xAA y re-escanear lo que ya tenemos
      resync_discard_first(sf);
      continue;
    }

    // Trama valida encontrada
    if (out_frame) *out_frame = sf->buf;
    if (out_len)   *out_len   = expected_len;
    return true;
  }

  return false;
}

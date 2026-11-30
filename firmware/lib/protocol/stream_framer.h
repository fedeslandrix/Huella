#pragma once
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include "frame.h"

// Re-sincronizador de tramas sobre flujo serie (RadioSim §1):
// Busca SYNC = AA 55, valida 12 <= LEN <= 64, completa LEN bytes y verifica CRC-16.
// Si LEN o CRC fallan, descarta el primer byte (0xAA) y re-escanea los bytes restantes
// para no perder una trama real precedida por un falso AA 55.
struct StreamFramer {
  uint8_t buf[FRAME_MAX_LEN];
  uint8_t count;
};

void stream_framer_init(StreamFramer* sf);

// Alimenta un byte del flujo serie.
// Devuelve true cuando hay una trama completa con SYNC, LEN y CRC-16 validos;
// en ese caso, stream_framer_data(sf) y stream_framer_len(sf) apuntan a la trama
// hasta la proxima llamada a stream_framer_push().
bool stream_framer_push(StreamFramer* sf, uint8_t byte,
                        const uint8_t** out_frame, uint8_t* out_len);

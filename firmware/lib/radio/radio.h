#pragma once
#include <stddef.h>
#include <stdint.h>

// Parametros fisicos obligatorios para LoRa 433 MHz (§1)
#define LORA_FREQ_HZ        433175000L
#define LORA_BW_HZ          125000L
#define LORA_SF             7
#define LORA_CR_DENOM       5          // Coding Rate 4/5
#define LORA_SYNC_WORD      0x12
#define LORA_TX_POWER_DBM   14
#define LORA_PREAMBLE_LEN   8
#define RADIOSIM_BAUD       115200UL

// Interfaz abstracta de Radio (independencia de hardware §4 y §5)
class IRadio {
 public:
  virtual ~IRadio() {}
  virtual bool begin() = 0;
  virtual bool send(const uint8_t* data, size_t len) = 0;
  // Si hay una trama completa recibida, la copia a out_buf y devuelve su largo (>0).
  // Si no hay trama disponible, devuelve 0.
  virtual size_t receive(uint8_t* out_buf, size_t max_len) = 0;
  // Pone el transceptor en bajo consumo al cerrar la ventana RX de 500 ms.
  virtual void sleep() = 0;
  // Metricas del ultimo paquete recibido (usadas por la Unidad para STATUS BLE).
  virtual int8_t lastRssi() const = 0;
  virtual int8_t lastSnr() const = 0;
};

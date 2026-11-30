#pragma once
#if defined(ARDUINO) && defined(USE_RADIO_LORA) && (USE_RADIO_LORA == 1)
#include <Arduino.h>
#include <SPI.h>
#include <LoRa.h>
#include "radio.h"
#include "frame.h"

// Implementacion de IRadio sobre modulo fisico LoRa SX1278 Ra-01 (433 MHz) (§1).
class RadioLoRa : public IRadio {
 public:
  RadioLoRa(int ss_pin, int rst_pin, int dio0_pin)
      : ss_pin_(ss_pin), rst_pin_(rst_pin), dio0_pin_(dio0_pin),
        last_rssi_(-120), last_snr_(0) {}

  bool begin() override {
    LoRa.setPins(ss_pin_, rst_pin_, dio0_pin_);
    if (!LoRa.begin(LORA_FREQ_HZ)) {
      return false;
    }
    LoRa.setSignalBandwidth(LORA_BW_HZ);
    LoRa.setSpreadingFactor(LORA_SF);
    LoRa.setCodingRate4(LORA_CR_DENOM);
    LoRa.setSyncWord(LORA_SYNC_WORD);
    LoRa.setTxPower(LORA_TX_POWER_DBM);
    LoRa.setPreambleLength(LORA_PREAMBLE_LEN);
    LoRa.enableCrc();
    return true;
  }

  bool send(const uint8_t* data, size_t len) override {
    if (!data || len == 0 || len > FRAME_MAX_LEN) return false;
    if (LoRa.beginPacket() == 0) return false;
    LoRa.write(data, len);
    bool ok = (LoRa.endPacket() == 1);
    // Re-armar RX de inmediato para no quedar sordos en standby mientras se imprimen logs
    LoRa.parsePacket();
    return ok;
  }

  size_t receive(uint8_t* out_buf, size_t max_len) override {
    int packet_size = LoRa.parsePacket();
    if (packet_size <= 0) return 0;

    // Si el paquete excede el buffer o el maximo del protocolo, vaciar y descartar
    if ((size_t)packet_size > max_len || packet_size > FRAME_MAX_LEN) {
      while (LoRa.available()) {
        LoRa.read();
      }
      LoRa.parsePacket();
      return 0;
    }

    size_t idx = 0;
    while (LoRa.available() && idx < (size_t)packet_size) {
      out_buf[idx++] = (uint8_t)LoRa.read();
    }

    int rssi = LoRa.packetRssi();
    if (rssi < -128) rssi = -128;
    if (rssi > 127)  rssi = 127;
    last_rssi_ = (int8_t)rssi;

    float snr = LoRa.packetSnr();
    int snr_i = (int)(snr >= 0 ? (snr + 0.5f) : (snr - 0.5f));
    if (snr_i < -128) snr_i = -128;
    if (snr_i > 127)  snr_i = 127;
    last_snr_ = (int8_t)snr_i;

    // Volver a escuchar enseguida
    LoRa.parsePacket();
    return idx;
  }

  void sleep() override {
    LoRa.sleep();
  }

  int8_t lastRssi() const override { return last_rssi_; }
  int8_t lastSnr() const override { return last_snr_; }

 private:
  int ss_pin_;
  int rst_pin_;
  int dio0_pin_;
  int8_t last_rssi_;
  int8_t last_snr_;
};
#endif  // ARDUINO && USE_RADIO_LORA

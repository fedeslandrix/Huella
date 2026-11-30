#pragma once
#ifdef ARDUINO
#include <Arduino.h>
#include <string.h>
#include "radio.h"
#include "stream_framer.h"

// Implementacion de IRadio sobre puerto serie (115200 8N1) para Wokwi y pruebas cruzadas (§1).
// Envia bytes crudos de la trama binaria y usa StreamFramer para re-sincronizar en recepcion.
class RadioSim : public IRadio {
 public:
  explicit RadioSim(Stream& stream)
      : stream_(stream), last_rssi_(-70), last_snr_(9) {
    stream_framer_init(&framer_);
  }

  bool begin() override {
    stream_framer_init(&framer_);
    return true;
  }

  bool send(const uint8_t* data, size_t len) override {
    if (!data || len == 0) return false;
    size_t written = stream_.write(data, len);
    stream_.flush();
    return written == len;
  }

  size_t receive(uint8_t* out_buf, size_t max_len) override {
    while (stream_.available() > 0) {
      uint8_t b = (uint8_t)stream_.read();
      const uint8_t* frame_ptr = nullptr;
      uint8_t frame_len = 0;
      if (stream_framer_push(&framer_, b, &frame_ptr, &frame_len)) {
        if (out_buf && max_len >= frame_len) {
          memcpy(out_buf, frame_ptr, frame_len);
          return frame_len;
        }
        return 0;
      }
    }
    return 0;
  }

  void sleep() override {
    // En simulacion serie no se apaga el UART
  }

  int8_t lastRssi() const override { return last_rssi_; }
  int8_t lastSnr() const override { return last_snr_; }

 private:
  Stream& stream_;
  StreamFramer framer_;
  int8_t last_rssi_;
  int8_t last_snr_;
};
#endif  // ARDUINO

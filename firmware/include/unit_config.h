#pragma once
// Configuracion centralizada de la Unidad del Usuario (ESP32 Wemos D1 R32 - Grupo 5).
// Todos los pines y flags se pueden ajustar aca el dia de la presentacion
// o sobreescribir con -D en platformio.ini sin tocar el codigo fuente.

#ifndef UNIT_DEV_ID
#define UNIT_DEV_ID 0x0501  // DEV_ID del collar vinculado ((grupo << 8) | collar)
#endif

// Transporte de radio hacia el collar:
// 0 = RadioSim (UART a 115200 8N1 para Wokwi / pruebas por serie)
// 1 = RadioLoRa (Modulo fisico SX1278 Ra-01 433 MHz por SPI)
#ifndef USE_RADIO_LORA
#define USE_RADIO_LORA 0
#endif

// En modo RadioSim:
// 0 = RadioSim por Serial2 (GPIO 16 RX2 / GPIO 17 TX2) y logs legibles por Serial (USB)
// 1 = RadioSim por Serial (USB) y sin logs por Serial (para puente RFC2217 directo en Wokwi)
#ifndef UNIT_RADIOSIM_ON_SERIAL0
#define UNIT_RADIOSIM_ON_SERIAL0 0
#endif

// BLE GATT Server (Perfil Ovenbird BLE v1 ob.lora.unit):
// 1 = Activado (para placa ESP32 real con la app Ovenbird Smart)
// 0 = Desactivado (opcional en Wokwi, ya que Wokwi no simula Bluetooth)
#ifndef UNIT_ENABLE_BLE
#define UNIT_ENABLE_BLE 1
#endif

// --- Pines del ESP32 (Wemos D1 R32) ---
#ifndef PIN_UNIT_LED
#define PIN_UNIT_LED 2       // LED integrado del ESP32 (encendido = collar_online)
#endif

#ifndef PIN_UNIT_BUZZER
#define PIN_UNIT_BUZZER 25   // Buzzer local de la unidad
#endif

// Pines UART2 para RadioSim cuando UNIT_RADIOSIM_ON_SERIAL0 == 0
#ifndef PIN_UNIT_SIM_RX
#define PIN_UNIT_SIM_RX 16
#endif

#ifndef PIN_UNIT_SIM_TX
#define PIN_UNIT_SIM_TX 17
#endif

// Pines SPI del modulo LoRa SX1278 Ra-01 en ESP32 (ademas de SCK=18, MISO=19, MOSI=23)
#ifndef PIN_UNIT_LORA_SS
#define PIN_UNIT_LORA_SS 5
#endif

#ifndef PIN_UNIT_LORA_RST
#define PIN_UNIT_LORA_RST 14
#endif

#ifndef PIN_UNIT_LORA_DIO0
#define PIN_UNIT_LORA_DIO0 26
#endif

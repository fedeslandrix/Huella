#pragma once
// Configuracion centralizada del Collar (Grupo 5: history-routes).
// Todos los pines y flags se pueden cambiar aca 
// o sobreescribir con -D en platformio.ini sin tocar el codigo fuente.

#ifndef COLLAR_DEV_ID
#define COLLAR_DEV_ID 0x0501  // (numero_grupo << 8) | numero_collar
#endif

// Version de firmware reportada en TLV 0x01 FW_VERSION
#define COLLAR_FW_MAJOR 1
#define COLLAR_FW_MINOR 0
#define COLLAR_FW_PATCH 0

// Transporte de radio: 0 = RadioSim (Serial 115200 8N1 para Wokwi), 1 = RadioLoRa (SX1278 real)
#ifndef USE_RADIO_LORA
#define USE_RADIO_LORA 0
#endif

// Fuente de GPS:
// 0 = Ruta NMEA simulada (nmea_route -> TinyGPS++)
// 1 = Modulo GPS fisico (ej. NEO-6M por UART a GPS_BAUD)
#ifndef USE_REAL_GPS
#define USE_REAL_GPS 0
#endif
#ifndef GPS_BAUD
#define GPS_BAUD 9600UL
#endif

// 0 = SoftwareSerial en PIN_GPS_RX / PIN_GPS_TX (pines D3/D4)
// 1 = UART hardware Serial (D0/D1, solo valido con USE_RADIO_LORA=1)
#ifndef GPS_USE_HW_SERIAL
#define GPS_USE_HW_SERIAL 0
#endif

#ifndef PIN_GPS_RX
#define PIN_GPS_RX 3   // Conectar al TX del modulo GPS (NEO-6M)
#endif

#ifndef PIN_GPS_TX
#define PIN_GPS_TX 4   // Conectar al RX del modulo GPS (NEO-6M)
#endif

// Modo de recepcion del collar (§3.2 y §4.1):
// 0 = Ventana RX de 500 ms post-TX (ahorro de energia / interoperabilidad completa)
// 1 = Escucha continua
#ifndef COLLAR_ESCUCHA_CONTINUA
#define COLLAR_ESCUCHA_CONTINUA 0
#endif

// Tiempos del protocolo
#define COLLAR_DEFAULT_INTERVAL_S  15     // Intervalo inicial de reporte (5..3600 s)
#define COLLAR_RX_WINDOW_MS        500UL  // Ventana RX post-TX y extension por comando (§4.1)

// Logs de diagnostico por SoftwareSerial (para no ensuciar el UART de RadioSim)
#ifndef LOG_ENABLED
#define LOG_ENABLED 1
#endif

// Medicion de bateria:
// 0 = Sin sensor fisico -> reporta 0xFF (desconocida, conforme a §3.2 y Perfil BLE v1)
// 1 = Leer tension desde PIN_BATTERY_ADC (divisor resistivo 2:1 para LiPo 3.3V..4.2V)
#ifndef COLLAR_BATTERY_MEASURE
#define COLLAR_BATTERY_MEASURE 0
#endif

#ifndef PIN_BATTERY_ADC
#define PIN_BATTERY_ADC A0
#endif

// --- Pines del Arduino Nano ---
#ifndef PIN_BUZZER
#define PIN_BUZZER 5
#endif

#ifndef PIN_LED
#define PIN_LED 6
#endif

#ifndef PIN_LOG_RX
#define PIN_LOG_RX 7
#endif

#ifndef PIN_LOG_TX
#define PIN_LOG_TX 8
#endif

// Pines SPI del modulo LoRa SX1278 Ra-01 (ademas de SCK=13, MISO=12, MOSI=11 fijos en Nano)
#ifndef PIN_LORA_SS
#define PIN_LORA_SS 10
#endif

#ifndef PIN_LORA_RST
#define PIN_LORA_RST 9
#endif

#ifndef PIN_LORA_DIO0
#define PIN_LORA_DIO0 2
#endif
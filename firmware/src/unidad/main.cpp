#include <Arduino.h>
#include "unit_config.h"
#include "unit_node.h"
#include "ble_bridge.h"
#include "radio_sim.h"
#include "radio_lora.h"

// UUIDs oficiales del Perfil Ovenbird BLE v1 (ob.lora.unit)
#define OB_BLE_PRODUCT_ID       "ob.lora.unit"
#define OB_BLE_PROTO_VERSION    1

#define OB_UUID_STR_SERVICE     "6f76656e-6269-7264-0001-000000000000"
#define OB_UUID_STR_PRODUCT_ID  "6f76656e-6269-7264-0002-000000000000"
#define OB_UUID_STR_DEVICE_UID  "6f76656e-6269-7264-0003-000000000000"
#define OB_UUID_STR_PROTO_VER   "6f76656e-6269-7264-0004-000000000000"
#define OB_UUID_STR_FW_VERSION  "6f76656e-6269-7264-0005-000000000000"
#define OB_UUID_STR_LOCATION    "6f76656e-6269-7264-0010-000000000000"
#define OB_UUID_STR_STATUS      "6f76656e-6269-7264-0011-000000000000"
#define OB_UUID_STR_COMMAND     "6f76656e-6269-7264-0020-000000000000"
#define OB_UUID_STR_COMMAND_ACK "6f76656e-6269-7264-0021-000000000000"

#if UNIT_RADIOSIM_ON_SERIAL0 && !USE_RADIO_LORA
#define ULOG_PRINTF(...) do {} while (0)
#else
#define ULOG_PRINTF(...) Serial.printf(__VA_ARGS__)
#endif

#if USE_RADIO_LORA
static RadioLoRa g_radio(PIN_UNIT_LORA_SS, PIN_UNIT_LORA_RST, PIN_UNIT_LORA_DIO0);
#elif UNIT_RADIOSIM_ON_SERIAL0
static RadioSim g_radio(Serial);
#else
static RadioSim g_radio(Serial2);
#endif

static UnitState g_unit;
static uint32_t g_last_status_refresh_ms = 0;

static void log_ble_payloads() {
  uint8_t loc_buf[BLE_LOCATION_LEN];
  uint8_t st_buf[BLE_STATUS_LEN];
  ble_encode_location(&g_unit.last_ble_location, loc_buf);
  ble_encode_status(&g_unit.last_ble_status, st_buf);

  ULOG_PRINTF("  -> [BLE LOCATION 16B LE]: ");
  for (int i = 0; i < BLE_LOCATION_LEN; i++) ULOG_PRINTF("%02X ", loc_buf[i]);
  ULOG_PRINTF("(lat_e7=%ld, lon_e7=%ld, fix=%u, hdop_x100=0x%04X)\n",
              (long)g_unit.last_ble_location.lat_e7,
              (long)g_unit.last_ble_location.lon_e7,
              (unsigned)g_unit.last_ble_location.fix,
              (unsigned)g_unit.last_ble_location.hdop_x100);

  ULOG_PRINTF("  -> [BLE STATUS   8B LE]:  ");
  for (int i = 0; i < BLE_STATUS_LEN; i++) ULOG_PRINTF("%02X ", st_buf[i]);
  ULOG_PRINTF("(bat=%u%%, rssi=%d, snr=%d, online=%u, ble_seq=%u, age_s=%u)\n",
              (unsigned)g_unit.last_ble_status.battery_pct,
              (int)g_unit.last_ble_status.link_rssi_dbm,
              (int)g_unit.last_ble_status.link_snr_db,
              (unsigned)(g_unit.last_ble_status.flags & 1),
              (unsigned)g_unit.last_ble_status.seq,
              (unsigned)g_unit.last_ble_status.age_s);
}

// Cola thread-safe de un comando recibido desde el callback de escritura BLE
static volatile bool g_ble_cmd_pending = false;
static BleCommand g_ble_cmd_in;

#if UNIT_ENABLE_BLE
#include <esp_mac.h>
#include <BLEDevice.h>
#include <BLEServer.h>
#include <BLEUtils.h>
#include <BLE2902.h>

static BLEServer*         g_ble_server         = nullptr;
static BLECharacteristic* g_chr_fw             = nullptr;
static BLECharacteristic* g_chr_location       = nullptr;
static BLECharacteristic* g_chr_status         = nullptr;
static BLECharacteristic* g_chr_cmd_ack        = nullptr;
static volatile bool      g_ble_connected      = false;
static volatile bool      g_ble_just_connected = false;

static void update_ble_characteristics(bool notify_subscribers) {
  if (!g_chr_location || !g_chr_status || !g_chr_fw) return;

  uint8_t loc_buf[BLE_LOCATION_LEN];
  uint8_t st_buf[BLE_STATUS_LEN];
  ble_encode_location(&g_unit.last_ble_location, loc_buf);
  ble_encode_status(&g_unit.last_ble_status, st_buf);

  g_chr_fw->setValue((uint8_t*)g_unit.fw_version_str, strlen(g_unit.fw_version_str));
  g_chr_location->setValue(loc_buf, BLE_LOCATION_LEN);
  g_chr_status->setValue(st_buf, BLE_STATUS_LEN);

  if (notify_subscribers && g_ble_connected) {
    g_chr_location->notify();
    g_chr_status->notify();
  }
}

class UnitServerCallbacks : public BLEServerCallbacks {
  void onConnect(BLEServer* server) override {
    g_ble_connected      = true;
    g_ble_just_connected = true;
    ULOG_PRINTF("[UNIDAD-BLE] Central conectado\n");
  }

  void onDisconnect(BLEServer* server) override {
    g_ble_connected = false;
    ULOG_PRINTF("[UNIDAD-BLE] Central desconectado, reanudando publicidad\n");
    BLEDevice::startAdvertising();
  }
};

class CommandWriteCallbacks : public BLECharacteristicCallbacks {
  void onWrite(BLECharacteristic* chr) override {
    uint8_t* data = chr->getData();
    size_t len    = chr->getLength();
    BleCommand parsed;
    if (ble_decode_command(data, len, &parsed)) {
      g_ble_cmd_in      = parsed;
      g_ble_cmd_pending = true;
    } else {
      ULOG_PRINTF("[UNIDAD-BLE] Escritura en COMMAND invalida (%u bytes)\n", (unsigned)len);
    }
  }
};

static UnitServerCallbacks   g_server_cb;
static CommandWriteCallbacks g_cmd_cb;

static void setup_ble_gatt() {
  // Leer MAC BT de 6 bytes en orden de impresion para DEVICE_UID y nombre OB-XXXX
  uint8_t mac[6] = {0};
  esp_read_mac(mac, ESP_MAC_BT);

  char adv_name[16];
  snprintf(adv_name, sizeof(adv_name), "OB-%02X%02X", mac[4], mac[5]);

  BLEDevice::init(adv_name);
  g_ble_server = BLEDevice::createServer();
  g_ble_server->setCallbacks(&g_server_cb);

  // 30 handles alcanza para el servicio y sus 8 caracteristicas + descriptores 0x2902
  BLEService* svc = g_ble_server->createService(BLEUUID(OB_UUID_STR_SERVICE), 32);

  // 1) PRODUCT_ID (read, UTF-8 fijo "ob.lora.unit")
  BLECharacteristic* chr_prod = svc->createCharacteristic(
      OB_UUID_STR_PRODUCT_ID, BLECharacteristic::PROPERTY_READ);
  chr_prod->setValue(OB_BLE_PRODUCT_ID);

  // 2) DEVICE_UID (read, 6 bytes MAC en orden de impresion)
  BLECharacteristic* chr_uid = svc->createCharacteristic(
      OB_UUID_STR_DEVICE_UID, BLECharacteristic::PROPERTY_READ);
  chr_uid->setValue(mac, 6);

  // 3) PROTO_VERSION (read, uint8 = 1)
  BLECharacteristic* chr_proto = svc->createCharacteristic(
      OB_UUID_STR_PROTO_VER, BLECharacteristic::PROPERTY_READ);
  uint8_t proto_ver = OB_BLE_PROTO_VERSION;
  chr_proto->setValue(&proto_ver, 1);

  // 4) FW_VERSION (read, UTF-8 max 16 bytes)
  g_chr_fw = svc->createCharacteristic(
      OB_UUID_STR_FW_VERSION, BLECharacteristic::PROPERTY_READ);

  // 5) LOCATION (read, notify, 16 bytes)
  g_chr_location = svc->createCharacteristic(
      OB_UUID_STR_LOCATION,
      BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY);
  g_chr_location->addDescriptor(new BLE2902());

  // 6) STATUS (read, notify, 8 bytes)
  g_chr_status = svc->createCharacteristic(
      OB_UUID_STR_STATUS,
      BLECharacteristic::PROPERTY_READ | BLECharacteristic::PROPERTY_NOTIFY);
  g_chr_status->addDescriptor(new BLE2902());

  // 7) COMMAND (write, 5 bytes)
  BLECharacteristic* chr_cmd = svc->createCharacteristic(
      OB_UUID_STR_COMMAND, BLECharacteristic::PROPERTY_WRITE);
  chr_cmd->setCallbacks(&g_cmd_cb);

  // 8) COMMAND_ACK (notify, 3 bytes)
  g_chr_cmd_ack = svc->createCharacteristic(
      OB_UUID_STR_COMMAND_ACK, BLECharacteristic::PROPERTY_NOTIFY);
  g_chr_cmd_ack->addDescriptor(new BLE2902());

  update_ble_characteristics(false);
  svc->start();

  // Publicidad BLE con nombre OB-XXXX, UUID de servicio e intervalo entre 100 y 500 ms
  BLEAdvertising* adv = BLEDevice::getAdvertising();
  adv->addServiceUUID(OB_UUID_STR_SERVICE);
  adv->setScanResponse(true);
  adv->setMinInterval(160);  // 100 ms (en unidades de 0.625 ms)
  adv->setMaxInterval(400);  // 250 ms
  BLEDevice::startAdvertising();

  ULOG_PRINTF("[UNIDAD-BLE] Anunciando como %s (UID %02X:%02X:%02X:%02X:%02X:%02X)\n",
              adv_name, mac[0], mac[1], mac[2], mac[3], mac[4], mac[5]);
}
#endif  // UNIT_ENABLE_BLE

void setup() {
  pinMode(PIN_UNIT_LED, OUTPUT);
  pinMode(PIN_UNIT_BUZZER, OUTPUT);
  digitalWrite(PIN_UNIT_LED, LOW);
  digitalWrite(PIN_UNIT_BUZZER, LOW);

  Serial.begin(RADIOSIM_BAUD);
#if !USE_RADIO_LORA && !UNIT_RADIOSIM_ON_SERIAL0
  Serial2.begin(RADIOSIM_BAUD, SERIAL_8N1, PIN_UNIT_SIM_RX, PIN_UNIT_SIM_TX);
#endif

  unit_init(&g_unit, UNIT_DEV_ID);
  while (!g_radio.begin()) {
    ULOG_PRINTF("[UNIDAD] ERROR: fallo inicializacion de radio LoRa, reintentando...\n");
    for (int i = 0; i < 5; i++) {
      digitalWrite(PIN_UNIT_LED, HIGH);
      delay(150);
      digitalWrite(PIN_UNIT_LED, LOW);
      delay(150);
    }
  }
  ULOG_PRINTF("[UNIDAD] Radio inicializado OK\n");

  ULOG_PRINTF("[UNIDAD] Inicio Grupo 5 | DEV_ID vinculado=0x%04X\n", (unsigned)UNIT_DEV_ID);

#if !defined(UNIT_WOKWI_SELF_DEMO) || (UNIT_WOKWI_SELF_DEMO == 0)
  // Pedir telemetria y FW_VERSION al collar al arrancar (§3.5 REQUEST_TELEMETRY)
  unit_request_telemetry(&g_unit, &g_radio, millis());
#endif

#if UNIT_ENABLE_BLE
  setup_ble_gatt();
#endif
}

void loop() {
  uint32_t now = millis();

  // 1) Si llego un comando desde el callback de escritura BLE, pasarlo a unit_node
  if (g_ble_cmd_pending) {
    BleCommand cmd_copy = g_ble_cmd_in;
    g_ble_cmd_pending   = false;
    ULOG_PRINTF("[UNIDAD] Comando BLE recibido: cmd_id=%u opcode=%u arg=%u\n",
                (unsigned)cmd_copy.cmd_id, (unsigned)cmd_copy.opcode, (unsigned)cmd_copy.arg);
    unit_on_ble_command(&g_unit, &g_radio, &cmd_copy, now);
  }

  // 2) Recibir tramas del collar por LoRa / RadioSim
  uint8_t rx_buf[FRAME_MAX_LEN];
  size_t rx_len = g_radio.receive(rx_buf, sizeof(rx_buf));
  if (rx_len > 0) {
    unit_on_rx_frame(&g_unit, &g_radio, rx_buf, rx_len, now, 0 /* ts Unix desconocido sin RTC */);
    ULOG_PRINTF("[UNIDAD] Trama RX del collar (%u bytes) | online=%d | ble_seq=%u | bat=%u%%\n",
                (unsigned)rx_len, (int)g_unit.collar_online,
                (unsigned)g_unit.ble_seq, (unsigned)g_unit.last_ble_status.battery_pct);
    log_ble_payloads();
  }

#if defined(UNIT_WOKWI_SELF_DEMO) && (UNIT_WOKWI_SELF_DEMO == 1)
  // En Wokwi (cuando se simula el ESP32 solo), inyectar cada 10 s una trama de telemetria
  // de la ruta del collar + un comando BLE para ver en el monitor serie de Wokwi toda la conversion
  static uint32_t s_last_demo_ms = 0;
  static uint16_t s_demo_seq = 0;
  if (s_demo_seq == 0 || (uint32_t)(now - s_last_demo_ms) >= 10000UL) {
    s_last_demo_ms = now;
    // Simular escritura BLE COMMAND find_me 5s en el primer ciclo
    if (s_demo_seq == 0) {
      BleCommand demo_cmd = { 1, BLE_OP_FIND_ME, 5 };
      ULOG_PRINTF("\n[WOKWI-DEMO] 1) App BLE escribe COMMAND (5B LE): cmd_id=1 opcode=1 (find_me) arg=5s\n");
      unit_on_ble_command(&g_unit, &g_radio, &demo_cmd, now);
    }
    TelemetryMsg demo_t = {};
    demo_t.dev_id      = UNIT_DEV_ID;
    demo_t.seq         = s_demo_seq;
    demo_t.flags       = telem_make_flags(GPS_FIX_3D, false, false, s_demo_seq < 3);
    demo_t.lat_e6      = -38005500L + (int32_t)(s_demo_seq * 400L);
    demo_t.lon_e6      = -57542600L + (int32_t)(s_demo_seq * 500L);
    demo_t.battery_pct = 95;
    demo_t.fix_age_s   = 0;
    demo_t.has_fw_version = (s_demo_seq < 3);
    demo_t.fw_major = 1; demo_t.fw_minor = 0; demo_t.fw_patch = 0;

    uint8_t demo_raw[FRAME_MAX_LEN];
    size_t demo_len = telemetry_encode(&demo_t, demo_raw, sizeof(demo_raw));
    ULOG_PRINTF("\n[WOKWI-DEMO] 2) Llega Telemetria LoRa del Collar SEQ=%u (%u bytes BE)\n",
                (unsigned)s_demo_seq, (unsigned)demo_len);
    unit_on_rx_frame(&g_unit, &g_radio, demo_raw, demo_len, now, 1731180000UL + s_demo_seq * 10UL);
    log_ble_payloads();

    if (s_demo_seq == 0) {
      // Simular recepcion del ACK LoRa del collar al comando FIND_ME recién disparado
      AckMsg demo_ack = { UNIT_DEV_ID, 1, CMD_FIND_ME, ACK_OK };
      uint8_t ack_raw[FRAME_MAX_LEN];
      size_t ack_len = ack_encode(&demo_ack, ack_raw, sizeof(ack_raw));
      unit_on_rx_frame(&g_unit, &g_radio, ack_raw, ack_len, now + 20, 1731180000UL);
      if (g_unit.has_pending_ble_ack) {
        g_unit.has_pending_ble_ack = false;
        uint8_t back[BLE_COMMAND_ACK_LEN];
        ble_encode_command_ack(&g_unit.pending_ble_ack, back);
        ULOG_PRINTF("  -> [BLE COMMAND_ACK 3B LE]: %02X %02X %02X (cmd_id=%u, result=%u OK)\n",
                    back[0], back[1], back[2],
                    (unsigned)g_unit.pending_ble_ack.cmd_id,
                    (unsigned)g_unit.pending_ble_ack.result);
      }
    }
    s_demo_seq++;
  }
#endif

  // 3) Actualizar timers de la unidad (collar_online, age_s y reintentos de comandos)
  unit_tick(&g_unit, &g_radio, now);

  // Reflejar collar_online en el LED de la unidad
  digitalWrite(PIN_UNIT_LED, g_unit.collar_online ? HIGH : LOW);

#if UNIT_ENABLE_BLE
  // Si un telefono se acaba de conectar, enviarle enseguida el ultimo valor conocido
  // y pedir telemetria actualizada al collar (sin generar COMMAND_ACK BLE)
  if (g_ble_just_connected) {
    g_ble_just_connected = false;
    update_ble_characteristics(true);
#if !defined(UNIT_WOKWI_SELF_DEMO) || (UNIT_WOKWI_SELF_DEMO == 0)
    unit_request_telemetry(&g_unit, &g_radio, now);
#endif
  }

  // Si llego nueva telemetria del collar, actualizar y notificar LOCATION y STATUS
  if (g_unit.ble_notify_pending) {
    g_unit.ble_notify_pending        = false;
    g_unit.ble_status_notify_pending = false;
    update_ble_characteristics(true);
  } else if (g_unit.ble_status_notify_pending) {
    // El collar paso a offline: notificar STATUS inmediatamente para que la app se entere
    g_unit.ble_status_notify_pending = false;
    uint8_t st_buf[BLE_STATUS_LEN];
    ble_encode_status(&g_unit.last_ble_status, st_buf);
    if (g_chr_status) {
      g_chr_status->setValue(st_buf, BLE_STATUS_LEN);
      if (g_ble_connected) {
        g_chr_status->notify();
      }
    }
    ULOG_PRINTF("[UNIDAD-BLE] STATUS notificado (collar_online=%u, age_s=%u)\n",
                (unsigned)(g_unit.last_ble_status.flags & 1),
                (unsigned)g_unit.last_ble_status.age_s);
  } else if ((uint32_t)(now - g_last_status_refresh_ms) >= 1000UL) {
    // Mantener age_s y collar_online al dia para lecturas BLE
    g_last_status_refresh_ms = now;
    update_ble_characteristics(false);
  }

  // Si hay un COMMAND_ACK BLE listo (confirmado, ocupado, no soportado o timeout), notificarlo
  if (g_unit.has_pending_ble_ack) {
    g_unit.has_pending_ble_ack = false;
    uint8_t ack_buf[BLE_COMMAND_ACK_LEN];
    ble_encode_command_ack(&g_unit.pending_ble_ack, ack_buf);
    if (g_chr_cmd_ack) {
      g_chr_cmd_ack->setValue(ack_buf, BLE_COMMAND_ACK_LEN);
      if (g_ble_connected) {
        g_chr_cmd_ack->notify();
      }
    }
    ULOG_PRINTF("[UNIDAD-BLE] COMMAND_ACK notificado: cmd_id=%u result=%u\n",
                (unsigned)g_unit.pending_ble_ack.cmd_id,
                (unsigned)g_unit.pending_ble_ack.result);
  }
#endif
}

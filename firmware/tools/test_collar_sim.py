#!/usr/bin/env python3
"""
Panel Web End-to-End: Collar (Wokwi) <-> Unidad (Puente LoRa/BLE) <-> App BLE Ovenbird Smart.
Muestra en vivo en http://localhost:8050 las 3 comunicaciones:
  1) Collar -> Unidad (LoRa Telemetria 0x01 y ACK 0x03 en big-endian, grados * 10^6)
  2) Unidad -> Collar (LoRa Comando 0x02 en big-endian disparado en ventana RX < 100 ms)
  3) Unidad <-> App Movil via BLE GATT v1 (LOCATION 16B LE grados * 10^7, STATUS 8B LE,
     COMMAND 5B LE y COMMAND_ACK 3B LE).
"""

import json
import socket
import struct
import threading
import time
from collections import deque
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urlparse

WOKWI_HOST = "127.0.0.1"
WOKWI_PORT = 4000
WEB_PORT = 8050
DEV_ID = 0x0501
IAC = 0xFF

STATE_LOCK = threading.Lock()
EVENTS = deque(maxlen=100)
CMD_QUEUE = deque()

# Estado interno de la Unidad (espejo exacto de UnitState en unit_node.cpp)
UNIT_STATE = {
    "connected_to_wokwi": False,
    "product_id": "ob.lora.unit",
    "device_uid_hex": "24 6F 28 05 05 01",
    "adv_name": "OB-0501",
    "proto_version": 1,
    "fw_version": "1.0.0",
    "ever_received": False,
    "collar_online": False,
    "last_rx_monotonic": 0.0,
    "known_interval_s": 15,
    "modo_ahorro": False,
    "ble_seq": 0,
    "next_ble_cmd_id": 1,
    "next_lora_cmd_id": 1,
    "seq_history": deque(maxlen=4),
    # Ultimos payloads BLE (little-endian)
    "ble_location_hex": "00 00 00 00 00 00 00 00 FF FF 00 00 00 00 00 00",
    "ble_location_fields": {"lat_e7": 0, "lon_e7": 0, "lat": 0.0, "lon": 0.0, "hdop_x100": 0xFFFF, "fix": 0, "ts": 0},
    "ble_status_hex": "FF 88 00 00 00 00 FF FF",
    "ble_status_fields": {"battery_pct": 255, "rssi": -120, "snr": 0, "collar_online": False, "seq": 0, "age_s": 65535},
    "last_ble_cmd_hex": "-",
    "last_ble_cmd_desc": "Ninguno enviado aun",
    "last_ble_ack_hex": "-",
    "last_ble_ack_desc": "Esperando ACK...",
}


def crc16_ccitt_false(data: bytes) -> int:
    crc = 0xFFFF
    for b in data:
        crc ^= b << 8
        for _ in range(8):
            if crc & 0x8000:
                crc = ((crc << 1) ^ 0x1021) & 0xFFFF
            else:
                crc = (crc << 1) & 0xFFFF
    return crc


def hex_str(data: bytes) -> str:
    return " ".join(f"{b:02X}" for b in data)


def build_lora_command_frame(dev_id: int, lora_cmd_id: int, cmd_code: int, params: bytes) -> bytes:
    total_len = 12 + len(params)
    header_and_body = struct.pack(
        ">BBBHBBB",
        0x01,
        0x02,
        total_len,
        dev_id,
        lora_cmd_id & 0xFF,
        cmd_code & 0xFF,
        len(params),
    ) + params
    crc = crc16_ccitt_false(header_and_body)
    return b"\xAA\x55" + header_and_body + struct.pack(">H", crc)


def refresh_unit_ble_status_locked():
    """Actualiza age_s y collar_online en la caracteristica BLE STATUS (8 bytes LE)."""
    if not UNIT_STATE["ever_received"]:
        return
    elapsed = max(0, int(time.monotonic() - UNIT_STATE["last_rx_monotonic"]))
    age_s = min(65535, elapsed)
    timeout_s = max(2 * UNIT_STATE["known_interval_s"] + 30, 60)
    online = elapsed < timeout_s
    UNIT_STATE["collar_online"] = online

    st = UNIT_STATE["ble_status_fields"]
    st["age_s"] = age_s
    st["collar_online"] = online
    flags = 0x01 if online else 0x00

    # Empaquetar STATUS en little-endian (<BbbBHH)
    raw_st = struct.pack(
        "<BbbBHH",
        st["battery_pct"] & 0xFF,
        st["rssi"],
        st["snr"],
        flags,
        st["seq"] & 0xFFFF,
        age_s & 0xFFFF,
    )
    UNIT_STATE["ble_status_hex"] = hex_str(raw_st)


def enqueue_ble_command(ble_opcode: int, arg: int):
    """Simula que la App Movil escribe 5 bytes little-endian en la caracteristica BLE COMMAND."""
    with STATE_LOCK:
        ble_cmd_id = UNIT_STATE["next_ble_cmd_id"]
        UNIT_STATE["next_ble_cmd_id"] = (ble_cmd_id % 65535) + 1

        # 1) Empaquetar COMMAND BLE (5 bytes little-endian: cmd_id u16, opcode u8, arg u16)
        ble_cmd_bytes = struct.pack("<HBH", ble_cmd_id, ble_opcode & 0xFF, arg & 0xFFFF)
        ble_cmd_hex = hex_str(ble_cmd_bytes)
        op_name = "find_me" if ble_opcode == 1 else ("set_interval" if ble_opcode == 2 else "request_telemetry")
        UNIT_STATE["last_ble_cmd_hex"] = ble_cmd_hex
        UNIT_STATE["last_ble_cmd_desc"] = f"cmd_id={ble_cmd_id}, opcode={ble_opcode} ({op_name}), arg={arg}s"

        # 2) La Unidad traduce COMMAND BLE (LE) -> Trama Comando LoRa (BE)
        lora_cid = UNIT_STATE["next_lora_cmd_id"]
        UNIT_STATE["next_lora_cmd_id"] = (lora_cid % 255) + 1

        if ble_opcode == 1:  # BLE find_me (1) -> LoRa FIND_ME (0x02, u8)
            lora_code = 0x02
            params = struct.pack(">B", max(0, min(60, arg)))
            lora_name = f"FIND_ME ({arg}s)"
        elif ble_opcode == 2:  # BLE set_interval (2) -> LoRa SET_INTERVAL (0x01, u16 BE)
            lora_code = 0x01
            params = struct.pack(">H", max(5, min(3600, arg)))
            lora_name = f"SET_INTERVAL ({arg}s)"
        else:  # REQUEST_TELEMETRY (0x03)
            lora_code = 0x03
            params = b""
            lora_name = "REQUEST_TELEMETRY"

        lora_frame = build_lora_command_frame(DEV_ID, lora_cid, lora_code, params)
        CMD_QUEUE.append({
            "ble_cmd_id": ble_cmd_id,
            "ble_opcode": ble_opcode,
            "ble_cmd_hex": ble_cmd_hex,
            "lora_cmd_id": lora_cid,
            "lora_code": lora_code,
            "arg": arg,
            "desc": lora_name,
            "lora_frame": lora_frame,
        })

        EVENTS.appendleft({
            "time": time.strftime("%H:%M:%S"),
            "kind": "BLE_WRITE",
            "title": f"[1/4 App BLE -> Unidad] Escritura en caracteristica COMMAND (5 B Little-Endian)",
            "summary": f"App envio cmd_id={ble_cmd_id}, opcode={ble_opcode} ({op_name}), arg={arg}s -> Unidad lo encolo como LoRa CMD_ID={lora_cid} ({lora_name}) esperando ventana RX de 500 ms del collar.",
            "lora_hex": hex_str(lora_frame),
            "ble_hex": f"COMMAND (5B LE): {ble_cmd_hex}",
        })


def process_rx_lora_frame_locked(raw: bytes, sock: socket.socket):
    ver, ftype, total_len, dev_id = struct.unpack(">BBBH", raw[2:7])
    body = raw[7:-2]
    rx_crc = struct.unpack(">H", raw[-2:])[0]
    ts_str = time.strftime("%H:%M:%S")
    raw_hex = hex_str(raw)

    if ftype == 0x01 and len(body) >= 14:
        seq, flags, lat_e6, lon_e6, bat, fix_age = struct.unpack(">HBiibH", body[:14])
        lora_fix = flags & 0x03
        escucha = int(bool(flags & (1 << 2)))
        ahorro = int(bool(flags & (1 << 3)))
        reinicio = int(bool(flags & (1 << 4)))

        # Deduplicacion en la Unidad (§4.3)
        if reinicio:
            UNIT_STATE["seq_history"].clear()
        elif seq in UNIT_STATE["seq_history"]:
            return
        UNIT_STATE["seq_history"].append(seq)

        hdop_x100 = 0xFFFF
        tlvs = []
        pos = 14
        while pos + 2 <= len(body):
            t = body[pos]
            l = body[pos + 1]
            v = body[pos + 2 : pos + 2 + l]
            if t == 0x01 and l == 3:
                fw_str = f"{v[0]}.{v[1]}.{v[2]}"
                UNIT_STATE["fw_version"] = fw_str
                tlvs.append(f"FW_VERSION={fw_str}")
            elif t == 0x20 and l == 3:
                sats, hdop_x100 = struct.unpack(">BH", v)
                tlvs.append(f"GPS_QUALITY(sats={sats}, hdop={hdop_x100/100.0:.2f})")
            pos += 2 + l

        # --- CONVERSION EN LA UNIDAD: LoRa (BE, 10^6, fix 0/1/2) -> BLE (LE, 10^7, fix 0/2/3) ---
        ble_fix = 3 if lora_fix == 2 else (2 if lora_fix == 1 else 0)
        lat_e7 = (lat_e6 * 10) if ble_fix != 0 else 0
        lon_e7 = (lon_e6 * 10) if ble_fix != 0 else 0
        unix_ts = int(time.time())

        ble_loc_bytes = struct.pack("<iiHBBI", lat_e7, lon_e7, hdop_x100, ble_fix, 0, unix_ts)
        ble_loc_hex = hex_str(ble_loc_bytes)

        UNIT_STATE["ever_received"] = True
        UNIT_STATE["collar_online"] = True
        UNIT_STATE["last_rx_monotonic"] = time.monotonic()
        UNIT_STATE["modo_ahorro"] = bool(ahorro)
        UNIT_STATE["ble_seq"] = (UNIT_STATE["ble_seq"] + 1) & 0xFFFF

        rssi_sim = -72
        snr_sim = 9
        ble_st_bytes = struct.pack(
            "<BbbBHH",
            bat & 0xFF,
            rssi_sim,
            snr_sim,
            0x01,  # collar_online = true
            UNIT_STATE["ble_seq"],
            0,     # age_s = 0 recien recibido
        )
        ble_st_hex = hex_str(ble_st_bytes)

        UNIT_STATE["ble_location_hex"] = ble_loc_hex
        UNIT_STATE["ble_location_fields"] = {
            "lat_e7": lat_e7,
            "lon_e7": lon_e7,
            "lat": lat_e6 / 1_000_000.0,
            "lon": lon_e6 / 1_000_000.0,
            "hdop_x100": hdop_x100,
            "fix": ble_fix,
            "ts": unix_ts,
        }
        UNIT_STATE["ble_status_hex"] = ble_st_hex
        UNIT_STATE["ble_status_fields"] = {
            "battery_pct": bat & 0xFF,
            "rssi": rssi_sim,
            "snr": snr_sim,
            "collar_online": True,
            "seq": UNIT_STATE["ble_seq"],
            "age_s": 0,
        }

        tlv_txt = (" | " + ", ".join(tlvs)) if tlvs else ""
        EVENTS.appendleft({
            "time": ts_str,
            "kind": "TELEM_AND_BLE",
            "title": f"[Collar -> Unidad LoRa] Telemetria SEQ={seq}  ===>  [Unidad -> App BLE] Notify LOCATION + STATUS",
            "summary": (
                f"LoRa BE: lat_e6={lat_e6}, lon_e6={lon_e6}, fix={lora_fix}, bat={bat}%, REINICIO={reinicio}{tlv_txt}  -->  "
                f"Convertido a BLE LE: lat_e7={lat_e7}, lon_e7={lon_e7}, fix={ble_fix}, ble_seq={UNIT_STATE['ble_seq']}, online=true"
            ),
            "lora_hex": f"LoRa RX ({total_len}B BE): {raw_hex}",
            "ble_hex": f"BLE LOCATION (16B LE): {ble_loc_hex}  |  BLE STATUS (8B LE): {ble_st_hex}",
        })

        # Si hay comando encolado en la Unidad, el collar acaba de abrir su ventana RX de 500 ms:
        # dispararlo de inmediato (<10 ms)!
        if CMD_QUEUE:
            item = CMD_QUEUE[0]
            sock.sendall(item["lora_frame"].replace(b"\xFF", b"\xFF\xFF"))
            EVENTS.appendleft({
                "time": time.strftime("%H:%M:%S"),
                "kind": "TX_CMD",
                "title": f"[2/4 Unidad -> Collar LoRa] Comando disparado en ventana RX (<100 ms): {item['desc']}",
                "summary": f"La Unidad detecto la telemetria del collar y envio el comando LoRa CMD_ID={item['lora_cmd_id']} (originado por BLE cmd_id={item['ble_cmd_id']}).",
                "lora_hex": f"LoRa TX ({len(item['lora_frame'])}B BE): {hex_str(item['lora_frame'])}",
                "ble_hex": f"Origen BLE COMMAND (5B LE): {item['ble_cmd_hex']}",
            })

    elif ftype == 0x03 and len(body) == 3:
        lora_cmd_id, cmd_code, lora_result = struct.unpack(">BBB", body)
        UNIT_STATE["last_rx_monotonic"] = time.monotonic()
        UNIT_STATE["collar_online"] = True

        ble_cmd_id = lora_cmd_id
        if CMD_QUEUE and CMD_QUEUE[0]["lora_cmd_id"] == lora_cmd_id:
            matched = CMD_QUEUE.popleft()
            ble_cmd_id = matched["ble_cmd_id"]
            if lora_result == 0 and matched["lora_code"] == 0x01:
                UNIT_STATE["known_interval_s"] = matched["arg"]

        # Traducir ACK LoRa (0x00 OK) -> BLE COMMAND_ACK (3 bytes LE: cmd_id u16, result u8)
        ble_res = 0 if lora_result == 0 else 2
        ble_ack_bytes = struct.pack("<HB", ble_cmd_id & 0xFFFF, ble_res)
        ble_ack_hex = hex_str(ble_ack_bytes)

        res_names = {0: "0 (OK)", 1: "1 (BUSY)", 2: "2 (UNSUPPORTED)", 3: "3 (NO_RESPONSE)"}
        cmd_names = {1: "SET_INTERVAL", 2: "FIND_ME", 3: "REQUEST_TELEMETRY"}

        UNIT_STATE["last_ble_ack_hex"] = ble_ack_hex
        UNIT_STATE["last_ble_ack_desc"] = f"cmd_id={ble_cmd_id}, result={res_names.get(ble_res, str(ble_res))}"

        EVENTS.appendleft({
            "time": ts_str,
            "kind": "ACK_AND_BLE",
            "title": f"[3/4 Collar -> Unidad LoRa] ACK CMD_ID={lora_cmd_id}  ===>  [4/4 Unidad -> App BLE] Notify COMMAND_ACK",
            "summary": (
                f"El Collar ejecuto {cmd_names.get(cmd_code, 'CMD')} y respondio ACK LoRa (RESULT=0x{lora_result:02X})  -->  "
                f"La Unidad notifico por BLE COMMAND_ACK (cmd_id={ble_cmd_id}, result={res_names.get(ble_res)})"
            ),
            "lora_hex": f"LoRa RX ACK (12B BE): {raw_hex}",
            "ble_hex": f"BLE COMMAND_ACK (3B LE): {ble_ack_hex}",
        })


class TelnetStripper:
    def __init__(self):
        self.state = "DATA"
        self.sub_prev_iac = False

    def feed(self, chunk: bytes) -> bytes:
        out = bytearray()
        for b in chunk:
            if self.state == "DATA":
                if b == IAC:
                    self.state = "IAC"
                else:
                    out.append(b)
            elif self.state == "IAC":
                if b == IAC:
                    out.append(0xFF)
                    self.state = "DATA"
                elif b == 250:
                    self.state = "SB"
                    self.sub_prev_iac = False
                elif b in (251, 252, 253, 254):
                    self.state = "OPT"
                else:
                    self.state = "DATA"
            elif self.state == "OPT":
                self.state = "DATA"
            elif self.state == "SB":
                if self.sub_prev_iac:
                    if b == 240:
                        self.state = "DATA"
                    self.sub_prev_iac = (b == IAC)
                else:
                    self.sub_prev_iac = (b == IAC)
        return bytes(out)


def wokwi_worker():
    while True:
        try:
            with socket.create_connection((WOKWI_HOST, WOKWI_PORT), timeout=2.0) as sock:
                sock.settimeout(0.5)
                with STATE_LOCK:
                    UNIT_STATE["connected_to_wokwi"] = True
                print(f"[OK] Conectado a Wokwi en {WOKWI_HOST}:{WOKWI_PORT}", flush=True)
                stripper = TelnetStripper()
                buf = bytearray()

                while True:
                    try:
                        chunk = sock.recv(256)
                        if not chunk:
                            with STATE_LOCK:
                                UNIT_STATE["connected_to_wokwi"] = False
                            break
                        buf.extend(stripper.feed(chunk))
                    except socket.timeout:
                        continue

                    while len(buf) > 0:
                        if buf[0] != 0xAA:
                            del buf[0]
                            continue
                        if len(buf) >= 2 and buf[1] != 0x55:
                            del buf[0]
                            continue
                        if len(buf) < 5:
                            break
                        expected_len = buf[4]
                        if expected_len < 12 or expected_len > 64:
                            del buf[0]
                            continue
                        if len(buf) < expected_len:
                            break

                        candidate = bytes(buf[:expected_len])
                        rx_crc = struct.unpack(">H", candidate[-2:])[0]
                        calc_crc = crc16_ccitt_false(candidate[2:-2])
                        if rx_crc != calc_crc:
                            del buf[0]
                            continue

                        del buf[:expected_len]
                        with STATE_LOCK:
                            process_rx_lora_frame_locked(candidate, sock)
        except OSError:
            with STATE_LOCK:
                UNIT_STATE["connected_to_wokwi"] = False
            time.sleep(1.0)


HTML_PAGE = """<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8"/>
<title>Prueba Integral Collar <-> Unidad <-> BLE (Grupo 5)</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: system-ui, sans-serif; background:#0b1120; color:#e2e8f0; margin:0; padding:20px; }
  .top { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:12px; margin-bottom:16px; }
  .badge { padding:6px 12px; border-radius:999px; font-weight:700; font-size:13px; }
  .on { background:#14532d; color:#86efac; }
  .off { background:#7f1d1d; color:#fca5a5; }
  .grid { display:grid; grid-template-columns: repeat(auto-fit, minmax(310px, 1fr)); gap:12px; margin-bottom:16px; }
  .card { background:#1e293b; border:1px solid #334155; border-radius:8px; padding:14px; }
  .card h3 { margin:0 0 8px 0; font-size:14px; color:#38bdf8; text-transform:uppercase; letter-spacing:0.5px; }
  .kv { font-size:13px; line-height:1.6; color:#cbd5e1; }
  .hexbox { font-family: monospace; font-size:12px; background:#0f172a; padding:7px 9px; border-radius:4px; color:#fde047; margin-top:6px; word-break:break-all; }
  .btns { display:flex; gap:8px; flex-wrap:wrap; margin-bottom:16px; }
  button { background:#2563eb; color:#fff; border:0; padding:10px 14px; border-radius:6px; cursor:pointer; font-weight:600; font-size:13px; }
  button:hover { background:#1d4ed8; }
  .ev { background:#1e293b; border-left:4px solid #38bdf8; padding:12px 16px; border-radius:6px; margin-bottom:10px; }
  .ev.ACK_AND_BLE { border-left-color:#22c55e; background:#132a20; }
  .ev.TX_CMD { border-left-color:#f59e0b; }
  .ev.BLE_WRITE { border-left-color:#a855f7; }
  .head { font-weight:700; margin-bottom:6px; color:#f8fafc; }
  .hex { font-family: monospace; font-size:12px; color:#94a3b8; margin-top:4px; word-break:break-all; }
  .blehex { font-family: monospace; font-size:12px; color:#86efac; margin-top:3px; word-break:break-all; }
</style>
</head>
<body>
  <div class="top">
    <div>
      <h2 style="margin:0 0 4px 0;">Prueba Punta a Punta: Collar (0x0501) ↔ Unidad ↔ Perfil BLE v1 (ob.lora.unit)</h2>
      <small style="color:#94a3b8">Simulación en vivo de las 3 interfaces: LoRa RX, LoRa TX en ventana de 500 ms y servidor GATT BLE Little-Endian</small>
    </div>
    <span id="status" class="badge off">Conectando a Wokwi:4000...</span>
  </div>

  <!-- Tarjetas de estado en vivo del Servidor GATT BLE de la Unidad -->
  <div class="grid">
    <div class="card">
      <h3>BLE GATT · Identidad Fija + Estado</h3>
      <div class="kv" id="ble_ident">Cargando...</div>
    </div>
    <div class="card">
      <h3>BLE GATT · LOCATION (0x0010 · 16 B Little-Endian)</h3>
      <div class="kv" id="ble_loc">Cargando...</div>
      <div class="hexbox" id="ble_loc_hex">-</div>
    </div>
    <div class="card">
      <h3>BLE GATT · STATUS (0x0011 · 8 B Little-Endian)</h3>
      <div class="kv" id="ble_st">Cargando...</div>
      <div class="hexbox" id="ble_st_hex">-</div>
    </div>
    <div class="card">
      <h3>BLE GATT · COMMAND (0x0020) & COMMAND_ACK (0x0021)</h3>
      <div class="kv" id="ble_cmd">Cargando...</div>
      <div class="hexbox" id="ble_cmd_hex">-</div>
      <div class="hexbox" id="ble_ack_hex" style="color:#86efac;">-</div>
    </div>
  </div>

  <div class="btns">
    <button onclick="sendBleCmd(1, 5)">App BLE -> COMMAND: find_me 5s (opcode=1)</button>
    <button onclick="sendBleCmd(1, 0)">App BLE -> COMMAND: find_me 0s (apagar)</button>
    <button onclick="sendBleCmd(2, 5)">App BLE -> COMMAND: set_interval 5s (opcode=2)</button>
    <button onclick="sendBleCmd(2, 15)">App BLE -> COMMAND: set_interval 15s (normal)</button>
    <button onclick="sendBleCmd(2, 120)">App BLE -> COMMAND: set_interval 120s (modo ahorro)</button>
    <button onclick="sendBleCmd(3, 0)">Unidad -> REQUEST_TELEMETRY</button>
  </div>

  <div id="list"></div>

<script>
async function sendBleCmd(opcode, arg) {
  await fetch(`/api/cmd?opcode=${opcode}&arg=${arg}`, { method: 'POST' });
  refresh();
}
async function refresh() {
  try {
    const r = await fetch('/api/state');
    const data = await r.json();
    const u = data.unit;
    const st = document.getElementById('status');
    if (u.connected_to_wokwi) {
      st.className = 'badge on';
      st.textContent = 'Wokwi Conectado (127.0.0.1:4000)';
    } else {
      st.className = 'badge off';
      st.textContent = 'Esperando Wokwi en puerto 4000 (Dale Play en VS Code)';
    }

    document.getElementById('ble_ident').innerHTML = `
      <b>Anuncio BLE:</b> ${u.adv_name} (UUID 6f76656e-...-0001-...)<br/>
      <b>PRODUCT_ID (0x0002):</b> "${u.product_id}"<br/>
      <b>DEVICE_UID (0x0003):</b> ${u.device_uid_hex}<br/>
      <b>PROTO_VERSION (0x0004):</b> ${u.proto_version} | <b>FW_VERSION (0x0005):</b> "${u.fw_version}"<br/>
      <b>Cola de comandos en Unidad:</b> ${data.queue_len} pendiente(s)
    `;

    const lf = u.ble_location_fields;
    document.getElementById('ble_loc').innerHTML = `
      <b>lat_e7:</b> ${lf.lat_e7} (${lf.lat.toFixed(6)}°)<br/>
      <b>lon_e7:</b> ${lf.lon_e7} (${lf.lon.toFixed(6)}°)<br/>
      <b>fix:</b> ${lf.fix} (0=none, 2=2D, 3=3D) | <b>hdop_x100:</b> 0x${lf.hdop_x100.toString(16).toUpperCase()}<br/>
      <b>ts (Unix UTC):</b> ${lf.ts}
    `;
    document.getElementById('ble_loc_hex').textContent = 'HEX LE (16B): ' + u.ble_location_hex;

    const sf = u.ble_status_fields;
    document.getElementById('ble_st').innerHTML = `
      <b>collar_online (bit 0):</b> <span style="color:${sf.collar_online ? '#4ade80' : '#f87171'};font-weight:700;">${sf.collar_online}</span><br/>
      <b>battery_pct:</b> ${sf.battery_pct}% | <b>RSSI:</b> ${sf.rssi} dBm | <b>SNR:</b> ${sf.snr} dB<br/>
      <b>seq (propio Unidad):</b> ${sf.seq} | <b>age_s:</b> ${sf.age_s} s
    `;
    document.getElementById('ble_st_hex').textContent = 'HEX LE (8B):  ' + u.ble_status_hex;

    document.getElementById('ble_cmd').innerHTML = `
      <b>Último COMMAND (App -> Unidad):</b> ${u.last_ble_cmd_desc}<br/>
      <b>Último COMMAND_ACK (Unidad -> App):</b> ${u.last_ble_ack_desc}
    `;
    document.getElementById('ble_cmd_hex').textContent = 'COMMAND (5B LE):     ' + u.last_ble_cmd_hex;
    document.getElementById('ble_ack_hex').textContent = 'COMMAND_ACK (3B LE): ' + u.last_ble_ack_hex;

    const list = document.getElementById('list');
    if (!data.events.length) {
      list.innerHTML = '<div class="ev">Esperando la próxima trama del collar en Wokwi...</div>';
      return;
    }
    list.innerHTML = data.events.map(e => `
      <div class="ev ${e.kind}">
        <div class="head">[${e.time}] ${e.title}</div>
        <div>${e.summary}</div>
        <div class="hex">${e.lora_hex}</div>
        <div class="blehex">${e.ble_hex}</div>
      </div>
    `).join('');
  } catch (e) {}
}
setInterval(refresh, 700);
refresh();
</script>
</body>
</html>
"""


class WebHandler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        pass

    def do_GET(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/state":
            with STATE_LOCK:
                refresh_unit_ble_status_locked()
                unit_copy = dict(UNIT_STATE)
                unit_copy["seq_history"] = list(UNIT_STATE["seq_history"])
                payload = json.dumps({
                    "unit": unit_copy,
                    "queue_len": len(CMD_QUEUE),
                    "events": list(EVENTS),
                }).encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.end_headers()
            self.wfile.write(payload)
        else:
            body = HTML_PAGE.encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.end_headers()
            self.wfile.write(body)

    def do_POST(self):
        parsed = urlparse(self.path)
        if parsed.path == "/api/cmd":
            q = parse_qs(parsed.query)
            opcode = int(q.get("opcode", ["1"])[0])
            arg = int(q.get("arg", ["0"])[0])
            enqueue_ble_command(opcode, arg)
            self.send_response(200)
            self.end_headers()
            self.wfile.write(b"OK")


def main():
    # Encolamos un comando BLE find_me de 4s de bienvenida para ver el ciclo completo en la primera trama
    enqueue_ble_command(1, 4)
    t_wokwi = threading.Thread(target=wokwi_worker, daemon=True)
    t_wokwi.start()

    server = HTTPServer(("127.0.0.1", WEB_PORT), WebHandler)
    print(f"============================================================", flush=True)
    print(f" Panel Web End-to-End (Collar <-> Unidad <-> BLE) listo en:", flush=True)
    print(f"   http://localhost:{WEB_PORT}", flush=True)
    print(f"============================================================", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()

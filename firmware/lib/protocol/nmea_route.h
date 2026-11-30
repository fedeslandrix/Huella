#pragma once
#include <stddef.h>
#include <stdint.h>

// Punto de la ruta pregrabada en microgrados (grados * 10^6) para evitar float pesado en AVR.
struct RoutePoint {
  int32_t lat_e6;
  int32_t lon_e6;
  uint8_t sats;
  uint16_t hdop_x100;
};

// Cantidad de puntos del circuito pregrabado (Parque San Martin / Costa Mar del Plata)
size_t nmea_route_count();

// Obtiene el punto i-esimo (con wrap-around automatico)
RoutePoint nmea_route_get(size_t index);

// Genera una sentencia NMEA $GPGGA valida (con checksum *XX y \r\n) a partir de un RoutePoint.
// Devuelve la cantidad de caracteres escritos (sin contar el '\0'), o 0 si el buffer no alcanza.
// Esta sentencia se pasa byte a byte a TinyGPSPlus::encode(), igual que si viniera del NEO-6M.
size_t nmea_build_gpgga(const RoutePoint* pt, char* out_buf, size_t out_cap);

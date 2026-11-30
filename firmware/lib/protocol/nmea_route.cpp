#include "nmea_route.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// Circuito cerrado de 12 puntos en Mar del Plata (~1.2 km, ideal para Variante 5: Historial y recorridos).
// Arranca en (-38.005500, -57.542600), que coincide con el vector de prueba de Ovenbird BLE.
static const RoutePoint kRoute[] = {
  { -38005500L, -57542600L, 8, 120 },
  { -38004800L, -57541900L, 9, 110 },
  { -38004100L, -57541100L, 9, 105 },
  { -38003500L, -57540200L, 8, 115 },
  { -38003200L, -57539100L, 7, 130 },
  { -38003600L, -57538200L, 8, 120 },
  { -38004300L, -57538500L, 9, 110 },
  { -38005000L, -57539200L, 9, 100 },
  { -38005700L, -57540000L, 8, 115 },
  { -38006200L, -57540900L, 7, 125 },
  { -38006100L, -57541800L, 8, 120 },
  { -38005800L, -57542300L, 8, 115 },
};

size_t nmea_route_count() {
  return sizeof(kRoute) / sizeof(kRoute[0]);
}

RoutePoint nmea_route_get(size_t index) {
  return kRoute[index % nmea_route_count()];
}

// Convierte microgrados absolutos (ej. 38005500) al formato NMEA ddmm.mmmm / dddmm.mmmm
// sin usar printf("%f"), que en AVR (Arduino Nano) viene deshabilitado por defecto.
static void format_nmea_coord(int32_t deg_e6, bool is_lon, char* out, size_t cap) {
  uint32_t abs_e6 = (deg_e6 < 0) ? (uint32_t)(-deg_e6) : (uint32_t)deg_e6;
  uint32_t deg = abs_e6 / 1000000UL;
  uint32_t rem_e6 = abs_e6 % 1000000UL;

  // minutos * 10000 = rem_e6 * 60 / 100 = rem_e6 * 3 / 5
  uint32_t min_x10000 = (rem_e6 * 3UL + 2UL) / 5UL;
  uint32_t min_int = min_x10000 / 10000UL;
  uint32_t min_frac = min_x10000 % 10000UL;

  if (is_lon) {
    snprintf(out, cap, "%03lu%02lu.%04lu",
             (unsigned long)deg, (unsigned long)min_int, (unsigned long)min_frac);
  } else {
    snprintf(out, cap, "%02lu%02lu.%04lu",
             (unsigned long)deg, (unsigned long)min_int, (unsigned long)min_frac);
  }
}

size_t nmea_build_gpgga(const RoutePoint* pt, char* out_buf, size_t out_cap) {
  if (!pt || !out_buf || out_cap < 80) return 0;

  char lat_str[16];
  char lon_str[16];
  format_nmea_coord(pt->lat_e6, false, lat_str, sizeof(lat_str));
  format_nmea_coord(pt->lon_e6, true, lon_str, sizeof(lon_str));

  char ns = (pt->lat_e6 < 0) ? 'S' : 'N';
  char ew = (pt->lon_e6 < 0) ? 'W' : 'E';
  uint16_t hdop_int = pt->hdop_x100 / 100;
  uint16_t hdop_dec = pt->hdop_x100 % 100;

  // Cuerpo entre '$' y '*'
  char payload[72];
  int plen = snprintf(payload, sizeof(payload),
                      "GPGGA,120000.00,%s,%c,%s,%c,1,%02u,%u.%02u,15.0,M,0.0,M,,",
                      lat_str, ns, lon_str, ew,
                      (unsigned)pt->sats, (unsigned)hdop_int, (unsigned)hdop_dec);
  if (plen <= 0 || (size_t)plen >= sizeof(payload)) return 0;

  uint8_t cs = 0;
  for (int i = 0; i < plen; i++) {
    cs ^= (uint8_t)payload[i];
  }

  int total = snprintf(out_buf, out_cap, "$%s*%02X\r\n", payload, (unsigned)cs);
  if (total <= 0 || (size_t)total >= out_cap) return 0;
  return (size_t)total;
}

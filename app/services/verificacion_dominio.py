"""Verificación automática de dominio institucional (2026-09-14, pedido de
Gonzalo). Cualquier email cuyo dominio termine en .edu.ar se considera
institucional (Argentina regula ese TLD para instituciones educativas
acreditadas). Chequeado contra el listado completo de universidades
nacionales y privadas que pasó Gonzalo (2026-09-14): la enorme mayoría usa
un dominio propio bajo .edu.ar (UNLP unlp.edu.ar, UNC unc.edu.ar, UTN y sus
regionales *.utn.edu.ar, UBA... salvo excepción puntual, ver abajo — y del
lado privado UCA uca.edu.ar, UdeSA udesa.edu.ar, Austral austral.edu.ar,
etc.), así que quedan cubiertas solas por la regla general sin necesidad de
listarlas. `DOMINIOS_INSTITUCIONALES_EXTRA` es solo para los casos puntuales
que NO terminan en .edu.ar — se va a ir extendiendo a mano a medida que
aparezcan más.

El matching contra esta lista es por SUFIJO de dominio (no exacto): un
dominio matchea si es igual a una entrada o termina en ".<entrada>" — así
"fi.uba.ar"/"derecho.uba.ar" matchean por "uba.ar" y
"comunidad.palermo.edu" matchea por "palermo.edu", sin tener que listar cada
facultad/subdominio a mano.

Casos confirmados que necesitan estar acá (no terminan en .edu.ar):
  - UBA: dominio real uba.ar (no uba.edu.ar) — cubre fi.uba.ar, derecho.uba.ar,
    fce.uba.ar, fmed.uba.ar, etc.
  - Universidad de Palermo: palermo.edu (también comunidad.palermo.edu).
  - Universidad Torcuato Di Tella: utdt.edu.
  - Universidad Maimónides: maimonides.edu.

Desde la Ronda 74 (2026-11-05, pedido de Gonzalo) ya no es obligatorio para
registrarse: un estudiante con otro email queda sin certificado hasta subir su
constancia de alumno regular. A futuro, una facultad podría
restringir a sus estudiantes a su propio dominio (no implementado todavía)."""


DOMINIOS_INSTITUCIONALES_EXTRA = {
    "uba.ar",              # Universidad de Buenos Aires — dominio real, no .edu.ar. Cubre fi.uba.ar/derecho.uba.ar/etc. por sufijo.
    "palermo.edu",         # Universidad de Palermo (cubre también comunidad.palermo.edu)
    "utdt.edu",            # Universidad Torcuato Di Tella
    "maimonides.edu",      # Universidad Maimónides
}


def es_dominio_institucional(email: str) -> bool:
    if not email or "@" not in email:
        return False
    dominio = email.strip().lower().rsplit("@", 1)[-1]
    if dominio.endswith(".edu.ar"):
        return True
    return any(dominio == extra or dominio.endswith("." + extra) for extra in DOMINIOS_INSTITUCIONALES_EXTRA)

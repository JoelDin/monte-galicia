# Montes veciñais en man común

- **Fonte:** Xunta de Galicia, Consellería do Medio Rural. "Situación e localización dos montes veciñais en
  man común", edición de decembro de 2025.
- **Orixinal:** <https://ovmediorural.xunta.gal/sites/default/files/20260901-Situacion_Localizacion_MVMC_DEC_2025.zip>
- **Consulta oficial:** <https://ovmediorural.xunta.gal/gl/consultas-publicas/montes-vecinais-en-man-comun>
- **Licenza:** copyright Xunta de Galicia. Uso exclusivamente non comercial, con cita da fonte. **Estes
  ficheiros non están cubertos pola licenza MIT do código.**
- **Aviso:** a cartografía é orientativa e non presupón a propiedade dos terreos.

## Cambios respecto do orixinal

Os ficheiros xéranse con `python scripts/build-mvmc.py <ficheiro.zip>`:

- Os contornos simplifícanse cunha tolerancia de 2 m (0,5 m nos montes de menos de 5 ha) e redondéanse ao
  decímetro.
- Só se conservan o identificador, o nome do monte, o concello, a comunidade titular, a data de clasificación e
  a superficie en hectáreas. A comunidade titular é sempre unha entidade (parroquia ou lugar), nunca unha persoa.
- Exclúense os montes marcados como non clasificados.
- Os montes repártense en cuadrículas de 10 km (`tiles/`), segundo o centro do seu contorno. `index.json` ten a
  extensión real de cada unha. Sistema de referencia: EPSG:25829.

<div align="center">

# Monte

**Escribe a referencia catastral dun monte de Galicia e mira onde está, canto mide, que hai arredor e como chegar, en 2D e en 3D.**

[![CI](https://github.com/JoelDin/monte-galicia/actions/workflows/ci.yml/badge.svg)](https://github.com/JoelDin/monte-galicia/actions/workflows/ci.yml)
![Web · Windows · macOS · Linux](https://img.shields.io/badge/Web%20·%20Windows%20·%20macOS%20·%20Linux-ffd400?labelColor=17362b)
![Licenza MIT](https://img.shields.io/badge/licenza-MIT-4b7f52?labelColor=17362b)

**Galego** · [English](README.en.md)

<img src="docs/img/vista-3d.webp" alt="O Monte Laxamoura, en Xove, en 3D: a ortofoto sobre o relevo, o linde do Catastro en amarelo e, á dereita, a altitude, a pendente, a orientación e o perfil do terreo" width="860">

</div>

**Ábreo no navegador**, sen instalar nada nin rexistrarte:

<p align="center">
<a href="https://joeldin.github.io/monte-galicia/"><img src="https://img.shields.io/badge/▶%20Abrir%20Monte%20no%20navegador-ffd400?style=for-the-badge&labelColor=17362b" alt="Abrir Monte no navegador" height="46"></a>
</p>

<sub>Vale para o ordenador e para o móbil. En galego, castelán e inglés. Para probalo: <a href="https://joeldin.github.io/monte-galicia/?rc=27025A05600002&v=2d&l=gl">Monte Laxamoura, 189 ha</a>.</sub>

**Ou descarga o programa** para o ordenador:

<p align="center">
<a href="https://github.com/JoelDin/monte-galicia/releases/latest/download/Monte-windows-setup.exe"><img src="https://img.shields.io/badge/Windows-17362b?style=for-the-badge" alt="Windows, instalador"></a>
<a href="https://github.com/JoelDin/monte-galicia/releases/latest/download/Monte-windows-portable.exe"><img src="https://img.shields.io/badge/Windows%20sen%20instalar-4b7f52?style=for-the-badge" alt="Windows, versión portátil"></a>
<a href="https://github.com/JoelDin/monte-galicia/releases/latest/download/Monte-macos-arm64.dmg"><img src="https://img.shields.io/badge/macOS%20Apple%20Silicon-17362b?style=for-the-badge" alt="macOS con Apple Silicon"></a>
<a href="https://github.com/JoelDin/monte-galicia/releases/latest/download/Monte-macos-x64.dmg"><img src="https://img.shields.io/badge/macOS%20Intel-4b7f52?style=for-the-badge" alt="macOS con Intel"></a>
<a href="https://github.com/JoelDin/monte-galicia/releases/latest/download/Monte-linux-x64.deb"><img src="https://img.shields.io/badge/Linux%20.deb-17362b?style=for-the-badge" alt="Linux, paquete deb"></a>
<a href="https://github.com/JoelDin/monte-galicia/releases/latest/download/Monte-linux-x64.AppImage"><img src="https://img.shields.io/badge/Linux%20AppImage-4b7f52?style=for-the-badge" alt="Linux, AppImage"></a>
</p>

<sub>O programa fai o mesmo ca a web. A primeira vez, o sistema avisa porque non leva un certificado de pago: mira <a href="#abrir-o-programa-a-primeira-vez">como abrilo</a>.</sub>

## Que fai

- **Varias parcelas á vez.** Pega unha ou moitas referencias, busca por concello, polígono e parcela, ou toca
  no mapa. Acepta espazos e minúsculas e avisa se as letras de control non cadran.
- **Mapa en 2D.** Ortofoto, mapa topográfico, sombreado do relevo ou OpenStreetMap. Enriba, o mapa do Catastro,
  as parcelas lindeiras, os recintos SIGPAC, os montes veciñais, a Rede Natura, os incendios, os ríos e as
  curvas de nivel. Mide distancias e superficies.
- **Relevo en 3D.** A ortofoto sobre o terreo e o linde pegado ao chan. Podes orbitar, andar a pé ou sobrevoar a
  parcela. As alturas son as reais, salvo que ti as esaxeres, e a escala vese sempre. Cun ficheiro LiDAR
  aparecen tamén as árbores.
- **Datos coa súa fonte e a súa data.** Superficie rexistrada e calculada, hectáreas e ferrados do concello,
  cultivos, edificios, altitude, pendente, orientación, vexetación e xeoloxía. Cando algo falta, di
  «Non dispoñible».
- **Como chegar.** O punto máis próximo ao que chega unha estrada ou pista, a distancia a pé, a dirección e a ruta
  en Google Maps, con código QR para pasala ao móbil. Tamén o acceso asfaltado máis próximo.
- **No monte.** Co GPS do móbil, di se estás dentro da parcela, a que distancia tes o linde e que erro ten a
  posición.
- **Exportar.** Excel, imaxe, GPX, KML e GeoJSON.

<table>
<tr>
<td width="50%"><img src="docs/img/mapa-2d.webp" alt="Mapa en 2D do Monte Laxamoura coa ortofoto, o linde, o punto central e o punto de acceso"></td>
<td width="50%"><img src="docs/img/lista.webp" alt="A miña lista con cinco parcelas de Xove, as súas superficies, ferrados, altitude, pendente, cultivo e acceso, e o total"></td>
</tr>
<tr>
<td align="center"><b>Mapa</b>: o linde oficial sobre a ortofoto</td>
<td align="center"><b>A miña lista</b>: todos os montes, con totais</td>
</tr>
</table>

### A miña lista

A lista queda gardada no teu dispositivo entre unha visita e outra. Podes poñerlle a cada monte un nome e notas
propias, ordenala por calquera columna e marcar só algúns para exportalos.

**Cargar unha lista.** Arrastra o ficheiro á ventá ou usa **Cargar lista**. Admite:

| Ficheiro            | Que pode levar                                                                                           |
| ------------------- | -------------------------------------------------------------------------------------------------------- |
| **Excel** (`.xlsx`) | Unha columna de referencias, ou as de concello, polígono e parcela. Tamén un Excel exportado por Monte.  |
| **CSV**             | O mesmo, separado por punto e coma, coma, tabulador ou barra vertical.                                   |
| **TXT**             | Referencias soltas. O texto que vai diante de cada unha pasa a ser o nome, e o que vai detrás, as notas. |

Por exemplo, este TXT carga dúas parcelas, a primeira con nome:

```text
Monte Laxamoura: 27025A05600002
27 025 A 075 00172
```

Antes de gardar nada, Monte amosa o que atopou, as filas con problemas e as referencias que corrixiu. As columnas
propias consérvanse e volven saír no Excel. Os datos oficiais do ficheiro non se reutilizan: pídense outra vez aos
servizos. Os formatos antigos `.xls` e `.ods` hai que gardalos antes como `.xlsx`.

**Exportar a Excel.** O libro leva follas de montes, cultivos, SIGPAC, edificios, vértices, e fontes e avisos. Os
números son números e os totais son fórmulas.

**Crear imaxe.** Escolles os montes, todos xuntos ou un cadro por parcela, o fondo, as etiquetas, a táboa de
superficies, o título, o tamaño (cadrada, horizontal, vertical, A4 ou A3) e o formato, PNG ou JPEG.

<div align="center">
<img src="docs/img/imaxe-exportada.webp" alt="Imaxe creada con Monte: catro parcelas de Xove, cada unha no seu cadro con escala e norte, e a táboa de superficies" width="860">

<sub>Unha imaxe tal como sae do programa.</sub>
</div>

### No móbil

<div align="center">
<img src="docs/img/mobil-mapa.webp" alt="Monte no móbil: o mapa e, debaixo, os datos da parcela" width="270">
&nbsp;&nbsp;
<img src="docs/img/mobil-acceso.webp" alt="Monte no móbil: o apartado Como chegar, co botón para ir con Google Maps" width="270">
</div>

Ábreo antes de saír da casa: o programa e os datos das parcelas que xa miraches seguen dispoñibles sen cobertura, e
tamén as partes da ortofoto que xa se cargaron. Podes engadilo á pantalla de inicio desde o menú do navegador.

## Atopar a referencia catastral

É o código de 20 caracteres co que o Catastro identifica cada inmoble. Os 14 primeiros son os da parcela, e en Monte
abondan eses, como `27025A05600002`. Podes atopalo:

- no recibo do IBI, na escritura ou nun certificado catastral;
- no [mapa da Sede Electrónica do Catastro](https://www1.sedecatastro.gob.es/Cartografia/mapa.aspx?buscar=S);
- no propio Monte, polo polígono e a parcela ou tocando no mapa.

## Ver as árbores: importar LiDAR

Sen ficheiros LiDAR, a vista 3D amosa o solo, sen árbores. As nubes de puntos oficiais son de balde, pero os centros
de descarga piden un captcha, así que o ficheiro tes que descargalo ti.

<img src="docs/img/importar-lidar.webp" alt="Panel Importar LiDAR, cos nomes das follas que cobren a parcela e as ligazóns de descarga" width="250" align="right">

1. Abre a parcela, pasa a **3D** e preme **Sen LiDAR cargado: só se ve o solo**, na franxa de abaixo. Verás as follas que a cobren.
2. Descarga unha:
   - **Xunta, 2015-2016.** Puntos xa clasificados en solo, vexetación e edificios, en follas de 2 × 2 km duns
     170 MB. A ligazón leva directamente ao ficheiro.
   - **CNIG, 3ª cobertura.** Voos de 2024 a 2026, con 5 puntos por m², en follas de 1 × 1 km. A ligazón leva
     á páxina do produto. Busca alí a zona no mapa e escolle o ficheiro que leve no nome os números da folla, como
     `622-4829`: son os quilómetros da súa esquina noroeste no fuso 29. Polo de agora, a clasificación de Galicia é
     a inicial, feita automaticamente.
3. Solta o ficheiro na ventá, tal como o descargaches. Vale `.laz`, `.las` ou `.zip`, e podes soltar varios xuntos.

Tamén podes soltar o [modelo do terreo de 50 cm do CNIG](https://centrodedescargas.cnig.es/CentroDescargas/modelo-digital-terreno-mdt50cm)
en GeoTIFF (`.tif`), que substitúe o de 2 m. Todo se le no teu dispositivo e non se envía a ningún sitio.

<br clear="right">

## Abrir o programa a primeira vez

O programa é gratuíto e non leva un certificado de pago, así que o sistema avisa unha vez. Os nomes dos botóns van
en castelán, que é como adoitan saír.

| Sistema                       | Ficheiro                                                                                                             | Como abrilo                                                                                                                                                                                     |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Windows** 10 e 11           | `Monte-windows-setup.exe`                                                                                            | Instálase só para o teu usuario, sen contrasinal de administrador. Se sae o aviso azul de Windows («Windows protegió su PC»), preme **Más información** e despois **Ejecutar de todas formas**. |
| **Windows**, sen instalar     | `Monte-windows-portable.exe`                                                                                         | Ábrese directamente, tamén desde un USB. O aviso é o mesmo.                                                                                                                                     |
| **macOS**                     | `Monte-macos-arm64.dmg` (M1 ou posterior), `Monte-macos-x64.dmg` (Intel)                                             | Abre o `.dmg` e arrastra Monte a Aplicacións. Ábreo e pecha o aviso. Vai a **Ajustes del Sistema → Privacidad y seguridad**, baixa ata o aviso sobre Monte e preme **Abrir igualmente**.        |
| **Ubuntu, Debian, Mint**      | `Monte-linux-x64.deb`                                                                                                | Co instalador de programas, ou `sudo apt install ./Monte-linux-x64.deb`.                                                                                                                        |
| **Outro Linux**               | `Monte-linux-x64.AppImage`                                                                                           | `chmod +x Monte-linux-x64.AppImage` e dobre clic.                                                                                                                                               |
| **Outro Linux**, sen AppImage | [`Monte-linux-x64.tar.gz`](https://github.com/JoelDin/monte-galicia/releases/latest/download/Monte-linux-x64.tar.gz) | Descomprime e executa `monte-galicia`.                                                                                                                                                          |

Para actualizar, descarga a versión nova e instálaa enriba. Todas están en
[Releases](https://github.com/JoelDin/monte-galicia/releases), con `SHA256SUMS` para comprobar as descargas.

## Precisión e límites legais

- **Isto non é un deslinde.** O linde debuxado é o do Catastro, que pode non coincidir co real. O GPS dun móbil ten
  un erro de varios metros, e maior debaixo das árbores. Para un linde con valor legal fai falta un profesional da topografía.
- **Unha pista no mapa non demostra dereito de paso**, nin que estea en bo estado ou aberta. A distancia a pé está
  medida en liña recta.
- **A superficie rexistrada e a calculada poden non coincidir.** A primeira é a que publica o Catastro; a segunda
  sae de medir o seu debuxo oficial.
- **O relevo é o de 2009-2010**, cun dato cada 2 m. Se esa fonte falla, úsase o modelo de 5 m do IGN, que dá as
  alturas en metros enteiros. Os movementos de terra posteriores non aparecen.
- **A vexetación é unha estimación.** Sen LiDAR importado, sae das alturas de 2009-2010, que tamén contan os
  edificios. Desde entón puido haber cortas.
- **O dono e o valor catastral non son públicos.** Só os pode consultar o titular, identificándose na
  [Sede Electrónica do Catastro](https://www1.sedecatastro.gob.es/). Monte non os pide nin os amosa.

## Privacidade

Monte non ten servidor propio, contas nin estatísticas de uso. As referencias e as coordenadas que consultas van
directamente do teu dispositivo aos servizos oficiais que dan os datos. A Google só lle chega un punto cando premes
unha ligazón de Google Maps.

A lista, os nomes, as notas e as columnas dos teus ficheiros quedan no dispositivo. Se borras os datos do navegador,
pérdense: garda de cando en vez un Excel, que despois se pode volver cargar. As túas columnas e as
notas van no Excel que exportes, pero non na ligazón da páxina nin na imaxe, no GPX, no KML ou no GeoJSON. Os nomes
que lles poñas aos montes si aparecen neses ficheiros.

## Como funciona

```mermaid
flowchart LR
  U["Referencia, lista ou punto no mapa"] --> A
  subgraph D["O teu dispositivo"]
    A["Monte<br>navegador ou programa"] --> M["Mapa 2D<br>OpenLayers"]
    A --> S["Relevo 3D<br>three.js"]
    A --> X["Excel, imaxe,<br>GPX, KML, GeoJSON"]
    A <--> C[("Lista e copia<br>dos datos")]
    L["Ficheiro LiDAR"] --> W["Lectura en<br>segundo plano"] --> S
  end
  A <--> K["Servizos públicos<br>Catastro, IGN, Xunta, SIGPAC,<br>IGME, EEA, EFFIS, OpenStreetMap"]
```

Todos os cálculos fanse en ETRS89 / UTM 29N (EPSG:25829), o sistema oficial en Galicia. O detalle está en
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) e as razóns de cada decisión, en
[docs/DECISIONS.md](docs/DECISIONS.md) (en inglés).

## Fontes dos datos

| Dato                                         | Fonte                                              | Data dos datos                 |
| -------------------------------------------- | -------------------------------------------------- | ------------------------------ |
| Linde, superficie, cultivos e edificios      | Dirección General del Catastro                     | a actual de cada parcela       |
| Relevo                                       | Xunta de Galicia, 2 m; de reserva, IGN, 5 m        | 2009-2010; a do IGN non consta |
| Altura da vexetación                         | Xunta de Galicia; ou o ficheiro LiDAR que importes | 2009-2010; a do ficheiro       |
| Ortofoto e mapa topográfico                  | IGN                                                | a máis recente publicada       |
| Sombreado do relevo                          | Xunta de Galicia                                   | 2015-2016                      |
| Estradas, pistas e ríos                      | IGN; para as estradas, de reserva, OpenStreetMap   | a máis recente publicada       |
| Usos agrarios                                | SIGPAC (FEGA)                                      | campaña actual                 |
| Montes veciñais en man común                 | Xunta de Galicia, Medio Rural                      | decembro de 2025               |
| Rede Natura 2000 e outros espazos protexidos | Axencia Europea de Medio Ambiente                  | Natura: versión de 2024        |
| Incendios                                    | EFFIS, Copernicus                                  | a de cada incendio             |
| Xeoloxía                                     | IGME-CSIC, mapa GEODE 1:50.000                     | non consta                     |
| Ferrado de cada concello                     | Edu.galiza e fonte.es                              | non cambia                     |

Os enderezos, as licenzas, as citas obrigadas e os problemas coñecidos están en
[docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) (en inglés).

## Problemas frecuentes

- **«O Catastro non ten ningunha parcela con esta referencia».** Revisa se hai algún carácter cambiado: un 0 por un O
  ou un 8 por un B. Se a parcela cambiou por unha concentración ou unha segregación, a referencia antiga xa non vale.
- **Un dato di que o servizo non responde.** Os servizos públicos paran ás veces. Preme **Tentar de novo**; o resto da
  páxina segue funcionando.
- **A vista 3D non se abre.** Fai falta WebGL 2. Actualiza o navegador e activa a aceleración por hardware, ou proba o
  programa de ordenador.
- **O GPS non funciona.** Dálle permiso de localización ao navegador. Só funciona en páxinas `https`. Nos ordenadores pode
  non haber posición: para o monte, usa o móbil.
- **«O ficheiro non cobre esta parcela».** A folla LiDAR é doutra zona. Compara o nome cos da lista.
- **O ficheiro LiDAR é demasiado grande.** Impórtao nun ordenador: un móbil pode quedar sen memoria.

## Para desenvolver

Con Docker abonda unha orde. Despois abre <http://localhost:8080>:

```bash
git clone https://github.com/JoelDin/monte-galicia
cd monte-galicia
docker compose up
```

Se o porto 8080 está ocupado: `MONTE_PORT=8090 docker compose up`.

Sen Docker fai falta [Node 22](https://nodejs.org/en/download) ou posterior. A páxina ábrese en <http://localhost:5173>:

```bash
npm ci
npm run dev
```

| Orde                                | Para que serve                                                                |
| ----------------------------------- | ----------------------------------------------------------------------------- |
| `npm test`                          | Probas unitarias, sen conexión                                                |
| `npm run test:live`                 | Probas contra os servizos oficiais reais                                      |
| `npm run build && npm run test:e2e` | Probas no navegador; a primeira vez, antes, `npx playwright install chromium` |
| `npm run lint`                      | ESLint e formato                                                              |
| `npm run build`                     | Versión web en `dist/`, só ficheiros estáticos                                |
| `npm run desktop`                   | Abre o programa de escritorio                                                 |
| `npm run desktop:dist`              | Crea os instaladores do teu sistema en `release/`, despois de `npm run build` |

Se atopas un erro ou un dato incorrecto, abre unha [incidencia](https://github.com/JoelDin/monte-galicia/issues). Non
poñas nela referencias de parcelas que non queiras facer públicas.

## Licenza

O código ten licenza [MIT](LICENSE). Os datos, non: cada fonte ten as súas condicións, recollidas en
[docs/DATA_SOURCES.md](docs/DATA_SOURCES.md). En particular, os ficheiros de
[public/data/mvmc](public/data/mvmc/README.md) son copyright Xunta de Galicia e só se poden usar sen ánimo comercial
e citando a fonte. Os datos do IGN e do SIGPAC teñen licenza CC BY 4.0 e hai que citalos.

Monte é un proxecto independente, sen relación co Catastro, coa Xunta nin co IGN.

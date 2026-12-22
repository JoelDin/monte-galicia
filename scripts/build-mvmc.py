#!/usr/bin/env python3
"""Builds the static tiles of public/data/mvmc from the Xunta de Galicia shapefile.

Usage: python scripts/build-mvmc.py <shapefile.zip | shapefile.shp> [output folder]
Needs: pyogrio, shapely >= 2, numpy

Each monte is stored once, in the 10 km tile that contains the centre of its bounding box. The index
keeps the real extent of every tile, so a client only loads those whose extent touches the plot.
Rings are integers in decimetres (EPSG:25829): first vertex absolute, the rest as differences.
"""

import json
import re
import shutil
import sys
import unicodedata
from collections import defaultdict
from pathlib import Path

import numpy as np
import pyogrio
import shapely

ROOT = Path(__file__).resolve().parent.parent
TILE = 10_000
SCALE = 10  # units per metre
TOLERANCE = 2.0  # metres
SMALL_TOLERANCE = 0.5  # metres, for montes under 5 ha
MIN_PART = 1.0  # m², slivers left by repairing invalid rings


def clean(text) -> str | None:
    text = re.sub(r"\s+", " ", str(text)).strip() if text is not None else ""
    return text if len(text) > 1 and text.lower() not in {"none", "varios"} else None


def key(name: str) -> str:
    plain = "".join(c for c in unicodedata.normalize("NFD", name) if unicodedata.category(c) != "Mn")
    plain = re.sub(r"^(.*?)\s*[,(]\s*(?:o|a|os|as)\)?$", r"\1", plain.lower())
    plain = re.sub(r"^(?:o|a|os|as)\s+", "", plain)
    return re.sub(r"[^a-z]+", " ", plain).strip()


def official_names() -> dict[str, str]:
    table = json.loads((ROOT / "src/data/ferrados.json").read_text(encoding="utf-8"))
    return {key(row["name"]): row["name"] for row in table["municipalities"]}


def municipality(raw: str | None, names: dict[str, str]) -> str | None:
    """The source mixes "Vicedo (O)" and "O Vicedo" and cuts some names at 20 characters."""
    raw = clean(raw)
    if raw is None:
        return None
    k = key(raw)
    if k in names:
        return names[k]
    matches = {v for n, v in names.items() if len(k) > 10 and n.startswith(k)}
    return matches.pop() if len(matches) == 1 else raw


def polygons(geometry) -> list:
    geometry = shapely.make_valid(geometry) if not shapely.is_valid(geometry) else geometry
    small = shapely.area(geometry) < 50_000
    geometry = shapely.simplify(geometry, SMALL_TOLERANCE if small else TOLERANCE, preserve_topology=True)
    geometry = shapely.set_precision(geometry, 1 / SCALE)
    parts = shapely.get_parts(geometry)
    flat = [p for part in parts for p in (shapely.get_parts(part) if part.geom_type != "Polygon" else [part])]
    return [p for p in flat if p.geom_type == "Polygon" and p.area >= MIN_PART]


def encode(ring) -> list[int]:
    xy = np.rint(shapely.get_coordinates(ring) * SCALE).astype(np.int64)
    # The closing vertex is implied.
    xy = xy[:-1]
    return [int(v) for v in np.vstack([xy[:1], np.diff(xy, axis=0)]).ravel()]


def main() -> None:
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    source = Path(sys.argv[1])
    out = Path(sys.argv[2]) if len(sys.argv) > 2 else ROOT / "public/data/mvmc"
    path = f"/vsizip/{source.resolve()}" if source.suffix.lower() == ".zip" else str(source)
    meta, _, wkb, columns = pyogrio.raw.read(path)
    if "25829" not in str(meta["crs"]):
        sys.exit(f"Unexpected coordinate system: {meta['crs']}")
    fields = dict(zip(meta["fields"], columns))
    names = official_names()

    tiles = defaultdict(list)
    before = after = 0.0
    for i, geometry in enumerate(shapely.from_wkb(wkb)):
        if str(fields["CLASIFICAD"][i]).strip().upper() == "N":
            continue
        parts = polygons(geometry)
        if not parts:
            continue
        before += geometry.area
        after += sum(p.area for p in parts)
        date = str(fields["DATACLASIF"][i])[:10]
        x0, y0, x1, y1 = shapely.total_bounds(parts)
        tile = (int((x0 + x1) / 2 // TILE), int((y0 + y1) / 2 // TILE))
        tiles[tile].append(
            {
                "id": int(fields["IDMONTE"][i]),
                "name": clean(fields["NOMEMONTE"][i]),
                "municipality": municipality(fields["CONCELLO"][i], names),
                "community": clean(fields["NOMEPERTEN"][i]),
                # 1899-12-30 is an empty date of the original database.
                "date": date if date[:4] > "1900" and date != "NaT" else None,
                "hectares": round(float(fields["SUPERFICIE"][i]), 2) or None,
                "rings": [[encode(r) for r in (p.exterior, *p.interiors)] for p in parts],
                "_bounds": (x0, y0, x1, y1),
            }
        )

    shutil.rmtree(out / "tiles", ignore_errors=True)
    (out / "tiles").mkdir(parents=True)
    index = []
    for (tx, ty), items in sorted(tiles.items()):
        bounds = np.array([m.pop("_bounds") for m in items])
        low, high = np.floor(bounds[:, :2].min(axis=0)), np.ceil(bounds[:, 2:].max(axis=0))
        name = f"{tx}_{ty}"
        index.append({"id": name, "bbox": [int(v) for v in (*low, *high)], "count": len(items)})
        body = json.dumps(items, ensure_ascii=False, separators=(",", ":"))
        (out / "tiles" / f"{name}.json").write_text(body, encoding="utf-8")
    header = {"date": "2025-12", "crs": "EPSG:25829", "scale": SCALE, "tiles": index}
    (out / "index.json").write_text(json.dumps(header, separators=(",", ":")), encoding="utf-8")

    sizes = [f.stat().st_size for f in (out / "tiles").iterdir()]
    print(f"{sum(len(t) for t in tiles.values())} montes, {len(sizes)} tiles, {sum(sizes) / 1e6:.2f} MB")
    print(f"largest tile {max(sizes) / 1e3:.0f} kB; area change {100 * (after / before - 1):+.4f} %")


if __name__ == "__main__":
    main()

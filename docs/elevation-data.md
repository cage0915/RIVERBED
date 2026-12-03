# Elevation data

This note records where the site's elevation data comes from, what the raw
files contain, and why the generators use the settings they do. Read it before
you add a region, change a generator, or work with the DEMs for something new.

Two generators read elevation data:

| Generator | Output | Command |
|---|---|---|
| `scripts/generate-mountain-contours.mjs` | `public/contours/<region>/<山名>.svg`, 400 m squares around each summit | `npm run contours:generate` ([README](../public/contours/README.md)) |
| `scripts/generate-mountain-relief-svg.mjs` | `public/maps/<region>-relief.svg`, elevation bands under the location map | see the [maps README](../public/maps/README.md#relief) |

Both use the same source per region, so each page credits one elevation
provider. The credit is `MAP_SOURCES[region].elevation` in
`src/lib/mountains/map.ts`. It names only the providing organisation, without
resolution or product names.

## Taiwan: Ministry of the Interior 20m DTM

- Dataset: [data.gov.tw 35430](https://data.gov.tw/dataset/35430/), Open
  Government Data License 1.0, attribution 內政部.
- Download: the resource list links a CSV of files. The whole-island file is
  `不分幅_全台及澎湖DEM.zip`, about 96 MB, at
  `https://www.tgos.tw/MDE/VirtualDir_TC/Product/9981ede9-584a-4470-8c5c-dbe579d4ecb4/不分幅_全台及澎湖DEM.zip`.
  Per-county zips are also listed, but together they are larger than the
  whole-island zip. The contour generator reads `dem_20m.tif` from
  `.dem/taiwan/` (git ignores `.dem/`); the mountain manager's Download button
  fetches the zip and extracts it there.
- Contents:

  | File | Size | Samples | Origin (`.tfw`, top-left sample centre) | Notes |
  |---|---|---|---|---|
  | `dem_20m.tif` | 10175 × 19112 | int16 | E 148320, N 2801720 | Main island, Green Island, Orchid Island |
  | `phDEM_20m_121.tif` | 2221 × 3495 | float32 | E 76660, N 2633840 | Penghu, same projection as the main island |
  | `phDEM_20m_119.tif` | | | | Not used. Apparently Penghu in TM2 zone 119, judging by its name and origin |

- Coordinates: TWD97 TM2, central meridian 121°, scale 0.9999, false easting
  250000, 20 m spacing. The GeoTIFFs carry no usable georeferencing, so read
  the origin from the `.tfw` file. Both generators convert WGS84 to TWD97 with
  the same series; the ellipsoids match closely enough at these scales.
- No data is `-32767`. The generators treat it, and anything below −1000, as
  sea level.
- Coverage: Kinmen and Matsu are not in the zip. Penghu peaks at 70.5 m, so it
  never reaches the first relief level.
- Reading the whole main raster takes about 400 MB of memory; run the relief
  generator with `--max-old-space-size=8000`.
- `geotiff` prints `ran off the end of the buffer before finding EOI_CODE`
  while decoding. The sample counts still equal width × height and summit
  readings match published heights, so the warning is harmless.
- A 100 m version exists as [data.gov.tw 7507](https://data.gov.tw/dataset/7507),
  resampled from the same 20 m data. It is not used.

## Japan: GSI DEM PNG tiles

- Tiles: `https://cyberjapandata.gsi.go.jp/xyz/dem_png/{z}/{x}/{y}.png`, Web
  Mercator, 256 px. See the
  [GSI tile list](https://maps.gsi.go.jp/development/ichiran.html#dem).
  Attribution: 国土地理院.
- Encoding: `x = R × 2^16 + G × 2^8 + B`. Height in metres is `x × 0.01`
  when `x < 2^23`, and `(x − 2^24) × 0.01` when `x > 2^23`. `x = 2^23` means
  no data.
- A 404 means the tile has no land. The relief generator caches it as a
  `.missing` marker, so later runs do not request it again.
- Zoom levels in use: the contour generator uses z14 (DEM10B, resampled to
  20 m). The relief generator uses z8, where one pixel is about 490 m at 36°N,
  about the size of Japan's relief grid cell. All of Japan at z8 spans about 480
  tiles, and only 96 of them contain land.
- Cache: both generators keep tiles under `.dem/japan/` (git ignores `.dem/`).
  The mountain manager downloads the tiles a contour needs into it. Pass
  `--cache` to either generator to override.

## Relief settings and why

The relief generator samples elevation onto a Web Mercator grid in map world
units (the 10000-unit world used by `src/lib/mountains/map.ts`). It traces
`d3-contour` bands, simplifies them with TopoJSON Visvalingam, and clips them
to the outline's land polygons with `polygon-clipping`. Each `relief-<level>`
layer covers the land at or above its level, so stacking the layers leaves no
gaps between bands.

- Levels: 100, 500, 1000, 2000, 3000 m, which gives six bands. Colours are
  `--mountain-map-relief-0…5` in `MountainMap.astro`, taken from a reference
  hypsometric legend. Both themes use the same greys.
- Grid cell: 0.05 world units in Taiwan (about 190 m) and 0.15 in Japan
  (about 490 m). In Taiwan, a 0.025 cell (about 90 m) looked the same at
  maximum zoom and grew the file by about 15%.
- Simplification threshold: 12 × cell², which is 0.03 in Taiwan, the same
  value as the outline maps.
- Corners: band edges keep the grid's angular corners. The 2026-12 tests on
  Taiwan's 20 m DTM, measured before clipping and gzipped:

  | Variant | gzip | Result |
  |---|---|---|
  | cell 0.05, threshold 0.03, straight lines | 116 KB | Chosen. Angular at high zoom |
  | cell 0.05, threshold 0.003, straight lines | 304 KB | More, smaller corners; lowering the threshold keeps the grid's stair-steps |
  | cell 0.05, threshold 0.03, quadratic curves | 212 KB | No corners |
  | cell 0.05, threshold 0.01, quadratic curves | 350 KB | No corners, more ridge detail |

  Curves remove corners, but they cut across coastline vertices. A curved
  version must keep coastal vertices straight so the tint does not spill into
  the sea.

- Clipping to the coast removes 20% to 40% of the bytes, mostly in sea and
  outside-region land such as Fujian.
- Copernicus GLO-90 (`copernicus-dem-90m` on AWS) was tried first. It works
  but would add a second elevation provider to credit, so it was dropped.

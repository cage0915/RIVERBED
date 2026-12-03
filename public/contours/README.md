# Mountain contour assets

These SVG files cover a true 400m by 400m square centred on each summit. Source
elevations remain on a consistent 20 metre grid. During generation, the DEM is
bicubically interpolated to a clamped 5 metre working grid before contour
extraction, and the resulting lines are stored as cubic Bezier SVG paths. This
smooths the cartography without claiming additional terrain accuracy or relying
on browser-side cropping. Taiwan crops retain the summit's fractional position
within the native 20 metre DEM pixels, so the SVG centre matches the stored
coordinates instead of snapping to the nearest DEM cell. Japan tiles use the
same fractional-pixel sampling before forming the 20 metre source lattice. Do
not edit generated SVGs by hand.
Assets use their NFC-normalized mountain names as filenames, for example
`taiwan/玉山主峰.svg` and `japan/白馬岳.svg`.
The production build creates temporary, reversible hexadecimal aliases under
`/contour-assets` because Cloudflare Pages does not reliably index the Unicode
filenames. Local development reads the named source files directly. The source
files remain human-readable, and production cleanup removes the duplicate
Unicode copies from `dist`.

- Taiwan uses the Ministry of the Interior 20m DTM from
  <https://data.gov.tw/dataset/35430/>.
- Japan uses the Geospatial Information Authority of Japan DEM10B elevation
  tiles, resampled from 10m to 20m:
  <https://maps.gsi.go.jp/development/ichiran.html#dem>.

The elevation data lives in `.dem/` at the project root, which git ignores:
Taiwan's `dem_20m.tif` at `.dem/taiwan/dem_20m.tif` and GSI tiles under
`.dem/japan/`. Then run:

```sh
npm run contours:generate
```

Use `--map taiwan|japan` or `--mountain 山名` to generate a subset. From the
command line the generator downloads GSI tiles it lacks; `--taiwan-dem` and
`--cache` point it elsewhere.

In development, saving a mountain whose contour must be redrawn calls the same
generator with `--offline`, so it only reads `.dem/`. When data is missing, the
save writes nothing and the mountain manager offers a Download button: the
whole Taiwan DEM (about 101 MB), or the Japan tiles that contour needs. The
save runs again once the download finishes.

Raw DEM formats, coordinate systems, and GSI tile encoding are in
[docs/elevation-data.md](../../docs/elevation-data.md).

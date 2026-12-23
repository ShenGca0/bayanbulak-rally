# Credits and licences

The source code is MIT (see [LICENSE](LICENSE)). The material below is not covered by it and keeps its own licence. If you pass the game on, keep this file and the credits page in the game (Settings, last tab).

## Map

| Used for | Source | Licence |
| --- | --- | --- |
| Route of the G217 | [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) |
| Ground colour from above | [EOxCloudless by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2016)](https://cloudless.eox.at) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Terrain heights | [Terrain Tiles: SRTM and GMTED2010 data courtesy of the U.S. Geological Survey, ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration](https://registry.opendata.aws/terrain-tiles/) | [public domain sources](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) |

The road data in `src/data/stage.json`, `src/data/sprint/stage.json` and `data/*.json` is derived from OpenStreetMap and is available under the ODbL.

## Recordings

All recordings were cut, filtered, changed in speed and levelled. The adapted cuts of CC BY-SA recordings (inside `src/assets/snd/rec.bin`) stay under the same licence.

| Used for | Recording | Author | Licence |
| --- | --- | --- | --- |
| Quattro engine | [Audi Sport Quattro S1 (1985)](https://commons.wikimedia.org/wiki/File:Audi_Sport_Quattro_S1_%281985%29.ogg) | Edvvc | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) |
| Delta engine | [Lancia Delta Integrale - engine and exhaust sound (YouTube 0qq7MZ00ipI)](https://commons.wikimedia.org/wiki/File:Lancia_Delta_Integrale_-_engine_and_exhaust_sound_%28YouTube_0qq7MZ00ipI%29.opus) | Grzegorz Kalinecki (YouTube) | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
| Impreza engine | [Subaru WRX STI - engine and exhaust sound (YouTube--bynUdphkbc)](https://commons.wikimedia.org/wiki/File:Subaru_WRX_STI_-_engine_and_exhaust_sound_%28YouTube--bynUdphkbc%29.opus) | Hungarian Supercar Spotters (YouTube) | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
| Polo engine, lift-off | [Audi S1 with Armytrix exhaust - engine and exhaust sound (YouTube FAEa35ECARg)](https://commons.wikimedia.org/wiki/File:Audi_S1_with_Armytrix_exhaust_-_engine_and_exhaust_sound_%28YouTube_FAEa35ECARg%29.opus) | ARMYTRIX OFFICIAL SECOND CHANNEL (YouTube) | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
| Polo engine under load, blow-off valve | [Peugeot 406 Turbo (turbocharged, HKS blow-off valve) - engine and exhaust sound (YouTube kx0Tvu4 K04)](https://commons.wikimedia.org/wiki/File:Peugeot_406_Turbo_%28turbocharged,_HKS_blow-off_valve%29_-_engine_and_exhaust_sound_%28YouTube_kx0Tvu4_K04%29.opus) | nick7100 (YouTube) | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
| Metal impacts | [Metal Clanging Noises](https://commons.wikimedia.org/wiki/File:Metal_Clanging_Noises.ogg) | Camshaft64 | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| Wind | [Wind in Swedish pine forest at 25 mps](https://commons.wikimedia.org/wiki/File:Wind_in_Swedish_pine_forest_at_25_mps.ogg) | W.carter | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| Pace notes, human voice | [Rally Co-Driver Pacenote Cues](https://freesound.org/people/SentientMattress/sounds/833028/) | SentientMattress | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

The author of the pace-note recording asks that it not be used with generative AI. Please respect that for `src/assets/snd/voice_en.bin`.

## Pictures

| Used for | Source | Licence |
| --- | --- | --- |
| Rock, gravel, asphalt and grass scans | [Poly Haven: Rock Face 03, Gravel Road, Asphalt 02, Aerial Grass Rock](https://polyhaven.com) | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |

The comic panels (`src/assets/tex/comic_*.webp`) were made for this game with an image generator and are released under the [MIT licence](LICENSE), like the code. Everything else you see (cars, drivers, road furniture, trees, graffiti) is modelled or drawn by the code in this repository.

## Trailer, screenshots and music

| What | Source | Licence |
| --- | --- | --- |
| Pictures in `docs/media/` | captured in the game | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| Trailer (attached to the releases) | captured in the game; its sound uses the recordings listed above | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| Music of the trailer and of the menu | written for this project as code (`tools/trailer/sound.js`, `src/audio/`) | [MIT](LICENSE) |

Pictures and trailer show the map and scans credited above.

## Radio

The game carries no songs. The radio plays public internet stations while you are tuned in:

- [Radio Paradise](https://radioparadise.com/listen/stream-links), through the stream addresses it publishes. Listener supported: consider a donation if you like it.
- [Radio Browser](https://www.radio-browser.info), a community directory whose data is in the public domain.

## Names

This is a free fan project. Car names, badges and marks belong to their owners and are used only to identify the cars shown. The project is not affiliated with, endorsed by or sponsored by any car maker, the FIA or the WRC.

## three.js

```
The MIT License

Copyright © 2010-2026 three.js authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

// node tools/credits.mjs  -> CREDITS.md, from the list the game itself shows (src/data/credits.js)
import fs from 'fs';import {CREDITS,LICENCES,MAP_CREDITS,TEX_CREDITS} from '../src/data/credits.js';
const u=s=>s.replace(/\(/g,'%28').replace(/\)/g,'%29'),EN={'Quattro 引擎':'Quattro engine','Delta 引擎':'Delta engine','Impreza 引擎':'Impreza engine','Polo 引擎（收油段）':'Polo engine, lift-off','Polo 引擎（加速段）、泄压阀':'Polo engine under load, blow-off valve','金属撞击':'Metal impacts','风声':'Wind','路书语音（英文真人）':'Pace notes, human voice'};
const three=fs.readFileSync('node_modules/three/LICENSE','utf8').trim();
fs.writeFileSync('CREDITS.md',`# Credits and licences

The source code is MIT (see [LICENSE](LICENSE)). The material below is not covered by it and keeps its own licence. If you pass the game on, keep this file and the credits page in the game (Settings, last tab).

## Map

| Used for | Source | Licence |
| --- | --- | --- |
${MAP_CREDITS.map(c=>`| ${c.en} | [${c.text}](${c.url}) | ${c.licUrl?`[${c.lic}](${c.licUrl})`:c.lic} |`).join('\n')}

The road data in \`src/data/stage.json\`, \`src/data/sprint/stage.json\` and \`data/*.json\` is derived from OpenStreetMap and is available under the ODbL.

## Recordings

All recordings were cut, filtered, changed in speed and levelled. The adapted cuts of CC BY-SA recordings (inside \`src/assets/snd/rec.bin\`) stay under the same licence.

| Used for | Recording | Author | Licence |
| --- | --- | --- | --- |
${CREDITS.map(([use,t,who,lic,url])=>`| ${EN[use]||use} | [${t.replace(/\|/g,'/')}](${u(url)}) | ${who} | [${lic}](${LICENCES[lic]}) |`).join('\n')}

The author of the pace-note recording asks that it not be used with generative AI. Please respect that for \`src/assets/snd/voice_en.bin\`.

## Pictures

| Used for | Source | Licence |
| --- | --- | --- |
${TEX_CREDITS.map(c=>`| ${c.en} | [${c.text}](${c.url}) | [${c.lic}](${c.licUrl}) |`).join('\n')}

The comic panels (\`src/assets/tex/comic_*.webp\`) were made for this game with an image generator and are released under the [MIT licence](LICENSE), like the code. Everything else you see (cars, drivers, road furniture, trees, graffiti) is modelled or drawn by the code in this repository.

## Trailer, screenshots and music

| What | Source | Licence |
| --- | --- | --- |
| Pictures in \`docs/media/\` | captured in the game | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| Trailer (attached to the releases) | captured in the game; its sound uses the recordings listed above | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) |
| Music of the trailer and of the menu | written for this project as code (\`tools/trailer/sound.js\`, \`src/audio/\`) | [MIT](LICENSE) |

Pictures and trailer show the map and scans credited above.

## Radio

The game carries no songs. The radio plays public internet stations while you are tuned in:

- [Radio Paradise](https://radioparadise.com/listen/stream-links), through the stream addresses it publishes. Listener supported: consider a donation if you like it.
- [Radio Browser](https://www.radio-browser.info), a community directory whose data is in the public domain.

## Names

This is a free fan project. Car names, badges and marks belong to their owners and are used only to identify the cars shown. The project is not affiliated with, endorsed by or sponsored by any car maker, the FIA or the WRC.

## three.js

\`\`\`
${three}
\`\`\`
`);console.log('CREDITS.md written');

// Everything on the map and in the scans that asks for a credit. Shown in the settings and written to CREDITS.md (tools/credits.mjs).
const CC0 = 'https://creativecommons.org/publicdomain/zero/1.0/', BY = 'https://creativecommons.org/licenses/by/4.0/';
export const MAP_CREDITS = [
  { use: '赛道路线', en: 'Route of the G217', text: '© OpenStreetMap contributors', url: 'https://www.openstreetmap.org/copyright', lic: 'ODbL 1.0', licUrl: 'https://opendatacommons.org/licenses/odbl/1-0/' },
  { use: '卫星影像', en: 'Ground colour from above', text: 'EOxCloudless by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2016)', url: 'https://cloudless.eox.at', lic: 'CC BY 4.0', licUrl: BY },
  { use: '地形高程', en: 'Terrain heights', text: 'Terrain Tiles: SRTM and GMTED2010 data courtesy of the U.S. Geological Survey, ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration', url: 'https://registry.opendata.aws/terrain-tiles/', lic: 'public domain sources', licUrl: 'https://github.com/tilezen/joerd/blob/master/docs/attribution.md' }];
export const TEX_CREDITS = [{ use: '岩石、碎石、柏油、草坡', en: 'Rock, gravel, asphalt and grass scans', text: 'Poly Haven: Rock Face 03, Gravel Road, Asphalt 02, Aerial Grass Rock', url: 'https://polyhaven.com', lic: 'CC0', licUrl: CC0 }];

// [used for, title, author, licence, source page]
export const CREDITS = [
  ["Quattro 引擎","Audi Sport Quattro S1 (1985)","Edvvc","CC BY-SA 3.0","https://commons.wikimedia.org/wiki/File:Audi_Sport_Quattro_S1_(1985).ogg"],
  ["Delta 引擎","Lancia Delta Integrale - engine and exhaust sound (YouTube 0qq7MZ00ipI)","Grzegorz Kalinecki (YouTube)","CC BY 3.0","https://commons.wikimedia.org/wiki/File:Lancia_Delta_Integrale_-_engine_and_exhaust_sound_(YouTube_0qq7MZ00ipI).opus"],
  ["Impreza 引擎","Subaru WRX STI - engine and exhaust sound (YouTube--bynUdphkbc)","Hungarian Supercar Spotters (YouTube)","CC BY 3.0","https://commons.wikimedia.org/wiki/File:Subaru_WRX_STI_-_engine_and_exhaust_sound_(YouTube--bynUdphkbc).opus"],
  ["Polo 引擎（收油段）","Audi S1 with Armytrix exhaust - engine and exhaust sound (YouTube FAEa35ECARg)","ARMYTRIX OFFICIAL SECOND CHANNEL (YouTube)","CC BY 3.0","https://commons.wikimedia.org/wiki/File:Audi_S1_with_Armytrix_exhaust_-_engine_and_exhaust_sound_(YouTube_FAEa35ECARg).opus"],
  ["Polo 引擎（加速段）、泄压阀","Peugeot 406 Turbo (turbocharged, HKS blow-off valve) - engine and exhaust sound (YouTube kx0Tvu4 K04)","nick7100 (YouTube)","CC BY 3.0","https://commons.wikimedia.org/wiki/File:Peugeot_406_Turbo_(turbocharged,_HKS_blow-off_valve)_-_engine_and_exhaust_sound_(YouTube_kx0Tvu4_K04).opus"],
  ["金属撞击","Metal Clanging Noises","Camshaft64","CC BY-SA 4.0","https://commons.wikimedia.org/wiki/File:Metal_Clanging_Noises.ogg"],
  ["风声","Wind in Swedish pine forest at 25 mps","W.carter","CC BY-SA 4.0","https://commons.wikimedia.org/wiki/File:Wind_in_Swedish_pine_forest_at_25_mps.ogg"],
  ["路书语音（英文真人）","Rally Co-Driver Pacenote Cues","SentientMattress","CC BY 4.0","https://freesound.org/people/SentientMattress/sounds/833028/"],
];
export const LICENCES = {"CC BY 4.0":"https://creativecommons.org/licenses/by/4.0/","CC BY 3.0":"https://creativecommons.org/licenses/by/3.0/","CC BY-SA 3.0":"https://creativecommons.org/licenses/by-sa/3.0/","CC BY-SA 4.0":"https://creativecommons.org/licenses/by-sa/4.0/"};

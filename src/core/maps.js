// The maps of the game. One is active per page load: every module sizes and scatters itself for it at start-up, so another map means a reload with ?map=<id>.
// Elevations are stored relative to 2500 m on every map. Distances are metres along the road.
import passStage from '../data/stage.json'; import passHeight from '../data/height.bin'; import passSat from '../data/sat.jpg';
import sprintStage from '../data/sprint/stage.json'; import sprintHeight from '../data/sprint/height.bin'; import sprintSat from '../data/sprint/sat.jpg';
const ASPHALT = 0, GRAVEL = 1;

export const MAPS = {
  pass: {
    id: 'pass', name: '铁力买提达坂', load: '铺设铁力买提盘山路…', kicker: 'G217 独库公路 · 铁力买提达坂 · 和静县巴音布鲁克以南',
    stage: passStage, height: passHeight, sat: passSat,
    zones: [[0, ASPHALT], [8400, GRAVEL], [13200, ASPHALT], [16900, GRAVEL], [17700, ASPHALT]],
    stages: [
      { id: 'full', name: '铁力买提·全程', tag: '长距离', from: 120, to: 19640, text: '铁力买提达坂南北全程：从北坡起点爬升，穿过 1.9 公里的达坂隧道，再沿南坡天梯一路俯冲到河谷。耐力与记忆的考验。' },
      { id: 'south', name: '南坡天梯', tag: '推荐', from: 5840, to: 17500, text: '冲出隧道南口即是悬崖之上的回头弯群。柏油与砂石交替，一路下坡六百多米——这里是决定胜负的地方。' },
      { id: 'north', name: '北坡冲顶', tag: '短距离', from: 120, to: 3780, text: '短而急的北坡冲刺：长回头弯接发卡弯，一路爬向隧道北口。适合练手，也适合刷秒。' }],
    splits: {
      full: [[2200, '北坡发卡'], [3828, '隧道北口'], [5708, '隧道南口'], [8400, '天梯砂石'], [11200, '连环弯'], [13200, '砂石终点'], [15700, '末段发卡']],
      south: [[8400, '天梯砂石'], [10800, '连环弯'], [13200, '砂石终点'], [15700, '末段发卡']],
      north: [[1400, '长弯'], [2200, '北坡发卡']] },
    showroom: { title: 7190, car: 6840, free: 6320, full: 300, south: 6320, north: 760 }, freeSpot: 5760,
    teleports: [120, 1350, 3780, 5760, 6150, 8420, 10500, 13250, 15650, 17750, 19300],
    places: [[0, '北坡起点'], [1300, '北坡发卡弯'], [2450, '隧道北引道'], [3828, '铁力买提隧道'], [5708, '隧道南口'], [6100, '南坡天梯'], [8400, '天梯砂石路'], [10100, '九曲连环'], [13200, '峡谷回头弯'], [16900, '谷口砂石段'], [17700, '河谷直道']],
    labels: [
      { s: 120, text: '北坡起点', dx: -26, dy: -18 }, { s: 2156, text: '北坡发卡弯', dx: 30, dy: 22 },
      { s: 4768, text: '铁力买提隧道 1.9 km', dx: 34, dy: 0 }, { s: 7500, text: '南坡天梯', dx: 36, dy: -20 },
      { s: 10668, text: '九曲连环', dx: -40, dy: -30 }, { s: 15746, text: '回头弯群', dx: -30, dy: -34 },
      { s: 19000, text: '河谷直道', dx: -20, dy: 30 }],
    signs: { descent: [5752, 9950, 13950], ascent: [3690, 8250], limit: [2080, 7040, 11760, 15300], limitBack: [2320, 7760, 12320, 16300], slow: [8370, 16870], km: k => 1046 + k,
      guide: ['铁力买提  12 km  ↑', '大龙池    38 km'], guideN: ['巴音布鲁克  46 km  ↑', '铁力买提隧道  12 km'], speed: '30' },
    board: '铁力买提达坂 · 3200 m', crowdK: .026
  },
  sprint: {
    id: 'sprint', name: '巴音布鲁克河谷', load: '铺设草原河谷快速路…', kicker: 'G217 独库公路 · 铁力买提达坂以北的草原河谷 · 通往巴音布鲁克',
    stage: sprintStage, height: sprintHeight, sat: sprintSat,
    zones: [[0, ASPHALT], [5000, GRAVEL], [6100, ASPHALT]],
    stages: [
      { id: 'sprint', name: '草原冲刺', tag: '高速冲刺', from: 100, to: 7940, text: '达坂脚下一路向北，顺着河谷下坡奔向巴音布鲁克。没有一个发卡弯，全是能踩满油门的大直道和高速缓弯，拼的是胆量与走线。' },
      { id: 'dash', name: '河湾短冲', tag: '超短距离', from: 2500, to: 6060, text: '只取河谷里弯最密的一段：连续缓弯接四个河湾，最后一公里高速砂石冲线。一分多钟见分晓。' }],
    splits: { sprint: [[1600, '河谷快道'], [2900, '连续缓弯'], [4000, '河湾'], [5000, '砂石快道'], [6100, '草滩直道']], dash: [[3400, '连续缓弯'], [4300, '河湾'], [5000, '砂石快道']] },
    showroom: { title: 4120, car: 3500, free: 1200, sprint: 300, dash: 2700 }, freeSpot: 120,
    teleports: [120, 1200, 2700, 4000, 4980, 6120, 7300],
    places: [[0, '达坂脚下'], [1000, '河谷快道'], [2700, '连续缓弯'], [3950, '河湾'], [5000, '砂石快道'], [6100, '草滩大直道'], [7300, '谷口缓弯']],
    labels: [
      { s: 100, text: '达坂脚下', dx: -26, dy: 18 }, { s: 1900, text: '河谷快道', dx: -34, dy: -20 }, { s: 4180, text: '河湾', dx: -40, dy: -24 },
      { s: 5500, text: '砂石快道', dx: 34, dy: 20 }, { s: 6700, text: '草滩大直道', dx: -36, dy: -14 }],
    signs: { descent: [420], ascent: [7600], limit: [2700, 3900], limitBack: [4900, 7500], slow: [4970], km: k => 1038 - k,
      guide: ['巴音布鲁克  78 km  ↑', '铁力买提隧道  14 km ↓'], guideN: ['铁力买提隧道  22 km  ↑', '大龙池    60 km'], speed: '60' },
    board: '巴音布鲁克草原 · 2700 m', crowdK: .0062
  }
};
const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('map');
export const MAP = MAPS[asked] || MAPS.pass;
for (const m of Object.values(MAPS)) for (const s of m.stages) s.map = m.id;
export const ALL_STAGES = Object.values(MAPS).flatMap(m => m.stages);
/** address of this page on another map; extra: further parameters */
export function mapUrl(id, extra = {}) { const u = new URL(location.href); u.searchParams.set('map', id); for (const k of ['go', 's', 'stage', 'classic']) u.searchParams.delete(k); for (const [k, v] of Object.entries(extra)) u.searchParams.set(k, v); return u.href; }

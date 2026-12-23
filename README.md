# 巴音布鲁克 · 天山拉力 / Bayanbulak Rally

[English below](#english)

免费开源的网页拉力赛车游戏。整个游戏是一个 HTML 文件，跑的是真实的 G217 独库公路铁力买提达坂段：19.9 公里，13 个回头弯，一条 1.9 公里的隧道，地形和路线都来自真实地图。

第二张地图是“巴音布鲁克河谷”：同一条公路北坡下段的 8 公里快速弯，没有回头弯，适合一到三分钟一局的冲刺赛。

**[下载游戏](../../releases/latest/download/bayanbulak-rally.html)**（约 21 MB，一个文件）：下载后双击，用 Chrome 或 Edge 打开就能玩，不用安装。

![河谷里的 Impreza](docs/media/valley.webp)

| | |
| --- | --- |
| ![漂移过弯](docs/media/drift.webp) | ![雨中的驾驶舱](docs/media/cockpit.webp) |
| ![隧道灯光秀](docs/media/tunnel.webp) | ![波普空间](docs/media/pop.webp) |
| ![回头弯](docs/media/hairpin.webp) | ![冲刺赛地图：巴音布鲁克河谷](docs/media/sprint.webp) |
| ![暴雨](docs/media/rain.webp) | ![雪天驾驶舱](docs/media/snow.webp) |

## 玩法

| 地图 | 赛段 | 长度 |
| --- | --- | --- |
| 铁力买提达坂 | 铁力买提·全程、北坡冲顶、南坡天梯 | 19.5、3.7、11.7 公里 |
| 巴音布鲁克河谷 | 草原冲刺、河湾短冲 | 7.8、3.6 公里 |

- 昼夜和天气持续变化：雨会积水，雪会盖住路面，雾和沙尘会挡视线，抓地随之改变。
- 四台车：Polo WRC、Delta Integrale、Sport Quattro、Impreza。
- 驾驶舱视角里有车手、仪表和收音机；真人录音的英文路书，配中文字幕。
- 隧道里有灯光秀；每个短赛段会随机进入一次漫画风的“波普空间”。
- 两种风格，主菜单第三项一键切换：**波普**（默认）带漫画特效、波普空间和漫画界面，氮气靠路上的氮气盒补充；**原味**只留写实画面，没有氮气盒，氮气随时间自动回复。
- 雨滴会顺着车窗随加速、刹车和转弯流动，雨刷能刮掉；雪会贴在玻璃边角慢慢化开。
- 收音机能收网络电台，也能导入自己的歌（只存在本机浏览器里）。

| 操作 | 键盘 |
| --- | --- |
| 油门、刹车、转向 | W S A D 或方向键 |
| 手刹 | 空格 |
| 氮气 | F 或右 Shift；波普靠氮气盒补充，原味自动回复 |
| 换挡（手动时） | Q / E |
| 视角、车灯、回到路上 | C、L、R |
| 收音机换台、上一首、下一首 | T、[、] |
| 拍照、暂停 | P、Esc |

也支持手柄。需要电脑、独立显卡和最新的 Chrome 或 Edge，没有触屏操作。首次打开约下载 20 MB。换地图时页面会自动重新载入一次。

## 自己构建

需要 Node 22 或更新版本。

```
npm ci
npm run build
```

成品是 `site/index.html`，双击就能玩，不需要服务器。

想让收音机默认带上自己的歌，可以另做一份只在本机用的版本：

```
node tools/songs.mjs "放歌的文件夹" dist/music
node tools/build.mjs --min --out=dist/index.html --songs=music/
```

`dist/` 已写进 `.gitignore`。没有授权的歌请不要上传。

## 放到 GitHub Pages（可选）

在 Settings → Pages 里把 Source 选成 GitHub Actions，再到 Actions 里手动运行一次 Pages 流程，打开网址就直接进游戏。公开版不含任何歌曲。

## 目录

| 位置 | 内容 |
| --- | --- |
| `src/core`、`src/vehicle` | 赛道数据、车辆物理、操控辅助、镜头 |
| `src/terrain`、`src/sky`、`src/props`、`src/fx` | 地形、天空与天气、树木与路边设施、粒子与漫画特效 |
| `src/cars` | 用代码建模的赛车、驾驶舱和车手 |
| `src/audio`、`src/ui` | 声音、收音机、菜单与仪表 |
| `tools` | 构建、数据处理、测试拍图 |

## 许可

代码是 [MIT](LICENSE)。地图、录音和扫描材质保留各自的许可，见 [CREDITS.md](CREDITS.md)。

这是免费的爱好者项目，与任何车厂或赛事方无关。车名与车标归各自所有者。

---

## English

A free, open source rally game in a single HTML file. The stage is the real G217 (Duku Highway) over the Tielimaiti pass in the Tian Shan: 19.9 km, 13 hairpins and a 1.9 km tunnel, built from real map and terrain data. A second map, the Bayanbulak valley, uses 8 km of fast bends further down the same road for short sprint races (7.8 and 3.6 km).

Day, night and weather keep changing and take the grip with them. There are four rally cars, a full cockpit view, recorded English pace notes, a tunnel light show, a comic-book "Pop Space" that turns up at random, and a car radio that plays internet stations or your own files. The third item of the main menu switches between **Pop** (the default: comic effects, Pop Space, nitro boxes on the road) and **Original** (realistic only, no boxes, nitro refills with time). The menus are in Chinese.

**Controls:** WASD or arrows to drive, Space for the handbrake, F for nitro, Q and E to shift, C camera, L lights, R back to the road, T radio station, P photo mode, Esc pause. Gamepads work too. You need a computer with a dedicated graphics card and a recent Chrome or Edge.

**Build** (Node 22 or newer): `npm ci`, then `npm run build`. The result is `site/index.html`; open it directly, no server needed.

**Play:** [download the single HTML file](../../releases/latest/download/bayanbulak-rally.html) and open it in Chrome or Edge.

The code is [MIT](LICENSE). Map data, recordings and scans keep their own licences, see [CREDITS.md](CREDITS.md). This is a fan project and is not affiliated with any car maker or championship.

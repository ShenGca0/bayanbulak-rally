// All interface CSS. Lengths written as "24u" mean 24 px on a 1280×720 screen and scale with the window.
import { RADIO_CSS } from './radioui.js';
const CSS = `
#bbr{--u:max(.7px,min(.078125vw,.138889vh));--accent:#ffb21a;--paper:#f7f4ee;--mute:#a3acb8;--plate:rgba(9,12,17,.74);--line:rgba(255,255,255,.13);
  position:fixed;inset:0;z-index:10;pointer-events:none;color:var(--paper);font-family:"Microsoft YaHei","PingFang SC","Noto Sans CJK SC","Segoe UI",sans-serif;font-size:14u;line-height:1.4;user-select:none;overflow:hidden}
:where(#bbr *){box-sizing:border-box;margin:0;padding:0}
:where(#bbr button){font:inherit;color:inherit}
#bbr .n{font-family:"Bahnschrift","DIN Alternate","Segoe UI","Microsoft YaHei",sans-serif;font-variant-numeric:tabular-nums}
.hud-w{position:absolute;display:block}
.hud{position:absolute;inset:0}
.hud.cockpit .hud-w{opacity:.78;transition:opacity .4s}
.hud.cockpit .hud-damage,.hud.cockpit .hud-tach,.hud-gs{display:none}
.hud.cockpit:not(.tft) .hud-gs{display:flex;align-items:baseline;gap:9u;position:absolute;right:24u;bottom:18u;padding:3u 13u 4u;background:rgba(9,12,17,.5);font-weight:700;transform:skewX(-8deg)}
.hud-gs:after{content:'';position:absolute;left:0;bottom:-7u;height:5u;width:var(--nt,100%);background:#22d3ff}.hud-gs.nos:after{background:#fff;box-shadow:0 0 12u #22d3ff}
.hud-gs b{font-size:30u;line-height:1.1;color:var(--accent)}.hud-gs span{font-size:15u;opacity:.85}.hud-gs.over b{color:#ff4d3d}
.hud.cockpit .hud-mini{transform:scale(.72);transform-origin:0 100%}
.hud.cockpit .hud-strip{transform:translateX(-92u) scale(.92);transform-origin:50% 0}

.hud-tach{transform-origin:54% 53%}
/* printed look: in the comic world, or everywhere when the settings say so. It runs at the full frame rate */
#bbr.popui{--accent:#ffe500;--paper:#fffaf0;--mute:#ffc4e2;--plate:rgba(23,9,58,.96);--line:rgba(255,250,240,.45);--k:#0b0618;--ph:#ff2f8e;--dot:radial-gradient(circle,rgba(255,47,142,.55) 32%,transparent 36%) 0 0/9u 9u}
#bbr.popui .n,#bbr.popui .count,#bbr.popui .hud-gs{font-family:Impact,"Arial Black","Microsoft YaHei",sans-serif;font-weight:400;font-style:italic}
#bbr.popui .hud-w{filter:drop-shadow(4u 4u 0 var(--ph))}
#bbr.popui .hud.cockpit .hud-w{opacity:.95}
#bbr.popui .hud-gs{background:#17093a;border:3u solid var(--paper);outline:3u solid var(--k);box-shadow:7u 7u 0 var(--ph)}
#bbr.popui .hud-gs b{color:var(--accent);text-shadow:3u 3u 0 var(--ph)}
#bbr.popui :is(.logo .big,.h1,.count,.res .time,.facts b){-webkit-text-stroke:.09em var(--k);paint-order:stroke fill;text-shadow:.05em .06em 0 var(--ph)}
#bbr.popui :is(.scrim-left,.scrim-car){background:radial-gradient(circle,rgba(255,47,142,.5) 30%,transparent 34%) 0 0/14u 14u,linear-gradient(90deg,rgba(23,9,58,.97) 0%,rgba(23,9,58,.90) 30%,rgba(23,9,58,.35) 56%,rgba(23,9,58,0) 70%);-webkit-mask:linear-gradient(90deg,#000 34%,transparent 74%),linear-gradient(#000,#000) 0 0/0 0}
#bbr.popui :is(.scrim-full,.scrim-dim){background:radial-gradient(circle,rgba(255,47,142,.24) 30%,transparent 34%) 0 0/14u 14u,linear-gradient(115deg,rgba(36,56,240,.80),rgba(23,9,58,.93) 55%,rgba(122,44,255,.80))}
#bbr.popui :is(.btn,.mi,.opt,.tab,.card,.stage,.steps span){background:#17093a;border:3u solid var(--k);box-shadow:0 0 0 2u var(--paper),5u 5u 0 2u var(--ph);clip-path:none}
#bbr.popui .mi{margin-bottom:6u}
#bbr.popui .opt{margin-bottom:9u;border-width:2u;box-shadow:0 0 0 1.5u var(--paper),3u 3u 0 1.5u var(--ph)}
#bbr.popui :is(.btn.primary,.btn.foc,.mi.foc,.tab.foc,.tab.sel,.card.foc,.stage.foc,.steps span.on){background:var(--accent);color:var(--k)}
#bbr.popui .opt.foc{background:#5a1ea8;box-shadow:0 0 0 2u var(--accent),4u 4u 0 2u var(--ph)}
#bbr.popui :is(.mapbox,.profbox){border:3u solid var(--k);box-shadow:0 0 0 2.5u var(--paper),7u 7u 0 2.5u var(--ph)}
#bbr.popui .hints{background:#17093a}
#bbr.popui :is(.stats div,.facts div){border-left:4u solid var(--ph)}
#bbr.popui :is(.card.sel,.stage.sel){background:#7a1457}
#bbr.popui :is(.btn.foc,.mi.foc,.card.foc,.tab.foc){box-shadow:0 0 0 3u var(--paper),7u 7u 0 3u #22d3ff}
#bbr.popui .kicker:before{height:7u;background:repeating-linear-gradient(115deg,var(--accent) 0 5u,var(--ph) 5u 10u)}
#bbr.popui .flag{-webkit-text-stroke:.10em var(--k);paint-order:stroke fill;text-shadow:.06em .07em 0 var(--ph)}
#bbr.popui :is(.ban,.tip span){clip-path:none;text-shadow:none;background:var(--accent);color:var(--k);border:3u solid var(--k);box-shadow:0 0 0 2u var(--paper),6u 6u 0 2u var(--ph)}
#bbr.popui .ban.bad{background:#ff2f4e;color:#fffaf0}
#bbr.popui .ban.good{background:#3dffa2;color:#0b0618}
#bbr.popui .warn span{background:#ff2f4e;border:3u solid var(--k);box-shadow:0 0 0 3u var(--accent),7u 7u 0 3u var(--k)}
#bbr.popui kbd{background:var(--paper);color:var(--k);border:2u solid var(--k)}

/* screens */
.scr{position:absolute;inset:0;pointer-events:auto;animation:bbrFade .35s ease both}
.scr .rise{animation:bbrRise .45s cubic-bezier(.2,.75,.25,1) both}
@keyframes bbrFade{from{opacity:0}to{opacity:1}}
@keyframes bbrRise{from{opacity:0;transform:translateY(18u)}to{opacity:1;transform:none}}
@keyframes bbrSlide{from{opacity:0;transform:translateX(-30u)}to{opacity:1;transform:none}}
.scrim-left{background:linear-gradient(90deg,rgba(5,8,12,.92) 0%,rgba(5,8,12,.74) 30%,rgba(5,8,12,.18) 55%,rgba(5,8,12,0) 68%),linear-gradient(0deg,rgba(5,8,12,.55),rgba(5,8,12,0) 30%)}
.scrim-car{background:linear-gradient(90deg,rgba(5,8,12,.9) 0%,rgba(5,8,12,.66) 26%,rgba(5,8,12,0) 46%),linear-gradient(0deg,rgba(5,8,12,.8),rgba(5,8,12,0) 34%),linear-gradient(180deg,rgba(5,8,12,.55),rgba(5,8,12,0) 16%)}
.scrim-full{background:linear-gradient(105deg,rgba(5,8,12,.78) 0%,rgba(6,10,15,.58) 45%,rgba(8,12,18,.42) 100%);backdrop-filter:blur(9u) saturate(1.15);-webkit-backdrop-filter:blur(9u) saturate(1.15)}
.scrim-dim{background:linear-gradient(90deg,rgba(5,8,12,.72),rgba(5,8,12,.42) 60%,rgba(5,8,12,.55))}
.abs{position:absolute}

/* headings */
.kicker{display:flex;align-items:center;gap:10u;font-size:13u;font-weight:700;letter-spacing:.14em;color:var(--accent)}
.kicker:before{content:"";width:28u;height:4u;background:var(--accent);transform:skewX(-30deg)}
.h1{font-size:34u;font-weight:900;font-style:italic;line-height:1.15;letter-spacing:.02em}
.head{position:absolute;left:48u;top:30u}
.steps{position:absolute;right:48u;top:40u;display:flex;gap:6u}
.steps span{padding:5u 16u;background:rgba(9,12,17,.7);transform:skewX(-14deg);font-size:12u;font-weight:700;color:var(--mute);border-bottom:2u solid transparent}
.steps span.on{color:var(--paper);border-bottom-color:var(--accent)}
.steps span.done{color:var(--accent)}

/* title */
.logo{position:absolute;left:70u;top:66u}
.logo .big{font-size:88u;font-weight:900;font-style:italic;letter-spacing:.04em;line-height:1.08;text-shadow:0 6u 30u rgba(0,0,0,.45);white-space:nowrap}
.logo .sub{display:flex;align-items:center;gap:16u;margin-top:12u}
.logo .sub b{font-size:34u;font-weight:900;font-style:italic;background:var(--accent);color:#0a0d12;padding:0 24u 2u 18u;clip-path:polygon(10u 0,100% 0,calc(100% - 10u) 100%,0 100%)}
.logo .sub i{font-size:17u;font-weight:600;letter-spacing:.42em;font-style:normal;color:var(--paper);opacity:.85}
.facts{position:absolute;left:74u;top:262u;display:flex;gap:28u}
.facts div{border-left:2u solid var(--accent);padding-left:10u}
.facts b{display:block;font-size:24u;font-weight:700;line-height:1.1}
.facts span{font-size:11.5u;color:var(--mute)}
.menu{position:absolute;left:62u;top:354u;display:flex;flex-direction:column;gap:6u;width:380u}
.mi{display:flex;align-items:baseline;gap:14u;padding:9u 18u 9u 16u;cursor:pointer;background:rgba(9,12,17,.45);clip-path:polygon(0 0,100% 0,calc(100% - 16u) 100%,0 100%);border-left:4u solid rgba(255,255,255,.18);transition:background .16s,transform .16s,border-color .16s}
.mi b{font-size:23u;font-weight:900;font-style:italic;white-space:nowrap}
.mi span{font-size:11.5u;color:var(--mute);white-space:nowrap;overflow:hidden}
.mi.foc{background:var(--accent);color:#0a0d12;border-left-color:#fff;transform:translateX(12u)}
.mi.foc span{color:#3a2a06;font-weight:700}
.mi.compact{padding:7u 16u}
.mi.compact b{font-size:19u}

/* buttons */
.row{display:flex;gap:12u;align-items:center}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8u;min-width:132u;padding:10u 26u;cursor:pointer;font-weight:800;font-size:15u;background:rgba(14,19,27,.88);border:0;color:var(--paper);transform:skewX(-10deg);box-shadow:inset 0 -3u 0 rgba(255,255,255,.16);transition:background .15s,box-shadow .15s,transform .15s}
.btn>i{font-style:normal;display:inline-block;transform:skewX(10deg);white-space:nowrap}
.btn.foc{background:var(--paper);color:#0a0d12;box-shadow:inset 0 -3u 0 var(--accent),0 0 0 2u #fff,0 6u 24u rgba(0,0,0,.45);transform:skewX(-10deg) translateY(-2u)}
.btn.primary{background:var(--accent);color:#0a0d12;box-shadow:inset 0 -3u 0 rgba(0,0,0,.28)}
.btn.primary.foc{background:#ffc233;box-shadow:0 0 0 3u #fff,0 6u 28u rgba(255,178,26,.6)}
.btn.big{font-size:21u;padding:13u 46u;min-width:230u}

/* car select */
.carinfo{position:absolute;left:48u;top:98u;width:334u}
.carinfo .yr{font-size:15u;color:var(--accent);font-weight:700}
.carinfo .nm{font-size:30u;font-weight:900;font-style:italic;line-height:1.1;margin:2u 0 4u;min-height:66u}
.carinfo .bl{font-size:13u;color:var(--mute)}
.carinfo canvas{display:block;margin:4u 0 2u}
.spec{display:grid;grid-template-columns:auto 1fr auto auto;gap:3u 10u;align-items:center;font-size:12u}
.spec u{text-decoration:none;color:var(--mute);min-width:18u;text-align:right;font-size:11u}
.spec u.top{color:var(--accent);font-weight:700}
.spec span{color:var(--mute)}
.spec em{height:5u;background:rgba(255,255,255,.14);position:relative;transform:skewX(-20deg)}
.spec em i{position:absolute;left:0;top:0;bottom:0;background:var(--accent);transition:width .4s cubic-bezier(.2,.8,.2,1)}
.spec b{font-weight:700;text-align:right;min-width:70u}
.cards{position:absolute;left:48u;right:48u;bottom:100u;display:grid;grid-template-columns:repeat(4,1fr);gap:12u}
.card{cursor:pointer;background:rgba(10,14,20,.82);padding:10u 16u 11u 18u;border-top:3u solid rgba(255,255,255,.16);transition:transform .16s,background .16s,border-color .16s;clip-path:polygon(10u 0,100% 0,calc(100% - 10u) 100%,0 100%)}
.card small{display:block;font-size:11u;color:var(--mute);padding-left:6u}
.card b{display:block;font-size:15u;font-weight:800;padding-left:6u;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.card.sel{border-top-color:var(--accent);background:rgba(34,28,14,.92)}
.card.foc{transform:translateY(-6u);background:var(--accent);color:#0a0d12;border-top-color:#fff}
.card.foc small{color:#3a2a06}
.foot{position:absolute;left:48u;right:48u;bottom:44u;display:flex;justify-content:space-between;align-items:center}

/* stage select */
.stages{position:absolute;left:48u;top:104u;width:356u;display:flex;flex-direction:column;gap:5u}
.stage{cursor:pointer;background:rgba(14,19,27,.9);padding:4u 16u 5u;border-left:4u solid rgba(255,255,255,.18);transition:transform .16s,background .16s}
.stage b{font-size:17u;font-weight:900;font-style:italic}
.stage .meta{display:flex;justify-content:space-between;font-size:12u;color:var(--mute)}
.stage.sel{border-left-color:var(--accent);background:rgba(38,31,14,.94)}
.stage.foc{transform:translateX(8u);background:var(--accent);color:#0a0d12;border-left-color:#fff}
.stage.foc .meta{color:#3a2a06}
.sinfo{position:absolute;left:48u;top:392u;width:356u}
.sinfo p{font-size:13u;color:#d6dbe2;min-height:58u}
.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:12u 8u;margin-top:14u}
.stats div{border-left:2u solid var(--accent);padding-left:8u}
.stats b{display:block;font-size:19u;font-weight:700;line-height:1.15}
.stats span{font-size:11u;color:var(--mute)}
.legend{display:flex;gap:14u;margin-top:22u;font-size:11.5u;color:var(--mute)}
.legend i{display:inline-block;width:18u;height:4u;margin-right:5u;vertical-align:middle}
.mapbox{position:absolute;left:430u;top:82u;width:802u;height:418u;border:1u solid var(--line);background:#0c1016}
.profbox{position:absolute;left:430u;top:508u;width:802u;height:112u;background:rgba(9,12,17,.8);border:1u solid var(--line)}
.mapbox canvas,.profbox canvas{position:absolute;left:0;top:0;width:100%;height:100%}

/* conditions */
.cond{position:absolute;left:48u;top:100u;width:424u}
.sec{font-size:12u;font-weight:800;color:var(--mute);letter-spacing:.12em;margin:0 0 8u;display:flex;justify-content:space-between;align-items:baseline}
.clock{font-size:34u;font-weight:700;font-style:italic;color:var(--paper);letter-spacing:0;line-height:1}
.slider{position:relative;height:30u;cursor:pointer;border:2u solid transparent}
.slider .trk{position:absolute;left:8u;right:8u;top:10u;height:7u;background:rgba(255,255,255,.16)}
.slider .trk i{position:absolute;left:0;top:0;bottom:0;background:var(--accent)}
.slider .knob{position:absolute;top:2u;width:12u;height:23u;margin-left:-6u;background:#fff;transform:skewX(-12deg);box-shadow:0 0 0 2u rgba(0,0,0,.5)}
.slider.sky .trk{background:linear-gradient(90deg,#0b1230 0%,#141c40 20%,#e8805a 27%,#8fc0f0 36%,#bfe0ff 50%,#8fc0f0 66%,#ffb066 77%,#3a2a5a 82%,#0b1230 92%)}
.slider.sky .trk i{display:none}
.slider.foc,.f.foc>.slider{border-color:var(--accent);background:rgba(255,178,26,.14)}
.presets{display:grid;grid-template-columns:repeat(4,1fr);gap:8u;margin:8u 0 20u}
.chipbtn{cursor:pointer;text-align:center;padding:6u 4u;background:rgba(14,19,27,.88);font-size:12u;font-weight:700;border-bottom:2u solid rgba(255,255,255,.14);transition:background .15s}
.chipbtn small{display:block;font-size:10.5u;color:var(--mute);font-weight:400}
.chipbtn.sel{border-bottom-color:var(--accent);color:var(--accent)}
.chipbtn.foc{background:var(--accent);color:#0a0d12;border-bottom-color:#fff}
.chipbtn.foc small{color:#3a2a06}
.wgrid{display:grid;grid-template-columns:repeat(3,1fr);gap:8u;margin-bottom:20u}
.wt{display:flex;align-items:center;gap:10u;padding:8u 10u}
.wt canvas{width:26u;height:26u;flex:none}
.wt span{font-size:13u;font-weight:700}

/* option rows (conditions, settings, photo) */
.opt{display:flex;align-items:center;justify-content:space-between;gap:14u;padding:7u 12u;background:rgba(14,19,27,.82);border-left:3u solid transparent;margin-bottom:4u;cursor:pointer;min-height:36u}
.opt label{font-weight:700;font-size:13.5u;cursor:pointer}
.opt label small{display:block;font-weight:400;font-size:11u;color:var(--mute)}
.opt .val{display:flex;align-items:center;gap:8u;font-weight:800;min-width:170u;justify-content:flex-end}
.opt .val s{text-decoration:none;cursor:pointer;width:22u;height:22u;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,.1);transform:skewX(-10deg)}
.opt .val s:hover{background:rgba(255,255,255,.28)}
.opt .val span{min-width:96u;text-align:center;white-space:nowrap}
.opt .val .slider{width:170u;height:26u}
.opt .val .slider .trk{top:8u}
.opt .val .slider .knob{top:1u;height:20u}
.opt .val em{font-style:normal;min-width:40u;text-align:right}
.opt.foc{border-left-color:var(--accent);background:rgba(60,45,12,.95);box-shadow:0 0 0 1.5u var(--accent)}
.opt.foc .val s{background:var(--accent);color:#0a0d12}
.opt.off{opacity:.45}

/* settings, help, lists */
.panel{position:absolute;left:50%;top:104u;width:720u;margin-left:-360u}
.panel.long{bottom:46u;display:flex;flex-direction:column}.pbody{flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;scrollbar-width:thin;scrollbar-color:rgba(255,255,255,.35) transparent;padding:0 6u 22u 0;margin-right:-6u;-webkit-mask-image:linear-gradient(#000 calc(100% - 22u),transparent);mask-image:linear-gradient(#000 calc(100% - 22u),transparent)}
.tabs{display:flex;gap:6u;margin-bottom:12u}
.tab{cursor:pointer;flex:1;text-align:center;padding:8u 0;background:rgba(14,19,27,.82);font-weight:800;transform:skewX(-12deg);border-bottom:3u solid transparent}
.tab.sel{border-bottom-color:var(--accent);color:var(--accent)}
.tab.foc{background:var(--accent);color:#0a0d12}
.note{font-size:12u;color:var(--mute);margin-top:8u;min-height:20u}
.note.warn{color:var(--accent);font-weight:700}
.help{position:absolute;left:96u;right:96u;top:100u;display:grid;grid-template-columns:1.05fr 1fr;gap:36u}
.help table{width:100%;border-collapse:collapse;font-size:13u}
.help td{padding:4.2u 0;border-bottom:1u solid var(--line)}
.help td:first-child{width:36%;white-space:nowrap}
.help h3{font-size:14u;color:var(--accent);margin-bottom:6u;letter-spacing:.1em}
.help p{font-size:12.5u;color:#d6dbe2;margin-top:10u}
kbd{display:inline-block;min-width:22u;padding:0 6u;margin-right:4u;text-align:center;font:700 11.5u/19u "Bahnschrift","Segoe UI","Microsoft YaHei",sans-serif;background:rgba(255,255,255,.12);border:1u solid rgba(255,255,255,.28);border-bottom-width:3u;border-radius:4u;color:var(--paper)}
kbd.pad{border-radius:11u}

/* pause */
.pmenu{position:absolute;left:62u;top:120u;width:340u;display:flex;flex-direction:column;gap:6u}
.psum{position:absolute;right:56u;top:120u;width:520u;background:var(--plate);padding:20u 24u}
.psum canvas{display:block;width:472u;height:120u;margin:10u 0}
.psum .t{font-size:42u;font-weight:700;font-style:italic;line-height:1.1}

/* results */
.res{position:absolute;left:48u;top:30u;width:700u}
.res .time{font-size:76u;font-weight:700;font-style:italic;line-height:1.05;text-shadow:0 4u 24u rgba(0,0,0,.5)}
.badge{display:inline-block;background:var(--accent);color:#0a0d12;font-weight:900;font-size:15u;padding:3u 16u;transform:skewX(-12deg);animation:bbrPop .5s cubic-bezier(.2,1.6,.4,1) .35s both}
.badge.plain{background:rgba(255,255,255,.14);color:var(--paper)}
@keyframes bbrPop{from{opacity:0;transform:skewX(-12deg) scale(.4)}to{opacity:1;transform:skewX(-12deg) scale(1)}}
.tbl{width:100%;border-collapse:collapse;background:var(--plate);font-size:13u}
.tbl th{text-align:right;color:var(--mute);font-weight:400;font-size:11.5u;padding:5u 12u;border-bottom:1u solid var(--line)}
.tbl td{text-align:right;padding:3.2u 12u;border-bottom:1u solid var(--line)}
.tbl th:first-child,.tbl td:first-child{text-align:left}
.tbl tr{animation:bbrSlide .4s ease both}
.good{color:#47e08a}.bad{color:#ff5a4d}
.board{position:absolute;right:48u;top:120u;width:380u}
.resfoot{position:absolute;left:48u;bottom:44u;display:flex;gap:14u}

/* teleport */
.places{position:absolute;left:62u;top:100u;width:400u;display:flex;flex-direction:column;gap:4u}
.places .mi{padding:5u 14u;justify-content:space-between}
.places .mi b{font-size:15u}

/* photo */
.photo{position:absolute;right:24u;top:24u;width:336u}
.photo .opt{margin-bottom:3u}
.photo .opt .val{min-width:0}
.photo .opt .val .slider{width:130u}
.photo .opt .val span{min-width:64u}

/* hint bar */
.hints{position:absolute;left:50%;bottom:10u;transform:translateX(-50%);display:flex;gap:18u;white-space:nowrap;font-size:11.5u;color:#c8ced6;background:rgba(9,12,17,.66);padding:4u 16u;transition:opacity .4s}
.hints:empty{display:none}

/* race overlays */
.ov{position:absolute;inset:0}
.count{position:absolute;left:0;right:0;top:28%;text-align:center;font-size:170u;font-weight:700;font-style:italic;line-height:1;text-shadow:0 8u 40u rgba(0,0,0,.6);animation:bbrCount .9s cubic-bezier(.15,.8,.3,1) both}
.count.go{color:var(--accent);font-size:132u;font-weight:900}
@keyframes bbrCount{0%{opacity:0;transform:scale(1.9)}18%{opacity:1;transform:scale(1)}80%{opacity:1}100%{opacity:0;transform:scale(.86)}}
.lights{position:absolute;left:0;right:0;top:calc(28% + 178u);display:flex;justify-content:center;gap:14u}
.lights i{width:30u;height:30u;border-radius:50%;background:rgba(9,12,17,.7);border:2u solid rgba(255,255,255,.35)}
.lights i.on{background:#ff4d3d;box-shadow:0 0 22u #ff4d3d}
.lights.go i{background:#47e08a;box-shadow:0 0 22u #47e08a}
.tip{position:absolute;left:0;right:0;top:calc(28% + 232u);text-align:center;font-size:14u;font-weight:700;text-shadow:0 2u 8u #000}
.tip span{background:rgba(9,12,17,.7);padding:6u 18u;display:inline-block}
.banners{position:absolute;left:0;right:0;top:232u;display:flex;flex-direction:column;align-items:center;gap:8u}
.ban{font-weight:900;font-style:italic;font-size:24u;padding:5u 34u;background:rgba(9,12,17,.86);clip-path:polygon(14u 0,100% 0,calc(100% - 14u) 100%,0 100%);animation:bbrBan .35s cubic-bezier(.2,1.3,.4,1) both;border-bottom:3u solid var(--accent)}
.ban.bad{color:#ff6a5d;border-bottom-color:#ff5a4d}
.ban.good{color:#47e08a;border-bottom-color:#47e08a}
.ban.out{opacity:0;transform:translateY(-10u);transition:opacity .35s,transform .35s}
@keyframes bbrBan{from{opacity:0;transform:translateX(-40u) scale(.92)}to{opacity:1;transform:none}}
.subs{position:absolute;left:0;right:0;bottom:74u;display:flex;justify-content:center;opacity:0;transition:opacity .15s}
.subs.on{opacity:1}
.subs>div{text-align:center;text-shadow:1.5u 0.0u 0 rgba(6,8,12,.92),1.3u 0.7u 0 rgba(6,8,12,.92),0.8u 1.3u 0 rgba(6,8,12,.92),0.0u 1.5u 0 rgba(6,8,12,.92),-0.7u 1.3u 0 rgba(6,8,12,.92),-1.3u 0.7u 0 rgba(6,8,12,.92),-1.5u 0.0u 0 rgba(6,8,12,.92),-1.3u -0.7u 0 rgba(6,8,12,.92),-0.8u -1.3u 0 rgba(6,8,12,.92),-0.0u -1.5u 0 rgba(6,8,12,.92),0.8u -1.3u 0 rgba(6,8,12,.92),1.3u -0.8u 0 rgba(6,8,12,.92),0 2u 7u rgba(0,0,0,.65)}
.subs p{margin:0;line-height:1.28}
.subs .en{font-size:25u;font-weight:800;color:#fff}
.subs .zh{font-size:27u;font-weight:800;letter-spacing:.04em;color:#fff}
#bbr.popui .subs>div{text-shadow:2.4u 0.0u 0 #17093a,2.1u 1.2u 0 #17093a,1.2u 2.1u 0 #17093a,0.0u 2.4u 0 #17093a,-1.2u 2.1u 0 #17093a,-2.1u 1.2u 0 #17093a,-2.4u 0.0u 0 #17093a,-2.1u -1.2u 0 #17093a,-1.2u -2.1u 0 #17093a,-0.0u -2.4u 0 #17093a,1.2u -2.1u 0 #17093a,2.1u -1.2u 0 #17093a,3.5u 4u 0 var(--ph)}
#bbr.popui .subs .zh{font-style:italic;font-weight:900;font-size:29u}
#bbr.popui .subs .en{font-family:Impact,"Arial Black",sans-serif;font-weight:400;font-style:italic;letter-spacing:.02em;font-size:26u}
.warn{position:absolute;left:0;right:0;bottom:150u;text-align:center}
.warn span{display:inline-block;background:rgba(150,24,16,.9);font-weight:900;font-size:21u;padding:8u 32u;border:2u solid #ff8a7d;animation:bbrPulse 1s ease-in-out infinite alternate}
@keyframes bbrPulse{from{transform:scale(1)}to{transform:scale(1.05)}}
.flag{position:absolute;left:0;right:0;top:26%;text-align:center;font-size:96u;font-weight:900;font-style:italic;text-shadow:0 8u 40u rgba(0,0,0,.6);animation:bbrBan .5s ease both}
.flag small{display:block;font-size:44u;color:var(--accent)}
.fade{position:absolute;inset:0;background:#05070a;opacity:0;pointer-events:none;transition:opacity .24s}
.fade.on{opacity:1;pointer-events:auto}
`;

export function injectStyle() {
  const el = document.createElement('style');
  el.textContent = (CSS + RADIO_CSS).replace(/(-?\d*\.?\d+)u\b/g, 'calc($1*var(--u))');
  document.head.appendChild(el);
  return el;
}

# 《牽光》 (Qiān Guāng, "Holding Light") — design contract. Read fully before writing code.
Browser co-op game, 1–4 online players, about 15 min from title to ending. All player-facing text: Traditional Chinese (Taiwan). No known characters, music, art. Static files, no server except PeerJS public signalling.

## Pitch
Lantern-festival night. The moon vanished. Four UNSOLD paper lanterns (a koi afraid of water, a crane afraid of heights, a fox who cannot lie, a dragon everybody takes for an earthworm) fly off to get it back. The culprit is Night itself: a gigantic black cat who is afraid of the dark and took the moon as a night-light. You don't kill the cat, you play with it (light threads = string!) until it's tired, prove the dark can be lit, and at the end the cat buys all four lanterns.

## One core mechanic: 牽光
There are ALWAYS 4 lanterns; bots fill empty seats (solo = 1 human + 3 bots; a leaver becomes a bot; a late joiner takes over a bot). Between every pair of living lanterns closer than their reach, a thread of light exists automatically. Threads burn ink creatures, block ink bullets, light street lamps, pick up moon shards, relight fallen friends. Close = strong thread, far = weak thread. So where you all stand IS the gameplay; everybody acts all the time.
One button: 穿梭 (shuttle dash): dash along a thread to the partner nearest your steering direction and out the other side (~130 past), invulnerable, burst damage along the path. If the partner also dashes to you within 0.5 s: 交梭 (cross) = shockwave, big damage, clears bullets.
Controls: move + 穿梭 only. Desktop: WASD/arrows + Space, or hold/drag mouse to steer, right click/Space to dash. Phone: left-half floating stick, right-half big button.

## Coordinates and frame
Logical play area 1600×900, always wholly visible. ctx handed to draw functions is already scaled so 1 unit = 1 logical px and (0,0) is the play area's top-left. `view={x,y,w,h}` = visible logical rect: y=0,h=900 always; w 1600..2100, x=(1600-w)/2 (≤0). Taller screens are letterboxed by main. World scrolls right→left; everything in sim state is already in screen-space logical units.
Frame order (gfx/frame.js, owner SCENE): scene.back → lamps → shards → enemies/boss → lanterns → bullets → scene.front(foreground+weather) → lightmap (multiply) → additive: threads, glows, particles, telegraphs → vignette/grain. HUD/UI afterwards (owner APP).

## Tech rules (all)
- ES modules, no framework, Canvas 2D ONLY (no WebGL). No runtime `ctx.filter` (Safari); at bake time in Node anything goes. No per-frame allocation storms, no per-frame shadowBlur on many objects: cache glows as sprites.
- Create canvases/images only through `src/platform.js` (`makeCanvas(w,h)`, `loadImg(name)`, `loadBin(name)`), so everything also runs in Node with @napi-rs/canvas (same Skia as Chrome). THERE IS NO BROWSER on this machine and you must not install or launch one; verify visuals by rendering PNGs in Node and looking at them with Read.
- Runtime target: 60 fps on a mid phone at 1280×720 backing store. Heavy painting goes into baked .webp in assets/ made by tools/bake-*.mjs (Node canvas and/or python numpy/scipy/PIL).
- Fonts: 'LXGW WenKai TC' (assets/fonts, Regular+Bold) for all text; 'Noto Serif TC' 900 for the title. Smallest text 30 logical px. Text never shrinks to fit and screens never scroll.
- Seeded randomness only in bake/sim.

## Art bible — layered paper-cut light box (紙雕燈箱)
Reference feeling: a hand-cut paper theatre lit from behind: 5–7 paper layers with visible fibre, slightly uneven knife edges, thin bright cut edge on the side toward the light, soft drop shadow on the layer behind, warm lantern light bleeding through translucent paper, haze between depths. Rich, painterly value structure like a Japanese picture-book night; NOT flat vector clip-art, NOT cute clay, NOT emoji faces, NOT creatures made from identical kit parts. Ink creatures = wet sumi ink: near-black indigo with bleeding edges, rim light, eyes as small paper-white cuts. Lanterns = translucent coloured paper over thin bamboo ribs, glowing from a flame inside, painted brush patterns, elegant animal anatomy, long flowing tails/tassels moving by spine physics.
Palettes: s1 夜市屋簷: deep teal-indigo night, vermilion & amber lamps. s2 雨竹溪: blue-green bamboo, grey rain, jade mist. s3 墨海: violet-black ink sea, silver clouds, constellations gold. boss 月亮的床: midnight blue, huge pale-gold moon behind the cat. ending: warm dawn, peach & gold over the market. Accent colours: koi #ff6a3d, crane #bfe9ff, fox #ffc247, dragon #6fe0a0. UI: ink #141a2e, paper #f4e6c8, vermilion #d8432f, gold #f0b850.

## Cast
Lanterns (body ~120 long incl. tail more; collider r=34): koi 阿鯉, crane 鶴立, fox 胡實, dragon 龍哥. Granny 燈婆婆 (portrait only). Enemies: moth 墨蛾 (r18, swarm, sine-homes, contact), snip 剪刀燕 (r30, telegraphs a line then darts across, CUTS threads it crosses for 2.5 s), cloud 小氣雲 (r60, hovers high, rain column under it hurts; kill with a thread at its height), squid 墨魚 (r40, holds the right side, volleys ink bullets; threads block bullets), stone 硯龜 (r52, armoured, threads ×0.12, dash ×full). Set pieces: mothqueen 飛蛾太太 (s1 end, r110, adores lanterns and wants to hug one), crab 剪刀蟹裁縫 (s2 end, r130, two scissor claws), whale 墨鯨 (s3 end, ~1000 wide, not killed: light the 6 lamps on its back and it becomes a constellation whale). Boss cat 夜.

## Files and owners
SIM src/sim/*  ·  SCENE src/gfx/{scene,fx,frame}.js, tools/bake-scenes.*, assets/scenes  ·  ACTOR src/gfx/{lanterns,enemies,boss,portraits,icons}.js, assets/actors  ·  AUDIO src/audio/audio.js, tools/bake-audio.*, assets/audio  ·  APP src/{main,flow}.js, src/ui/*, src/net/*, index.html, tools/build.mjs, tools/play.mjs  ·  DIRECTOR src/shared/content.js, src/platform.js (read, don't edit).

## Sim API (src/sim/index.js, pure JS, no DOM, runs in Node)
createSim({seed, difficulty:'easy'|'normal'|'hard'}) → sim
sim.setSeat(slot, {char, bot, name})  slots 0..3, may be called any time (join/leave mid-game keeps hp, upgrades, position)
sim.setInput(slot, {mx,my, dash, x,y})  mx,my −1..1. Remote humans own their position: if x,y are given they are the truth (sanity-clamped); dash = edge-triggered request
sim.start(stage, seg)  stage 0..3; begins at that segment with everybody alive and full
sim.step(dt)  called with fixed 1/60
sim.state  (below) · sim.drain() → events since last call
sim.addUpgrade(slot,id) · sim.segCount(stage)
sim.pack() → compact JSON-able snapshot (short arrays, rounded ints, < 1.5 KB typical) · unpack(packed) → state-shaped object for drawing · lerpState(a,b,k) → interpolated by id
stepLocal(player, input, dt, state)  shared movement + dash code used by clients to predict their own lantern
state = { stage, seg, t, scroll, scrollV, dark:0..1, rain:0..1, wind:{x,y}, clearedAt,
 players:[{slot,char,bot,name,x,y,vx,vy,face:±1,hp,maxHp,down,revive:0..1,inv:s,dash:0..1 (1 at start→0, 0=not dashing),cd:0..1 (1=just used),hurt:0..1,ups:[id]}],
 threads:[{a,b,str:0..1,cut:s}],  a,b slots; only existing or cut ones
 enemies:[{id,type,x,y,vx,vy,face,hp01,hit:0..1,st,tt,r,a}],  st string state ('move','tele','dash','stun','shoot','rain','hug','snip','die'…), tt seconds in state, a angle
 bullets:[{id,k:'ink'|'yarn'|'fur',x,y,vx,vy,r}], lamps:[{id,x,y,k:0..3,p:0..1,lit}], shards:[{id,x,y}],
 tele:[{k:'line'|'circle'|'paw'|'gust',x,y,a,w,r,p:0..1}],
 boss:null|{phase:1..3,tired:0..1,st,tt,lookX,lookY,x,y,pawL:{x,y,up},pawR:{x,y,up},lid:0..1,mood:'play'|'angry'|'scared'|'sleepy'|'sleep',hit},
 whale: enemy with lit:0..1 · bank:0..1 (shards toward next heal) · score:{shards,lamps,lampsTotal,downs,cross,time}, stats:[per slot {dmg,lamps,dash,cross,revives,downs}] }
events: {t:'hit'|'kill'|'spark'|'block'|'hurt'|'down'|'relight'|'dash'|'cross'|'lamp'|'shard'|'heal'|'cut'|'tele'|'roar'|'purr'|'paw'|'thunder'|'bossPhase'|'talk'|'segment'|'stageClear'|'teamDown'|'victory', x,y,slot,type,key,n}
Boss geometry: cat's head centre (1190,400), head r≈250, moon centre (1390,560) r≈230 behind/under it, paws come from the right.

## Gfx API
scene.js: `await loadScenes(onProg)`, `scene.set(id)` id 'title'|'s1'|'s2'|'s3'|'boss'|'ending', `scene.back(ctx,view,{scroll,time,dark,rain})`, `scene.front(...)`
fx.js: `fx.event(ev,state)` spawns particles from sim events, `fx.update(dt)`, `fx.draw(ctx,view)`, `drawThread(ctx,p,q,str,cut,time,colA,colB)`, screen shake `fx.shake()`→{x,y}
frame.js: `drawWorld(ctx,view,state,time,dt)` does the whole frame order.
lanterns.js: `createRig(char)` → `rig.update(dt,{x,y,vx,vy,face})`, `rig.draw(ctx,{lit:0..1,hurt,dash,down,time})`; colours `CHAR_COL`
enemies.js: `drawEnemy(ctx,e,time)`, `drawLamp(ctx,l,time)`, `drawShard(ctx,s,time)`, `drawBullet(ctx,b,time)` · boss.js: `drawBoss(ctx,b,time)` · portraits.js: `drawPortrait(ctx,who,x,y,size,mood,time)` (bust; who = koi|crane|fox|dragon|granny|cat|mothqueen|crab|whale) · icons.js: `drawUpgradeIcon(ctx,id,x,y,size)`; all `await loadActors()` from lanterns.js once.
audio.js: `audio.unlock()`, `audio.load(onProg)`, `audio.music(id,{fade})` id 'title'|'s1'|'s2'|'s3'|'boss'|'boss3'|'ending'|null, `audio.sfx(id,{vol,pan,rate})` ids = sim event names + 'ui','ok','back','join','leave','type','count','fail','win','upgrade','rain'(loop via `audio.loop(id,on)`), `audio.setVol({music,sfx})`.

## Flow (APP)
loading → 標題 → [單人出發 | 開房間 | 輸入房號 | 怎麼玩 | 設定] → 房間 (code, 4 seats, character pick, difficulty, ready) → 序章 cutscene → for each stage: stage card → segments (with in-play 'talk' bubbles) → stage clear tally → 剪紙加持 (everyone picks 1 of 3 upgrades at the same time, 25 s) → cutscene → … → boss → ending cutscene → 結算 (awards, 點亮幾盞燈) → 製作名單 → title. Team down → short funny line → retry from the same segment (never from the beginning). Pause/設定 any time (volume ×2, 畫質, 畫面震動, 全螢幕, 離開).

// Builds data/rush.json: 365 original 4x4 boards for Word Rush, from scripts/dict.txt.
// Seeded, so the same dictionary always gives the same file. Run: node scripts/make-rush.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const COUNT = 365, MIN = 70, MAX = 180;

// Slurs and crude words that never count. Stored in rot13 so the list isn't readable at a glance.
const BLOCK = new Set(`nany nanyyl nahf nahfrf nebhfrq nefr nefrq nefrubyr nefrf nff nffrf nffubyr onyyfl onfgneq onfgneqf ovzob ovzobf ovgpu ovgpurq ovgpurf ovgpul obyybpxf obare obaref obbo obborq obbovrf obbof obbol obbtre ohttre ohttrerq ohttref ohyyfuvg ohatubyr ohggbpxf puvax puvaxf pyvg pyvgf pbpx pbpxf pbbyvr pbbyvrf pbba pbbaf penc penccrq penccre penccvre penccl pencf phz phzf phag phagf qntb qntbrf qntbf qnexvr qnexvrf qvpx qvpxrq qvpxurnq qvpxf qvyqb qvyqbf qbhpur qbhpurf qlxr qlxrf rebgvp rebgvpn snrprf snt snttbg snttbgf sntf sneg snegrq snegvat snegf sngfb srpny srprf sryyngvb sybbml sevt sevttvat shpx shpxrq shpxre shpxref shpxvat shpxf tvzc tvzcf tvzcl tbqqnza tbbx tbbxf tevatb tevatbf tlc tlccrq tlcf uneybg ubzb ubzbf ubaxvrf ubaxl ubbxre ubbxref ubeavre ubeavrfg ubeal uhffl vaprfg xvxr xvxrf xenhg xenhgf ynovn yrfob yrfobf zvpx zvpxf zvqtrg zvqtrgf zvys zbeba zbebaf zhynggb zhynggbf arteb artebvq avttn avttneq avttneqf avttnf avttre avttref abapr abaprf abbxvr abbxl alzcub alzcubf bpgbebba betnfz betnfzvp betnfzf betvrf betl cnafl crr crrq crrvat crrf cravyr cravf cravfrf cunyyvp cunyyhf cvzc cvzcrq cvzcf cvff cvffrq cvffre cvffrf cvffvat cbbs cbbsf cbbsgre cbea cbeab cbeabf cevpx cevpxf chorf chovp chffvrf chffl dhrre dhrref encr encrq encre encref encrf encvat encvfg encvfgf erpgny erpghz erpghzf erqarpx erqfxva erqfxvaf ergneq ergneqf fpebghz frzra frk frkrq frkrf frkvat frkcbg frkl funt funttrq funtf fung fuvg fuvgf fuvggrq fuvggvre fuvggl fynt fyntf fyhg fyhgf fyhggl fzrtzn fbqbzvgr fbqbzl fcrez fcrezf fcvp fcvpf fdhnj fdhnjf fgehzcrg grfgrf grfgvf gvg gvgf gvggvrf gvggl genaal gebyybc gheq gheqf gjng gjngf hevangr intvan intvany intvanf ihyin ihyinr jnax jnaxrq jnaxre jnaxref jnaxf jrgonpx juber juberq juberf jubevat jubevfu jbt jbtf jbc jbcf lvq lvqf ovgpuvre ovgpuvyl ovgpuvat snttrq snttvat snttbgrq shpxnoyr shpxurnq shpxvatf shpxjvg avttnm cvffref cvffbve cvffbvef cvffl cbeavsl cbeaf fuvgsnpr fuvgurnq fuvgubyr fuvgyrff fuvgybnq fuvggvat fuvgjbex fyhggvre fyhggvfu jnaxvat jnaxl jubervfu`.split(/\s+/).map(w => w.replace(/[a-z]/g, c => String.fromCharCode((c.charCodeAt(0) - 84) % 26 + 97))));

// Trie of playable words. 'q' is a "Qu" tile, so a q not followed by u can't be spelt.
const trie = {};
for (const w of readFileSync(new URL('dict.txt', import.meta.url), 'utf8').split(/\r?\n/)) {
  if (!/^[a-z]{3,8}$/.test(w) || BLOCK.has(w) || /q(?!u)/.test(w)) continue;
  let n = trie;
  for (const c of w.replace(/qu/g, 'q')) n = n[c] ||= {};
  n.$ = w;
}

const NEAR = Array.from({ length: 16 }, (_, i) => [...Array(16).keys()].filter(j => j !== i && Math.abs(i % 4 - j % 4) < 2 && Math.abs((i >> 2) - (j >> 2)) < 2));
function solve(b) {
  const found = new Set(), used = Array(16).fill(false);
  const walk = (i, node) => {
    const n = node[b[i]];
    if (!n) return;
    if (n.$) found.add(n.$);
    used[i] = true;
    for (const j of NEAR[i]) if (!used[j]) walk(j, n);
    used[i] = false;
  };
  for (let i = 0; i < 16; i++) walk(i, trie);
  return [...found].sort();
}

let seed = +process.env.SEED || 0x5275;
const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 2 ** 32; };

// Roughly English letter frequencies, in tenths.
const FREQ = { e: 115, a: 85, i: 75, o: 72, t: 70, r: 68, n: 66, s: 62, l: 50, d: 40, u: 34, c: 32, m: 28, p: 28, g: 26, h: 26, b: 20, f: 18, y: 18, w: 16, k: 12, v: 12, x: 4, z: 4, j: 4, q: 4 };
const BAG = Object.entries(FREQ).flatMap(([c, n]) => Array(n).fill(c));
function deal() {
  const b = [], have = {};
  while (b.length < 16) {
    const c = BAG[Math.floor(rnd() * BAG.length)];
    const cap = c === 'e' ? 3 : 'aiorstnl'.includes(c) ? 2 : 'jkqvxz'.includes(c) ? 1 : 2;
    if ((have[c] || 0) >= cap) continue;
    have[c] = (have[c] || 0) + 1; b.push(c);
  }
  const vowels = b.filter(c => 'aeiou'.includes(c)).length;
  return vowels >= 4 && vowels <= 7 ? b.join('') : null;
}
// The smallest of the 8 rotations and mirror images, so no board comes back turned round.
const shape = b => [0, 1, 2, 3, 4, 5, 6, 7].map(k => Array.from({ length: 16 }, (_, i) => {
  let r = i >> 2, c = i % 4;
  if (k & 1) c = 3 - c;
  if (k & 2) r = 3 - r;
  if (k & 4) [r, c] = [c, r];
  return b[r * 4 + c];
}).join('')).sort()[0];

const out = [], seen = new Set();
let tries = 0, words = 0;
while (out.length < COUNT) {
  if (++tries > 2e6) throw new Error('Could not find enough boards');
  const b = deal();
  if (!b || seen.has(shape(b))) continue;
  const w = solve(b);
  if (w.length < MIN || w.length > MAX || !w.some(x => x.length >= 7)) continue;
  seen.add(shape(b));
  words += w.length;
  out.push(Buffer.from(JSON.stringify({ b, w })).toString('base64'));
}
const json = JSON.stringify(out);
writeFileSync(process.env.OUT || new URL('../data/rush.json', import.meta.url), json);
console.log(`${out.length} boards from ${tries} deals, ${Math.round(words / COUNT)} words on average, ${(json.length / 1024).toFixed(0)} KB`);

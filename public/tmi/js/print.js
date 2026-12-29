// 哈吉米举在手里的那张照片：她拍完、甩几下、举起来，照片从一片白慢慢显出来。位置和角度照 App 的 deskshow.HOLD。
import { DATA } from "./girl.js?v=fcabea8e00e0";

const HOLD = [241, 153], TURN = 9, V = DATA.v ? `?v=${DATA.v}` : "";      // 原画 300 × 390 上，捏着相纸下沿的地方
const held = new WeakMap();
const away = (g) => { held.get(g)?.remove(); held.delete(g); g.lean = 0; };
function raise(g, shot) {
  const el = document.createElement("span"), im = new Image(), left = g.face < 0; im.src = `/tmi/img/stickers/v2/gemini_${shot}.webp${V}`; im.alt = ""; el.className = "print is-held"; el.append(im);
  el.style.left = `${(left ? 300 - HOLD[0] : HOLD[0]) / 3}%`; el.style.top = `${HOLD[1] / 3.9}%`; el.style.setProperty("--r", `${left ? -TURN : TURN}deg`); g.el.append(el); held.set(g, el); g.lean = left ? 1 : -1; g.fit();
}
/** 这一段里她要举哪张照片。轮到 snap_e 那一帧才举，换了别的帧就收走。不给 shot 就是没有照片。 */
export function print(g, shot) {
  away(g); g.onframe = shot ? (name) => { if (name !== "snap_e") away(g); else if (!held.has(g)) raise(g, shot); } : null;
}

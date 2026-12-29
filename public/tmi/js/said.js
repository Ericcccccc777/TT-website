// 你跟她说过的那一句。只存在这个浏览器里，不出网；下次来她还记得，点「忘掉」就没了。
const KEY = "tmi-said";
export const get = () => { try { const o = JSON.parse(localStorage.getItem(KEY)); return o && typeof o.text === "string" ? { text: o.text.slice(0, 40), at: +o.at || 0 } : null; } catch { return null; } };
export const keep = (text) => { try { localStorage.setItem(KEY, JSON.stringify({ text, at: Date.now() })); } catch { /* 无痕窗口：这一页里还是记得 */ } dispatchEvent(new CustomEvent("said", { detail: text })); };
export const forget = () => { try { localStorage.removeItem(KEY); } catch { /* 同上 */ } dispatchEvent(new CustomEvent("said", { detail: "" })); };

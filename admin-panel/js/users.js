// js/users.js
import { ctx, canView, canEdit, dbUpdate } from "./firebase-init.js";
const KEYS = ["Frist Name","Last Name","Email","PIN","Number","Birth Day","Withraw Balance","Balance","Coins","status"];
export function initUsers() {
  const list = document.getElementById("userListBox");
  const insp = document.getElementById("inspector");
  const sEmail = document.getElementById("searchEmail");
  const sUid = document.getElementById("searchUid");
  const swap = document.getElementById("swapBtn");
  let mode = "email";
  swap.onclick = () => { mode = mode === "email" ? "uid" : "email"; sEmail.classList.toggle("hidden", mode !== "email"); sUid.classList.toggle("hidden", mode !== "uid"); swap.textContent = mode === "email" ? "Email → UID" : "UID → Email"; render(); };
  sEmail.oninput = sUid.oninput = render;
  function render() {
    const q = (mode === "email" ? sEmail.value : sUid.value).trim().toLowerCase();
    const entries = Object.entries(ctx.users).filter(([uid, u]) => !q || String(mode === "email" ? (u?.Email || "") : uid).toLowerCase().includes(q));
    list.innerHTML = entries.map(([uid, u]) => `<div class="subbox" data-uid="${uid}" style="cursor:pointer;"><div><b>${u?.["Frist Name"] || uid}</b><div class="muted">${u?.Email || ""} • ${uid}</div></div><span class="tag">${u?.status || "active"}</span></div>`).join("");
    list.querySelectorAll("[data-uid]").forEach(el => el.onclick = () => openUser(el.dataset.uid));
  }
  function openUser(uid) {
    const u = ctx.users[uid] || {};
    insp.classList.remove("hidden");
    insp.innerHTML = `<div class="card"><h4>${u["Frist Name"] || uid} (${uid})</h4>` + KEYS.filter(canView).map(k => `<div class="subbox"><div><div class="muted">${k}</div><b>${u[k] ?? "-"}</b></div>${canEdit(k) ? `<button class="sm" data-ek="${k}">Edit</button>` : `<span class="tag">Locked</span>`}</div>`).join("") + `</div>`;
    insp.querySelectorAll("[data-ek]").forEach(btn => btn.onclick = async () => {
      const k = btn.dataset.ek; const nv = prompt(`${k}:`, String(u[k] ?? "")); if (nv === null) return;
      await dbUpdate(`ibasu customer app/${uid}`, { [k]: nv.trim() }); u[k] = nv.trim(); openUser(uid);
    });
  }
  render();
}

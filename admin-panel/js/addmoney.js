import { ctx, auth, OWNER_UID, safeGet, dbUpdate, logAdminAction, USER_NODE } from "./firebase-init.js";
import { getDatabase, ref, push, update } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

const ADD_NODE = "user_money_ads";
const HISTORY_NODE = "user_history";
const AM_HISTORY_NODE = "addmoney_history";

const STATUS_FILTERS = ["All", "Pending...", "Processing...", "Complete", "Cancel"];

function esc(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatNowDate() {
  const now = new Date();
  const day = String(now.getDate()).padStart(2, "0");
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const mon = months[now.getMonth()];
  const year = now.getFullYear();
  let hours = now.getHours();
  const mins = String(now.getMinutes()).padStart(2, "0");
  const ampm = hours >= 12 ? "pm" : "am";
  hours = hours % 12 || 12;
  return `${day}-${mon}-${year}  ${String(hours).padStart(2, "0")}:${mins} ${ampm}`;
}

function formatHistoryDate(isoOrNum) {
  if (!isoOrNum) return "";
  const d = new Date(isoOrNum);
  if (Number.isNaN(d.getTime())) return String(isoOrNum);
  try {
    return d.toLocaleString("bn-BD", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  } catch (_) {
    return d.toLocaleString();
  }
}

function parseNum(val) {
  const n = Number(String(val ?? "0").replace(/[^0-9.-]/g, "").trim());
  return Number.isFinite(n) ? n : 0;
}

async function resolveActorInfo() {
  const u = auth?.currentUser;
  const uid = u?.uid || "";
  const email = (u?.email || "").trim();
  let profileName = "";

  if (uid) {
    try {
      const prof = await safeGet(`admin_profiles/${uid}`);
      profileName = String(prof?.name || "").trim();
    } catch (_) {}
  }

  const fallbackFromEmail = email ? email.split("@")[0] : "";
  const name =
    profileName ||
    String(u?.displayName || "").trim() ||
    (uid === OWNER_UID || ctx.role === "owner" ? "Owner VIP" : fallbackFromEmail || "Admin");
  const roleLabel = uid === OWNER_UID || ctx.role === "owner" ? "Owner" : "Staff";

  return { uid, name, email: email || "ইমেইল নেই", roleLabel };
}

function statusStyle(status) {
  const s = String(status || "");
  if (s === "Complete") return { bg: "#ecfdf5", border: "#a7f3d0", text: "#059669", label: "Completed" };
  if (s === "Cancel") return { bg: "#fef2f2", border: "#fecaca", text: "#dc2626", label: "Cancelled" };
  if (s === "Processing...") return { bg: "#fffbeb", border: "#fde68a", text: "#d97706", label: "Processing..." };
  if (s === "Pending...") return { bg: "#fef2f2", border: "#fca5a5", text: "#e11d48", label: "Pending..." };
  return { bg: "#f1f5f9", border: "#cbd5e1", text: "#475569", label: s || "Unknown" };
}

function holdMeta(holdVal) {
  const h = String(holdVal || "");
  if (h === "Instant") return { label: "bKash Instant", color: "#db2777", hideNum: true };
  if (h === "bKash") return { label: "bKash", color: "#db2777", hideNum: false };
  if (h === "Nagad") return { label: "Nagad", color: "#ea580c", hideNum: false };
  if (h === "Rocket") return { label: "Rocket", color: "#7c3aed", hideNum: false };
  if (h === "Upay") return { label: "Upay", color: "#d97706", hideNum: false };
  return { label: h || "Deposit", color: "#0284c7", hideNum: false };
}

function getAddMoneyPerm(key) {
  if (ctx.role === "owner") return { view: true, edit: true };
  const p = ctx.planPerms?.[key] || ctx.addMoneyPerms?.[key];
  if (p && typeof p === "object") {
    return { view: !!p.view, edit: !!p.view && !!p.edit };
  }
  return { view: false, edit: false };
}

function canViewAll() {
  return ctx.role === "owner" || getAddMoneyPerm("addmoney_all").view;
}

function canViewStatus(status) {
  if (ctx.role === "owner" || canViewAll()) return true;
  const s = String(status || "Pending...");
  if (s === "Pending...") return getAddMoneyPerm("addmoney_pending").view;
  if (s === "Processing...") return getAddMoneyPerm("addmoney_processing").view;
  if (s === "Complete") return getAddMoneyPerm("addmoney_complete").view;
  if (s === "Cancel") return getAddMoneyPerm("addmoney_cancel").view;
  return false;
}

function canEditPending() {
  return ctx.role === "owner" || getAddMoneyPerm("addmoney_pending").edit;
}

function canEditProcessing() {
  return ctx.role === "owner" || getAddMoneyPerm("addmoney_processing").edit;
}

function ensureAddMoneyStyles() {
  if (document.getElementById("addMoneyPremiumStyles")) return;
  const style = document.createElement("style");
  style.id = "addMoneyPremiumStyles";
  style.textContent = `
    .wd-shell { display: flex; flex-direction: column; gap: 14px; }
    .wd-hero {
      display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
      background: linear-gradient(135deg, #ffffff 0%, #f8fafc 100%);
      border: 1px solid var(--line); border-left: 4px solid #f59e0b;
      border-radius: 16px; padding: 14px 16px; box-shadow: var(--shadow);
    }
    .wd-title { margin: 0; font-size: 17px; font-weight: 800; color: var(--text); }
    .wd-sub { font-size: 12px; color: var(--muted); margin-top: 2px; }
    .wd-pill {
      background: #f0f9ff; color: #0284c7; border: 1px solid #bae6fd;
      padding: 5px 11px; border-radius: 999px; font-size: 11px; font-weight: 800; letter-spacing: .06em;
    }
    .wd-toolbar {
      display: flex; flex-direction: column; gap: 10px;
      background: var(--card); border: 1px solid var(--line); border-radius: 16px; padding: 12px 14px;
    }
    .wd-filters { display: flex; gap: 8px; flex-wrap: wrap; }
    .wd-filter-btn {
      width: auto; padding: 7px 13px; border-radius: 999px; font-size: 12px; font-weight: 700;
      background: var(--box); color: var(--muted); border: 1px solid var(--line);
    }
    .wd-filter-btn.active {
      background: var(--accent); color: #ffffff; border-color: var(--accent);
    }
    .wd-queue-head {
      display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
      background: var(--card); border: 1px solid var(--line); border-left: 4px solid #0284c7;
      border-radius: 14px; padding: 10px 14px;
    }
    .wd-list { display: flex; flex-direction: column; gap: 12px; }
    .wd-card {
      width: 100%;
      background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 14px;
      box-shadow: 0 6px 18px rgba(15, 23, 42, 0.05); transition: .18s ease;
      display: flex; flex-direction: column;
    }
    .wd-card:hover { border-color: #cbd5e1; box-shadow: 0 10px 24px rgba(15, 23, 42, 0.08); }
    .wd-card-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .wd-bar { width: 4px; height: 18px; border-radius: 999px; background: #f59e0b; flex-shrink: 0; }
    .wd-hold { font-size: 14px; font-weight: 800; color: #0f172a; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .wd-tag { background: #f0f9ff; color: #0284c7; border: 1px solid #bae6fd; padding: 3px 9px; border-radius: 999px; font-size: 10px; font-weight: 800; letter-spacing: .06em; }
    .wd-divider { height: 1px; background: #e2e8f0; margin: 10px 0; }
    .wd-meta { display: flex; flex-direction: column; gap: 6px; font-size: 12.5px; }
    .wd-meta-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .wd-num-wrap { display: flex; align-items: center; gap: 6px; min-width: 0; flex: 1; flex-wrap: wrap; }
    .wd-num { font-weight: 700; color: #1e293b; word-break: break-all; }
    .wd-copy-btn {
      width: auto; padding: 3px 8px; font-size: 11px; font-weight: 700;
      border-radius: 8px; background: #f0f9ff; color: #0284c7; border: 1px solid #bae6fd;
      display: inline-flex; align-items: center; gap: 4px; cursor: pointer;
    }
    .wd-copy-btn:hover { background: #e0f2fe; }
    .wd-trx { color: #475569; word-break: break-all; }
    .wd-amt { font-weight: 800; color: #b45309; }
    .wd-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 12px; flex-wrap: wrap; }
    .wd-status-pill { display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 800; border: 1px solid transparent; }
    .wd-date { font-size: 11px; color: #64748b; font-weight: 600; }
    .wd-inline-actions {
      display: flex; gap: 8px; margin-top: 12px; padding-top: 10px;
      border-top: 1px dashed #e2e8f0; flex-wrap: wrap;
    }
    .wd-act-btn {
      flex: 1; min-width: 110px; padding: 9px 12px; border-radius: 10px;
      font-size: 12.5px; font-weight: 800; border: none; cursor: pointer;
    }
    .wd-btn-proc { background: #f59e0b; color: #0f172a; }
    .wd-btn-done { background: #059669; color: #ffffff; }
    .wd-btn-cancel { background: #dc2626; color: #ffffff; }

    .wd-hist-box {
      margin-top: 12px; padding-top: 10px; border-top: 1px solid #f1f5f9;
      display: flex; flex-direction: column; gap: 6px;
    }
    .wd-hist-title { font-size: 11px; font-weight: 800; color: #64748b; text-transform: uppercase; letter-spacing: .04em; }
    .wd-hist-item {
      background: #f8fafc; border: 1px solid #e2e8f0; border-left: 3px solid #0284c7;
      border-radius: 10px; padding: 8px 10px;
    }
    .wd-hist-item.approve { border-left-color: #059669; }
    .wd-hist-item.pending { border-left-color: #d97706; }
    .wd-hist-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap; }
    .wd-hist-actor { font-size: 12px; font-weight: 800; color: #0f172a; }
    .wd-hist-email { font-size: 10.5px; color: #64748b; font-weight: 600; }
    .wd-hist-badge {
      font-size: 10px; font-weight: 800; padding: 2px 7px; border-radius: 999px;
      background: #e0f2fe; color: #0369a1;
    }
    .wd-hist-badge.approve { background: #dcfce7; color: #15803d; }
    .wd-hist-badge.pending { background: #fef3c7; color: #b45309; }
    .wd-hist-note { font-size: 12px; font-weight: 700; color: #1e293b; margin-top: 3px; }
    .wd-hist-diff { font-size: 11px; color: #334155; margin-top: 3px; }
    .wd-hist-time { font-size: 10px; color: #64748b; margin-top: 3px; }

    .wd-modal-backdrop {
      position: fixed; inset: 0; z-index: 10050;
      background: rgba(15, 23, 42, 0.55); backdrop-filter: blur(4px);
      display: flex; align-items: center; justify-content: center; padding: 16px;
      animation: wdFadeIn .16s ease;
    }
    @keyframes wdFadeIn { from { opacity: 0; } to { opacity: 1; } }
    .wd-modal {
      width: 100%; max-width: 390px;
      background: #ffffff; border: 1px solid #e2e8f0; border-radius: 22px;
      padding: 20px; box-shadow: 0 24px 60px rgba(15, 23, 42, 0.25);
      animation: wdPopIn .18s ease;
    }
    @keyframes wdPopIn { from { transform: scale(.95); opacity: 0; } to { transform: scale(1); opacity: 1; } }
    .wd-modal-badge {
      width: 48px; height: 48px; border-radius: 16px;
      display: flex; align-items: center; justify-content: center;
      font-size: 22px; font-weight: 900; margin-bottom: 12px;
    }
    .wd-modal-badge.done { background: #ecfdf5; color: #059669; border: 1px solid #a7f3d0; }
    .wd-modal-badge.cancel { background: #fef2f2; color: #dc2626; border: 1px solid #fecaca; }
    .wd-modal-title { margin: 0; font-size: 17px; font-weight: 800; color: #0f172a; }
    .wd-modal-desc { margin: 6px 0 14px; font-size: 13px; color: #475569; line-height: 1.5; }
    .wd-modal-info {
      background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 14px;
      padding: 10px 12px; font-size: 12.5px; color: #1e293b;
      display: flex; flex-direction: column; gap: 4px; margin-bottom: 16px;
    }
    .wd-modal-actions { display: flex; gap: 10px; }
    .wd-modal-btn {
      flex: 1; padding: 11px 14px; border-radius: 12px;
      font-size: 13.5px; font-weight: 800; border: none; cursor: pointer;
    }
    .wd-modal-cancel { background: #f1f5f9; color: #334155; border: 1px solid #cbd5e1; }
    .wd-modal-ok-done { background: #059669; color: #ffffff; }
    .wd-modal-ok-cancel { background: #dc2626; color: #ffffff; }
  `;
  document.head.appendChild(style);
}

function showToast(msg, type = "success") {
  let host = document.getElementById("toastHost");
  if (!host) {
    host = document.createElement("div");
    host.id = "toastHost";
    host.className = "u-toast-host";
    document.body.appendChild(host);
  }
  const el = document.createElement("div");
  el.className = `u-toast u-toast-${type} show`;
  el.textContent = msg;
  host.appendChild(el);
  setTimeout(() => {
    el.classList.remove("show");
    setTimeout(() => el.remove(), 220);
  }, 1800);
}

function copyText(text, toastMsg = "কপি হয়েছে") {
  if (!text) return showToast("কপি করার কিছু নেই", "warn");
  navigator.clipboard?.writeText(String(text)).then(
    () => showToast(toastMsg, "success"),
    () => showToast("কপি হয়নি", "error")
  );
}

function openConfirmDialog({ type, item, trxText }) {
  return new Promise((resolve) => {
    const isDone = type === "done";
    const backdrop = document.createElement("div");
    backdrop.className = "wd-modal-backdrop";
    backdrop.innerHTML = `
      <div class="wd-modal" role="dialog" aria-modal="true">
        <div class="wd-modal-badge ${isDone ? "done" : "cancel"}">${isDone ? "✓" : "✕"}</div>
        <h4 class="wd-modal-title">${isDone ? "ডিপোজিট সম্পন্ন করবেন?" : "ডিপোজিট বাতিল করবেন?"}</h4>
        <p class="wd-modal-desc">
          ${isDone
            ? "কনফার্ম করলে ইউজারের Withraw Balance, Add Money Tk ও Total Add Money আপডেট হবে।"
            : "আপনি কি নিশ্চিত যে এই ডিপোজিটটি বাতিল করতে চান?"}
        </p>
        <div class="wd-modal-info">
          <div><b>মাধ্যম:</b> ${esc(item.Hold || "-")}</div>
          <div><b>TrxId:</b> ${esc(trxText || "-")}</div>
          <div><b>পরিমাণ:</b> ${esc(item.Amount ?? 0)} TK</div>
        </div>
        <div class="wd-modal-actions">
          <button type="button" class="wd-modal-btn wd-modal-cancel" id="amDlgNo">না</button>
          <button type="button" class="wd-modal-btn ${isDone ? "wd-modal-ok-done" : "wd-modal-ok-cancel"}" id="amDlgYes">
            ${isDone ? "হ্যাঁ, সম্পন্ন" : "হ্যাঁ, বাতিল"}
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(backdrop);
    const cleanup = (val) => {
      backdrop.remove();
      resolve(val);
    };

    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) cleanup(false);
    });
    backdrop.querySelector("#amDlgNo").onclick = () => cleanup(false);
    backdrop.querySelector("#amDlgYes").onclick = () => cleanup(true);
  });
}

async function appendAddMoneyHistory(key, item, actionType, fromStatus, toStatus, extraNote = "") {
  const actor = await resolveActorInfo();
  const db = getDatabase();
  const hKey = push(ref(db, `${AM_HISTORY_NODE}/${key}`)).key;
  const entry = {
    key: hKey,
    at: new Date().toISOString(),
    timestamp: Date.now(),
    actionType,
    fromStatus,
    toStatus,
    note: extraNote || `${actor.name} (${actor.email}) ডিপোজিট ${toStatus} করেছেন`,
    changes: [{ label: "Status", from: fromStatus || "-", to: toStatus || "-" }],
    byUid: actor.uid,
    byName: actor.name,
    byEmail: actor.email,
    byRole: actor.roleLabel
  };

  const prevHist = Array.isArray(item.history) ? item.history : [];
  const nextHist = [...prevHist, entry];

  await Promise.all([
    update(ref(db, `${AM_HISTORY_NODE}/${key}/${hKey}`), entry),
    dbUpdate(`${ADD_NODE}/${key}`, { history: nextHist, lastUpdatedBy: actor.name }),
    dbUpdate(`${HISTORY_NODE}/${key}`, { history: nextHist, lastUpdatedBy: actor.name })
  ]);

  item.history = nextHist;
  return actor;
}

function renderCardHistory(item, historyMap) {
  const mapEntries = historyMap && typeof historyMap === "object" ? Object.values(historyMap) : [];
  const arrEntries = Array.isArray(item.history) ? item.history : [];
  const merged = [...arrEntries, ...mapEntries]
    .filter((x) => x && typeof x === "object")
    .sort((a, b) => Number(b?.timestamp || 0) - Number(a?.timestamp || 0))
    .slice(0, 4);

  if (!merged.length) {
    return `<div class="wd-hist-box"><div class="wd-hist-title">Action History</div><div class="wd-hist-item"><div class="wd-hist-time">এখনো কোনো অ্যাডমিন অ্যাকশন হয়নি</div></div></div>`;
  }

  return `
    <div class="wd-hist-box">
      <div class="wd-hist-title">Action History (${merged.length})</div>
      ${merged.map((h) => {
        const tone = h.actionType === "complete" ? "approve" : (h.actionType === "cancel" || h.actionType === "pending") ? "pending" : "";
        const badge = h.actionType === "complete" ? "Completed" : h.actionType === "cancel" ? "Cancelled" : h.actionType === "processing" ? "Processing" : "Updated";
        return `
          <div class="wd-hist-item ${tone}">
            <div class="wd-hist-top">
              <div>
                <span class="wd-hist-actor">${esc(h.byName || "Admin")}</span>
                ${h.byEmail ? `<span class="wd-hist-email"> • ${esc(h.byEmail)}</span>` : ""}
              </div>
              <span class="wd-hist-badge ${tone}">${esc(badge)}</span>
            </div>
            <div class="wd-hist-note">${esc(h.note || "")}</div>
            ${(h.fromStatus || h.toStatus) ? `<div class="wd-hist-diff">Status: ${esc(h.fromStatus || "-")} → <b>${esc(h.toStatus || "-")}</b></div>` : ""}
            <div class="wd-hist-time">🕒 ${esc(formatHistoryDate(h.at || h.timestamp))}</div>
          </div>
        `;
      }).join("")}
    </div>
  `;
}

export async function initAddMoney() {
  ensureAddMoneyStyles();
  const box = document.getElementById("addmoneyBox");
  if (!box) return;

  const allowedFilters = STATUS_FILTERS.filter((f) => {
    if (f === "All") return canViewAll();
    return canViewStatus(f);
  });

  if (!allowedFilters.length) {
    box.innerHTML = `<div class="msg">আপনার এই সেকশন দেখার অনুমতি নেই।</div>`;
    return;
  }

  let activeFilter = allowedFilters[0];
  let queryText = "";
  let allRows = [];
  let allHistMap = {};

  function renderListOnly() {
    const listEl = box.querySelector("#amListContainer");
    if (!listEl) return;

    const filtered = allRows.filter((item) => {
      const st = String(item.Status || "Pending...");
      if (activeFilter !== "All" && st !== activeFilter) return false;
      if (!queryText) return true;
      const trx = item.TrxId || item.TRXID || "";
      const hay = `${item.Key || item.key} ${item.Uid || ""} ${item.Number || ""} ${trx} ${item.Hold || ""} ${st}`.toLowerCase();
      return hay.includes(queryText);
    });

    listEl.innerHTML = filtered.length ? filtered.map((item) => {
      const st = String(item.Status || "Pending...");
      const meta = holdMeta(item.Hold);
      const pill = statusStyle(st);
      const itemKey = String(item.Key || item.key);
      const uid = String(item.Uid || "");
      const payNum = String(item.Number || "");
      const trxInstant = String(item.TRXID || "");
      const trxNormal = String(item.TrxId || trxInstant);
      const showTrx = meta.hideNum ? trxInstant : trxNormal;

      let actionHtml = "";
      if (st === "Pending..." && canEditPending()) {
        actionHtml = `
          <div class="wd-inline-actions">
            <button type="button" class="wd-act-btn wd-btn-proc" data-am-proc="${esc(itemKey)}">Processing</button>
          </div>
        `;
      } else if (st === "Processing..." && canEditProcessing()) {
        actionHtml = `
          <div class="wd-inline-actions">
            <button type="button" class="wd-act-btn wd-btn-done" data-am-done="${esc(itemKey)}">Complete</button>
            <button type="button" class="wd-act-btn wd-btn-cancel" data-am-cancel="${esc(itemKey)}">Cancel</button>
          </div>
        `;
      }

      return `
        <div class="wd-card" data-am-key="${esc(itemKey)}">
          <div class="wd-card-top">
            <div class="row" style="gap:8px;min-width:0;flex:1;">
              <div class="wd-bar"></div>
              <div class="wd-hold" style="color:${meta.color};">${esc(meta.label)}</div>
            </div>
            <span class="wd-tag">DEPOSIT</span>
          </div>
          <div class="wd-divider"></div>
          <div class="wd-meta">
            ${!meta.hideNum ? `
              <div class="wd-meta-row">
                <div class="wd-num-wrap">
                  <span class="wd-num">Payment : ${esc(payNum || "-")}</span>
                  ${payNum ? `<button type="button" class="wd-copy-btn" data-copy-val="${esc(payNum)}" data-copy-msg="নম্বর কপি হয়েছে">📋 Copy</button>` : ""}
                </div>
                <button type="button" class="sec sm" data-copy-uid="${esc(uid)}" style="padding:3px 8px;font-size:11px;">UID</button>
              </div>
            ` : `
              <div class="wd-meta-row">
                <span class="wd-num">Instant Payment</span>
                <button type="button" class="sec sm" data-copy-uid="${esc(uid)}" style="padding:3px 8px;font-size:11px;">UID</button>
              </div>
            `}
            <div class="wd-meta-row">
              <div class="wd-num-wrap">
                <span class="wd-trx">Trx Id : ${esc(showTrx || "-")}</span>
                ${showTrx ? `<button type="button" class="wd-copy-btn" data-copy-val="${esc(showTrx)}" data-copy-msg="TrxId কপি হয়েছে">📋 Copy</button>` : ""}
              </div>
            </div>
            <div class="wd-amt">Balance : ${esc(item.Amount ?? 0)}.TK</div>
          </div>
          <div class="wd-foot">
            <span class="wd-status-pill" style="background:${pill.bg};border-color:${pill.border};color:${pill.text};">
              Status : ${esc(pill.label)}
            </span>
            <span class="wd-date">${esc(item.date || "-")}</span>
          </div>
          ${actionHtml}
          ${renderCardHistory(item, allHistMap[itemKey])}
        </div>
      `;
    }).join("") : `<div class="msg">কোনো রিকোয়েস্ট নেই।</div>`;

    listEl.querySelectorAll("[data-copy-val]").forEach((btn) => {
      btn.onclick = () => copyText(btn.dataset.copyVal, btn.dataset.copyMsg || "কপি হয়েছে");
    });

    listEl.querySelectorAll("[data-copy-uid]").forEach((btn) => {
      btn.onclick = () => copyText(btn.dataset.copyUid, "UID কপি হয়েছে");
    });

    listEl.querySelectorAll("[data-am-proc]").forEach((btn) => {
      btn.onclick = async () => {
        const key = btn.dataset.amProc;
        const item = allRows.find((r) => String(r.Key || r.key) === key);
        if (!item) return;
        btn.disabled = true;
        const prevStatus = String(item.Status || "Pending...");
        const nowDate = formatNowDate();
        const patch = { Status: "Processing...", date: nowDate };
        await Promise.all([
          dbUpdate(`${ADD_NODE}/${key}`, patch),
          dbUpdate(`${HISTORY_NODE}/${key}`, patch)
        ]);
        const actor = await appendAddMoneyHistory(key, item, "processing", prevStatus, "Processing...");
        await logAdminAction("addmoney_processing", key, {
          uid: item.Uid || "",
          amount: item.Amount || 0,
          byName: actor.name,
          byEmail: actor.email
        });
        showToast("প্রসেসিং শুরু হয়েছে", "success");
        await render();
      };
    });

    listEl.querySelectorAll("[data-am-done]").forEach((btn) => {
      btn.onclick = async () => {
        const key = btn.dataset.amDone;
        const item = allRows.find((r) => String(r.Key || r.key) === key);
        if (!item) return;

        if (String(item.Status || "") === "Complete") {
          showToast("Already this order Complete.", "warn");
          return;
        }

        const trxText = String(item.TrxId || item.TRXID || "");
        const ok = await openConfirmDialog({ type: "done", item, trxText });
        if (!ok) return;

        btn.disabled = true;
        const prevStatus = String(item.Status || "Processing...");
        const uid = String(item.Uid || "");
        const amount = String(item.Amount ?? "0");
        const addAmt = parseNum(amount);
        const nowDate = formatNowDate();
        const patch = { Status: "Complete", date: nowDate };

        const updates = [
          dbUpdate(`${ADD_NODE}/${key}`, patch),
          dbUpdate(`${HISTORY_NODE}/${key}`, patch)
        ];

        if (uid) {
          const userSnap = (await safeGet(`${USER_NODE}/${uid}`)) || {};
          const prevWithdrawBal = parseNum(userSnap["Withraw Balance"]);
          const prevAddTk = parseNum(userSnap["Add Money Tk"]);
          const prevTotalAdd = parseNum(userSnap["Total Add Money"]);

          updates.push(dbUpdate(`${USER_NODE}/${uid}`, {
            "Withraw Balance": String(Math.round(prevWithdrawBal + addAmt)),
            "Add Money Tk": String(Math.round(prevAddTk + addAmt)),
            "Total Add Money": String(Math.round(prevTotalAdd + 1))
          }));
        }

        await Promise.all(updates);
        const actor = await appendAddMoneyHistory(key, item, "complete", prevStatus, "Complete");
        await logAdminAction("addmoney_complete", key, {
          uid,
          amount,
          byName: actor.name,
          byEmail: actor.email
        });
        showToast("ডিপোজিট সম্পন্ন ও Withraw Balance যোগ হয়েছে", "success");
        await render();
      };
    });

    listEl.querySelectorAll("[data-am-cancel]").forEach((btn) => {
      btn.onclick = async () => {
        const key = btn.dataset.amCancel;
        const item = allRows.find((r) => String(r.Key || r.key) === key);
        if (!item) return;
        const trxText = String(item.TrxId || item.TRXID || "");
        const ok = await openConfirmDialog({ type: "cancel", item, trxText });
        if (!ok) return;

        btn.disabled = true;
        const prevStatus = String(item.Status || "Processing...");
        const nowDate = formatNowDate();
        const patch = { Status: "Cancel", date: nowDate };
        await Promise.all([
          dbUpdate(`${ADD_NODE}/${key}`, patch),
          dbUpdate(`${HISTORY_NODE}/${key}`, patch)
        ]);
        const actor = await appendAddMoneyHistory(key, item, "cancel", prevStatus, "Cancel");
        await logAdminAction("addmoney_cancel", key, {
          uid: item.Uid || "",
          amount: item.Amount || 0,
          byName: actor.name,
          byEmail: actor.email
        });
        showToast("ডিপোজিট বাতিল হয়েছে", "warn");
        await render();
      };
    });
  }

  async function render() {
    const [raw, histRaw] = await Promise.all([
      safeGet(ADD_NODE),
      safeGet(AM_HISTORY_NODE)
    ]);
    allHistMap = histRaw || {};
    allRows = Object.entries(raw || {})
      .map(([k, v]) => ({ key: k, ...(v && typeof v === "object" ? v : {}) }))
      .filter((item) => canViewStatus(item.Status || "Pending..."));

    const currentVal = box.querySelector("#amSearchInput")?.value ?? queryText;

    box.innerHTML = `
      <div class="wd-shell">
        <div class="wd-hero">
          <div class="row" style="gap:10px;">
            <div class="wd-bar" style="height:26px;"></div>
            <div>
              <h4 class="wd-title">Add Money</h4>
              <div class="wd-sub">Review &amp; approve manual deposit requests</div>
            </div>
          </div>
          <span class="wd-pill">DEPOSITS • ${allRows.length}</span>
        </div>

        <div class="wd-toolbar">
          <div class="wd-filters">
            ${allowedFilters.map((f) => {
              const count = f === "All" ? allRows.length : allRows.filter((r) => String(r.Status || "Pending...") === f).length;
              return `<button type="button" class="wd-filter-btn ${activeFilter === f ? "active" : ""}" data-am-filter="${esc(f)}">${esc(f)} (${count})</button>`;
            }).join("")}
          </div>
          <input id="amSearchInput" type="search" enterkeyhint="search" placeholder="Search by UID, Number, TrxId, Hold..." value="${esc(currentVal)}" />
        </div>

        <div class="wd-queue-head">
          <div class="row" style="gap:8px;">
            <div class="wd-bar" style="height:16px;background:#0284c7;"></div>
            <b style="font-size:13px;">Deposit Statement &amp; Requests</b>
          </div>
          <span class="tag" style="color:#059669;border-color:#a7f3d0;background:#ecfdf5;">OLDEST → NEWEST</span>
        </div>

        <div id="amListContainer" class="wd-list"></div>
      </div>
    `;

    box.querySelectorAll("[data-am-filter]").forEach((btn) => {
      btn.onclick = () => {
        activeFilter = btn.dataset.amFilter;
        box.querySelectorAll("[data-am-filter]").forEach((b) => b.classList.toggle("active", b === btn));
        renderListOnly();
      };
    });

    const searchEl = box.querySelector("#amSearchInput");
    if (searchEl) {
      searchEl.addEventListener("input", () => {
        queryText = searchEl.value.trim().toLowerCase();
        renderListOnly();
      });
      searchEl.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          queryText = searchEl.value.trim().toLowerCase();
          renderListOnly();
          searchEl.blur();
        }
      });
    }

    renderListOnly();
  }

  await render();
}

import { ctx, canView, canEdit, safeGet, dbUpdate, USER_NODE, auth, OWNER_UID, logAdminAction } from "./firebase-init.js";
import { getDatabase, ref, push, update } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

const HISTORY_NODE = "user_history";
const ADMIN_HISTORY_NODE = "user_admin_history";
const PLAN_NODE = "user_plan";
const WITHDRAW_NODE = "user_money_out";

const FIELD_KEYS = [
  ["Frist Name","First Name","text"],["Last Name","Last Name","text"],["Email","Email","text"],["PIN","PIN","text"],
  ["Number","Phone","text"],["Birth Day","Birth Day","date"],["Din","Religion","text"],["Gender","Gender","text"],
  ["Withraw Balance","Main Balance","number"],["Balance","Pending Balance","number"],["Coins","Coins","number"],
  ["Add Money Tk","Add Money Tk","number"],["Withdraw Tk","Withdraw Tk","number"],
  ["Total Complaint","Total Complaint","number"],["Total Add Money","Total Add Money","number"],["Total Withraw","Total Withraw","number"],
  ["Total ID Buy","Total ID Buy","number"],["ID Post","ID Post","number"],["post limit","Post Limit","text"],
  ["Followers","Followers","number"],["Following","Following","number"],["Liked","Liked","number"],["Like","Like","number"],["Review","Review","number"],
  ["Profile","Profile URL","text"],["status","Status","text"]
];

// [dbKey, labelWhenOn, labelWhenOff, onValue, offValue]
const SWITCHES = [
  ["Account Active", "Account Active", "Account Deactive", "true", "false"],
  ["Suspension", "Account Suspended", "Account Unsuspended", "true", "false"],
  ["Device ID", "Device Bound", "Device Bind", "bound", ""],
  ["Account Type", "Account Type: user", "Account Type: admin", "user", "admin"],
  ["Creator", "Creator Account Active", "Creator Account Deactive", "true", "false"],
  ["Number Verified", "Number Locked", "Number Unlocked", "true", "false"],
  ["Email Verified", "Date of Birth Locked", "Date of Birth Unlocked", "true", "false"],
  ["AddMoney Lock", "AddMoney Unlocked", "AddMoney Locked", "true", "false"],
  ["Withdraw Lock", "Withdraw Unlocked", "Withdraw Locked", "true", "false"],
  ["Buyer Lock", "Buyer Lock Unlocked", "Buyer Lock Locked", "true", "false"],
  ["Chat Lock", "Chat Lock Unlocked", "Chat Lock Locked", "true", "false"],
  ["Premium", "Premium Active", "Premium Deactive", "true", "false"],
  ["fingerprint", "Fingerprint ON", "Fingerprint OFF", "true", "false"]
];

const PLAN_LABELS = {
  weekly: "7 Days Plan",
  monthly: "1 Month Plan",
  yearly: "1 Years Plan",
  permanent: "Permanent"
};

const BADGE_LABELS = {
  red: "Red Badge",
  blue: "Blue Badge",
  green: "Green Badge"
};

const BADGE_PRICE_KEYS = {
  red: { weekly: "Rd Weekly Price", monthly: "Rd Monthly Price", yearly: "Rd Yearly Price" },
  blue: { weekly: "Bl Weekly Price", monthly: "Bl Monthly Price", yearly: "Bl Yearly Price" },
  green: { weekly: "Gr Weekly Price", monthly: "Gr Monthly Price", yearly: "Gr Yearly Price" }
};

const CREATOR_PRICE_KEYS = {
  weekly: "Cr Weekly Price",
  monthly: "Cr Monthly Price",
  yearly: "Cr Yearly Price"
};

const POST_LIMIT_KEYS = {
  weekly: "Weekly Post Limit",
  monthly: "Monthly Post Limit",
  yearly: "Yearly Post Limit"
};

let activeUid = null;
let planBuy = {};
let searchMode = "email";
let countdownTimer = null;
const adminHistCache = {};

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatCompact(num) {
  const n = Math.max(0, Number(num) || 0);
  if (n >= 1e9) return (n / 1e9).toFixed(1).replace(/\.0$/, "") + "B";
  if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, "") + "M";
  if (n >= 1e3) return (n / 1e3).toFixed(1).replace(/\.0$/, "") + "K";
  return String(Math.floor(n));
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

function countMapOrNum(val) {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (typeof val === "string") {
    const n = Number(val.replace(/[^0-9.-]/g, ""));
    return Number.isFinite(n) ? n : 0;
  }
  if (val && typeof val === "object") return Object.keys(val).length;
  return 0;
}

async function resolveActorInfo() {
  const u = auth?.currentUser;
  const uid = u?.uid || ctx?.uid || "";
  const email = (u?.email || ctx?.email || "").trim();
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

function injectUserPremiumStyles() {
  const existing = document.getElementById("user-premium-styles");
  if (existing) existing.remove();
  const style = document.createElement("style");
  style.id = "user-premium-styles";
  style.textContent = `
    .up-grid {
      display: flex;
      flex-direction: column;
      gap: 12px;
      width: 100%;
    }
    .up-card {
      width: 100%;
      background: #fff;
      border: 1px solid #e2e8f0;
      border-radius: 18px;
      padding: 14px;
      box-shadow: 0 10px 26px rgba(15, 23, 42, 0.06);
      display: flex;
      flex-direction: column;
      gap: 12px;
      cursor: pointer;
      transition: transform .16s ease, box-shadow .16s ease, border-color .16s ease;
    }
    .up-card:hover {
      transform: translateY(-2px);
      border-color: #7dd3fc;
      box-shadow: 0 16px 34px rgba(15, 23, 42, 0.11);
    }
    .up-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .up-user-left {
      display: flex;
      align-items: center;
      gap: 11px;
      min-width: 0;
      flex: 1;
    }
    .up-avatar {
      width: 48px;
      height: 48px;
      border-radius: 999px;
      object-fit: cover;
      border: 2px solid #0284c7;
      background: #e2e8f0;
      flex-shrink: 0;
    }
    .up-name-line {
      display: flex;
      align-items: center;
      gap: 5px;
      font-size: 14.5px;
      font-weight: 800;
      color: #0f172a;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .up-email {
      font-size: 12px;
      color: #64748b;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      margin-top: 2px;
    }
    .up-head-right {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }
    .up-copy-uid-btn {
      width: auto !important;
      height: auto !important;
      margin: 0 !important;
      padding: 5px 10px !important;
      border-radius: 999px !important;
      border: 1px solid #bae6fd !important;
      background: #f0f9ff !important;
      color: #0284c7 !important;
      font-size: 11px !important;
      font-weight: 800 !important;
      cursor: pointer;
      white-space: nowrap;
    }
    .up-copy-uid-btn:hover {
      background: #e0f2fe !important;
    }
    .up-pill {
      font-size: 11px;
      font-weight: 800;
      padding: 4px 10px;
      border-radius: 999px;
      white-space: nowrap;
    }
    .up-pill-ok { background: #dcfce7; color: #15803d; }
    .up-pill-bad { background: #fee2e2; color: #b91c1c; }
    .up-stats-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 8px;
    }
    .up-stat-box {
      background: linear-gradient(180deg, #f8fafc 0%, #f1f5f9 100%);
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 8px 6px;
      text-align: center;
    }
    .up-stat-num {
      font-size: 14px;
      font-weight: 800;
      color: #0f172a;
      line-height: 1.2;
    }
    .up-stat-lbl {
      font-size: 10.5px;
      font-weight: 700;
      color: #64748b;
      margin-top: 2px;
    }
    .up-foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 12px;
      color: #475569;
      padding-top: 4px;
      border-top: 1px solid #f1f5f9;
    }
    .up-bal {
      font-weight: 800;
      color: #059669;
    }
    .up-hist-item {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-left: 3px solid #0284c7;
      border-radius: 12px;
      padding: 10px 12px;
      margin-bottom: 8px;
    }
    .up-hist-item.approve { border-left-color: #059669; }
    .up-hist-item.pending { border-left-color: #d97706; }
    .up-hist-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }
    .up-hist-actor { font-size: 12.5px; font-weight: 800; color: #0f172a; }
    .up-hist-email { font-size: 11px; color: #64748b; font-weight: 600; }
    .up-hist-badge {
      font-size: 10.5px;
      font-weight: 800;
      padding: 2px 8px;
      border-radius: 999px;
      background: #e0f2fe;
      color: #0369a1;
    }
    .up-hist-badge.approve { background: #dcfce7; color: #15803d; }
    .up-hist-badge.pending { background: #fef3c7; color: #b45309; }
    .up-hist-summary { font-size: 12.5px; font-weight: 700; color: #1e293b; margin-top: 5px; line-height: 1.45; }
    .up-hist-changes { margin-top: 6px; display: flex; flex-direction: column; gap: 4px; }
    .up-hist-diff {
      font-size: 11.5px;
      color: #334155;
      background: #fff;
      border: 1px solid #e2e8f0;
      border-radius: 8px;
      padding: 5px 8px;
      line-height: 1.35;
    }
    .up-hist-time { font-size: 10.5px; color: #64748b; margin-top: 5px; }
  `;
  document.head.appendChild(style);
}

function ensureUiShell() {
  if (!document.getElementById("userModalBackdrop")) {
    const backdrop = document.createElement("div");
    backdrop.id = "userModalBackdrop";
    backdrop.className = "u-modal-backdrop hidden";
    backdrop.innerHTML = `
      <div class="u-modal-sheet" role="dialog" aria-modal="true">
        <div id="uModalInspector" class="u-modal-body"></div>
      </div>
    `;
    document.body.appendChild(backdrop);

    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeModal();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !backdrop.classList.contains("hidden")) closeModal();
    });
  }

  if (!document.getElementById("customDialogBackdrop")) {
    const dlg = document.createElement("div");
    dlg.id = "customDialogBackdrop";
    dlg.className = "u-dialog-backdrop hidden";
    dlg.innerHTML = `
      <div class="u-dialog-card">
        <div id="dlgTitle" class="u-dialog-title">Edit Field</div>
        <div id="dlgSub" class="u-dialog-sub"></div>
        <div id="dlgFieldWrap" class="mt-10"></div>
        <div class="row end mt-12" style="gap:8px;">
          <button id="dlgCancelBtn" class="sec sm">বাতিল</button>
          <button id="dlgConfirmBtn" class="ok sm">সেভ করুন</button>
        </div>
      </div>
    `;
    document.body.appendChild(dlg);
  }

  if (!document.getElementById("toastHost")) {
    const toast = document.createElement("div");
    toast.id = "toastHost";
    toast.className = "u-toast-host";
    document.body.appendChild(toast);
  }
}

function showToast(msg, tone = "info") {
  ensureUiShell();
  const host = document.getElementById("toastHost");
  const item = document.createElement("div");
  item.className = `u-toast u-toast-${tone}`;
  item.textContent = msg;
  host.appendChild(item);
  setTimeout(() => item.classList.add("show"), 10);
  setTimeout(() => {
    item.classList.remove("show");
    setTimeout(() => item.remove(), 250);
  }, 2800);
}

function openCustomDialog({ title, subtitle = "", value = "", type = "text", confirmText = "সেভ করুন", isDanger = false, onlyConfirm = false }) {
  ensureUiShell();
  return new Promise((resolve) => {
    const backdrop = document.getElementById("customDialogBackdrop");
    const titleEl = document.getElementById("dlgTitle");
    const subEl = document.getElementById("dlgSub");
    const wrapEl = document.getElementById("dlgFieldWrap");
    const cancelBtn = document.getElementById("dlgCancelBtn");
    const confirmBtn = document.getElementById("dlgConfirmBtn");

    titleEl.textContent = title;
    subEl.textContent = subtitle;
    cancelBtn.classList.toggle("hidden", onlyConfirm);
    confirmBtn.textContent = confirmText;
    confirmBtn.className = `${isDanger ? "bad" : "ok"} sm`;

    if (type === "confirm-only") {
      wrapEl.innerHTML = "";
    } else {
      const inputType = type === "number" ? "number" : type === "date" ? "date" : "text";
      wrapEl.innerHTML = `<input id="dlgInput" class="u-dialog-input" type="${inputType}" value="${String(value ?? "").replace(/"/g, "&quot;")}" />`;
    }

    backdrop.classList.remove("hidden");
    const inputEl = document.getElementById("dlgInput");
    if (inputEl) {
      inputEl.focus();
      inputEl.select?.();
    }

    const cleanup = (result) => {
      backdrop.classList.add("hidden");
      cancelBtn.onclick = null;
      confirmBtn.onclick = null;
      resolve(result);
    };

    cancelBtn.onclick = () => cleanup(null);
    confirmBtn.onclick = () => {
      if (type === "confirm-only") return cleanup(true);
      cleanup(inputEl ? inputEl.value : "");
    };
    inputEl?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") confirmBtn.click();
      if (e.key === "Escape") cancelBtn.click();
    });
  });
}

function closeModal() {
  if (countdownTimer) {
    clearInterval(countdownTimer);
    countdownTimer = null;
  }
  const backdrop = document.getElementById("userModalBackdrop");
  const inspEl = document.getElementById("uModalInspector");
  backdrop?.classList.add("hidden");
  inspEl?.classList.add("hidden");
  document.body.classList.remove("u-modal-open");
}

function badgeSvgDataUri(color) {
  const palette = { blue: "#0EA5E9", green: "#10B981", red: "#EF4444" };
  const fill = palette[String(color || "").toLowerCase()];
  if (!fill) return "";
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="20" height="20"><path fill="${fill}" d="M12 2l2.6 2.1 3.3-.4.8 3.2 2.9 1.7-1.1 3.1 1.1 3.1-2.9 1.7-.8 3.2-3.3-.4L12 22l-2.6-2.1-3.3.4-.8-3.2-2.9-1.7 1.1-3.1-1.1-3.1 2.9-1.7.8-3.2 3.3.4L12 2zm-1.1 13.4l5.2-5.2-1.4-1.4-3.8 3.8-1.7-1.7-1.4 1.4 3.1 3.1z"/></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function renderBadgeIcon(badgeVal, size = 20) {
  const uri = badgeSvgDataUri(badgeVal);
  if (!uri) return "";
  return `<img src="${uri}" alt="${esc(badgeVal)} badge" style="width:${size}px;height:${size}px;vertical-align:middle;display:inline-block;" />`;
}

function canSwitchEdit(key) {
  if (ctx.role === "owner") return true;
  return !!ctx.switchPerms?.[key];
}

function canPlanView(key) {
  if (ctx.role === "owner") return true;
  return !!(ctx.planPerms?.[key]?.view || ctx.planPerms?.[key]?.edit);
}

function canPlanEdit(key) {
  if (ctx.role === "owner") return true;
  return !!(ctx.planPerms?.[key]?.view && ctx.planPerms?.[key]?.edit);
}

function formatCountdown(targetMs) {
  const diff = Number(targetMs || 0) - Date.now();
  if (diff <= 0) return "0d 0h 0m 0s left";
  const sec = Math.floor(diff / 1000);
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${d}d ${h}h ${m}m ${s}s left`;
}

function parseFee(val) {
  const n = Number(String(val ?? "0").replace(/[^0-9.]/g, "").trim());
  return Number.isFinite(n) ? n : 0;
}

async function pushHistory(uid, hold, trxId, amount, status) {
  try {
    const db = getDatabase();
    const k = push(ref(db, HISTORY_NODE)).key;
    const dateStr = new Date().toLocaleString("en-GB", {
      day:"2-digit", month:"short", year:"numeric", hour:"2-digit", minute:"2-digit", hour12:true
    }).replace(/,/g, "");
    await update(ref(db, `${HISTORY_NODE}/${k}`), {
      Hold: hold, Number: "", TrxId: trxId, Amount: String(amount), Status: status, date: dateStr, Uid: uid, Key: k
    });
  } catch (_) {}
}

async function pushAdminHistory(uid, { actionType, summary, changes = [], meta = {} }) {
  const actor = await resolveActorInfo();
  const k = `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const entry = {
    key: k,
    at: new Date().toISOString(),
    timestamp: Date.now(),
    actionType,
    note: summary,
    changes,
    byUid: actor.uid,
    byName: actor.name,
    byEmail: actor.email,
    byRole: actor.roleLabel
  };

  adminHistCache[uid] = [entry, ...(adminHistCache[uid] || [])];

  try {
    const db = getDatabase();
    const dbKey = push(ref(db, `${ADMIN_HISTORY_NODE}/${uid}`)).key || k;
    entry.key = dbKey;
    await update(ref(db, `${ADMIN_HISTORY_NODE}/${uid}/${dbKey}`), entry);
  } catch (_) {}

  try {
    await logAdminAction(`user_${actionType}`, uid, {
      byName: actor.name,
      byEmail: actor.email,
      changes,
      ...meta
    });
  } catch (_) {}
}

function renderSingleAdminHistory(items) {
  const latest = items[0];
  if (!latest) {
    return `<div class="up-hist-item">কোনো অ্যাডমিন আপডেট হিস্টোরি নেই</div>`;
  }
  const toneClass = latest.actionType === "approve" ? "approve" : latest.actionType === "pending" ? "pending" : "";
  const badgeText = latest.actionType === "approve" ? "Approved" : latest.actionType === "pending" ? "Pending" : "Updated";
  const changes = Array.isArray(latest.changes) ? latest.changes : [];
  return `
    <div class="up-hist-item ${toneClass}">
      <div class="up-hist-top">
        <div>
          <span class="up-hist-actor">${esc(latest.byName || "Admin")}</span>
          ${latest.byEmail ? `<span class="up-hist-email"> • ${esc(latest.byEmail)}</span>` : ""}
        </div>
        <span class="up-hist-badge ${toneClass}">${esc(badgeText)}</span>
      </div>
      <div class="up-hist-summary">${esc(latest.note || "ইউজার আপডেট করা হয়েছে")}</div>
      ${changes.length ? `
        <div class="up-hist-changes">
          ${changes.map((c) => `
            <div class="up-hist-diff">
              <b>${esc(c.label)}:</b> ${esc(c.from || "-")} → <b>${esc(c.to || "-")}</b>
            </div>
          `).join("")}
        </div>
      ` : ""}
      <div class="up-hist-time">🕒 ${esc(formatHistoryDate(latest.at || latest.timestamp))}</div>
    </div>
  `;
}

async function ensurePlanPricesLoaded() {
  const latest = await safeGet(`${PLAN_NODE}/buy`);
  if (latest && typeof latest === "object") {
    planBuy = latest;
  }
}

export async function initUsers() {
  ensureUiShell();
  injectUserPremiumStyles();
  await ensurePlanPricesLoaded();

  const listEl = document.getElementById("userListBox");
  const inspEl = document.getElementById("uModalInspector");
  const backdrop = document.getElementById("userModalBackdrop");
  const sEmail = document.getElementById("searchEmail");
  const sUid = document.getElementById("searchUid");
  const swapBtn = document.getElementById("swapBtn");

  const [postsRaw, legacyCommentsRaw] = await Promise.all([
    safeGet("Nxuri_Publish"),
    safeGet("post_comments")
  ]);
  const postsMap = postsRaw || {};
  const legacyCommentsMap = legacyCommentsRaw || {};

  const userCommentCounts = {};
  const userPostLikeCounts = {};

  Object.values(legacyCommentsMap).forEach((postCmts) => {
    if (!postCmts || typeof postCmts !== "object") return;
    Object.values(postCmts).forEach((c) => {
      const cuid = String(c?.uid || "").trim();
      if (cuid) userCommentCounts[cuid] = (userCommentCounts[cuid] || 0) + 1;
    });
  });

  Object.values(postsMap).forEach((p) => {
    if (!p || typeof p !== "object") return;
    const ownerUid = String(p?.uid || p?.Uid || "").trim();
    if (ownerUid) {
      userPostLikeCounts[ownerUid] = (userPostLikeCounts[ownerUid] || 0) + countMapOrNum(p?.likes ?? p?.likeCount);
    }
    const cmts = p?.comments;
    if (cmts && typeof cmts === "object") {
      Object.values(cmts).forEach((c) => {
        const cuid = String(c?.uid || "").trim();
        if (cuid) userCommentCounts[cuid] = (userCommentCounts[cuid] || 0) + 1;
      });
    }
  });

  swapBtn.onclick = () => {
    searchMode = searchMode === "email" ? "uid" : "email";
    sEmail.classList.toggle("hidden", searchMode !== "email");
    sUid.classList.toggle("hidden", searchMode !== "uid");
    swapBtn.textContent = searchMode === "email" ? "Email → UID" : "UID → Email";
    renderList();
  };
  sEmail.oninput = sUid.oninput = renderList;

  function renderList() {
    const q = (searchMode === "email" ? sEmail.value : sUid.value).trim().toLowerCase();
    const entries = Object.entries(ctx.users || {}).filter(([uid, u]) => {
      if (!q) return true;
      const target = searchMode === "email" ? String(u?.Email || "") : String(u?.Uid || uid);
      return target.toLowerCase().includes(q);
    });

    listEl.innerHTML = entries.length
      ? `<div class="up-grid">${entries.map(([uid, u]) => {
          const susp = String(u?.Suspension) === "true";
          const name = `${u?.["Frist Name"] || ""} ${u?.["Last Name"] || ""}`.trim() || "User";
          const badgeHtml = renderBadgeIcon(u?.["Verified Badge"], 17);
          const followers = parseFee(u?.Followers);
          const following = parseFee(u?.Following);
          const likes = Math.max(
            parseFee(u?.Liked),
            parseFee(u?.Like),
            Number(userPostLikeCounts[uid] || 0)
          );
          const comments = Math.max(
            Number(userCommentCounts[uid] || 0),
            parseFee(u?.Review)
          );
          const balance = parseFee(u?.["Withraw Balance"]);

          return `
            <div class="up-card" data-open-uid="${esc(uid)}">
              <div class="up-head">
                <div class="up-user-left">
                  <img src="${esc(u?.Profile || "../assets/profile_user.png")}" class="up-avatar" alt="" />
                  <div style="min-width:0;">
                    <div class="up-name-line">
                      <span>${esc(name)}</span>
                      ${badgeHtml}
                    </div>
                    <div class="up-email">${esc(u?.Email || "ইমেইল নেই")}</div>
                  </div>
                </div>
                <div class="up-head-right">
                  <button type="button" class="up-copy-uid-btn" data-copy-uid="${esc(uid)}">Copy UID</button>
                  <span class="up-pill ${susp ? "up-pill-bad" : "up-pill-ok"}">${susp ? "Suspended" : "Active"}</span>
                </div>
              </div>

              <div class="up-stats-grid">
                <div class="up-stat-box">
                  <div class="up-stat-num">${formatCompact(followers)}</div>
                  <div class="up-stat-lbl">Followers</div>
                </div>
                <div class="up-stat-box">
                  <div class="up-stat-num">${formatCompact(following)}</div>
                  <div class="up-stat-lbl">Following</div>
                </div>
                <div class="up-stat-box">
                  <div class="up-stat-num">${formatCompact(likes)}</div>
                  <div class="up-stat-lbl">Likes</div>
                </div>
                <div class="up-stat-box">
                  <div class="up-stat-num">${formatCompact(comments)}</div>
                  <div class="up-stat-lbl">Comments</div>
                </div>
              </div>

              <div class="up-foot">
                <span>ব্যালেন্স: <span class="up-bal">৳${formatCompact(balance)}</span></span>
                <span>বিস্তারিত →</span>
              </div>
            </div>
          `;
        }).join("")}</div>`
      : "<div class='msg'>কোনো ইউজার পাওয়া যায়নি।</div>";

    listEl.querySelectorAll("[data-copy-uid]").forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        navigator.clipboard?.writeText(btn.dataset.copyUid);
        const prev = btn.textContent;
        btn.textContent = "✓";
        showToast("UID কপি হয়েছে", "success");
        setTimeout(() => { btn.textContent = prev; }, 1200);
      };
    });

    listEl.querySelectorAll("[data-open-uid]").forEach((el) => {
      el.onclick = () => openInspector(el.dataset.openUid);
    });
  }

  async function autoExpireCheck(uid, u) {
    const now = Date.now();
    let changed = false;

    const bExp = Number(u["Badge Expire At"] || 0);
    const badgeCur = String(u["Verified Badge"] || "false").trim().toLowerCase();
    if (bExp > 0 && now >= bExp && badgeCur !== "false") {
      const oldPlan = u["Badge Plan"] || "weekly";
      const oldAmt = u["Badge Last Amount"] || "0";
      const patch = { "Verified Badge": "false", "Badge Plan": "none", "Badge Expire At": "0" };
      await dbUpdate(`${USER_NODE}/${uid}`, patch);
      await pushHistory(uid, "Verified", `${BADGE_LABELS[badgeCur] || "Verified Badge"} Expired for ${PLAN_LABELS[oldPlan] || "7 Days Plan"}`, oldAmt, "Cancel");
      Object.assign(u, patch);
      changed = true;
    }

    const cExp = Number(u["Creator Expire At"] || 0);
    const creatorCur = String(u.Creator || "false").trim().toLowerCase();
    if (cExp > 0 && now >= cExp && creatorCur === "true") {
      const oldPlan = u["Creator Plan"] || "weekly";
      const oldAmt = u["Creator Last Amount"] || "0";
      const patch = { Creator: "false", "Creator Plan": "none", "Creator Expire At": "0", "post limit": "limit_over" };
      await dbUpdate(`${USER_NODE}/${uid}`, patch);
      await pushHistory(uid, "Creator", `Expired for ${PLAN_LABELS[oldPlan] || "7 Days Plan"}`, oldAmt, "Cancel");
      Object.assign(u, patch);
      changed = true;
    }

    const lExp = Number(u["Withdraw Lock Until"] || 0);
    if (lExp > 0 && now >= lExp) {
      const patch = { "Withdraw Lock": "true", "Withdraw Lock Until": "0" };
      await dbUpdate(`${USER_NODE}/${uid}`, patch);
      Object.assign(u, patch);
      changed = true;
    }

    if (changed) ctx.users[uid] = u;
  }

  async function openInspector(uid) {
    activeUid = uid;
    const u = ctx.users[uid] || {};

    await autoExpireCheck(uid, u);
    await ensurePlanPricesLoaded();

    const [allHistory, allWithdraw, adminHistRaw] = await Promise.all([
      safeGet(HISTORY_NODE),
      safeGet(WITHDRAW_NODE),
      safeGet(`${ADMIN_HISTORY_NODE}/${uid}`)
    ]);

    const userHist = Object.values(allHistory || {}).filter(x => String(x?.Uid || x?.uid || "") === uid).reverse();
    const userWd = Object.values(allWithdraw || {}).filter(x => String(x?.Uid || x?.uid || "") === uid).reverse();

    const remoteAdminHist = Object.values(adminHistRaw || {}).filter(x => x && typeof x === "object");
    const cachedAdminHist = adminHistCache[uid] || [];
    const seenKeys = new Set();
    const adminHist = [...cachedAdminHist, ...remoteAdminHist]
      .filter((item) => {
        const k = String(item?.key || `${item?.timestamp || ""}_${item?.note || ""}`);
        if (seenKeys.has(k)) return false;
        seenKeys.add(k);
        return true;
      })
      .sort((a, b) => Number(b?.timestamp || 0) - Number(a?.timestamp || 0));

    const bExp = Number(u["Badge Expire At"] || 0);
    const cExp = Number(u["Creator Expire At"] || 0);
    const lExp = Number(u["Withdraw Lock Until"] || 0);
    const badgeCur = String(u["Verified Badge"] || "false").trim().toLowerCase();
    const creatorCur = String(u.Creator || "false").trim().toLowerCase();
    const lockCur = String(u["Withdraw Lock"] ?? "true").trim().toLowerCase();

    const showBadgeBox = canPlanView("badge_plan");
    const editBadgeBox = canPlanEdit("badge_plan");
    const showCreatorBox = canPlanView("creator_plan");
    const editCreatorBox = canPlanEdit("creator_plan");
    const showWithdrawLockBox = canPlanView("withdraw_lock") || canSwitchEdit("Withdraw Lock");
    const editWithdrawLockBox = canPlanEdit("withdraw_lock") || canSwitchEdit("Withdraw Lock");

    const groupHtml = (title, items) => {
      const visibleItems = items.filter(([k]) => canView(k));
      if (!visibleItems.length) return "";
      return `
        <div class="card u-light-card">
          <div class="tag" style="margin-bottom:8px;">${title}</div>
          ${visibleItems.map(([k, lbl, type]) => {
            const editable = canEdit(k);
            const val = u[k] ?? "";
            const displayVal = (k === "Withraw Balance" || k === "Balance" || k === "Add Money Tk" || k === "Withdraw Tk")
              ? `৳${val || 0}`
              : (val || "-");
            return `<div class="subbox u-light-subbox">
              <div><div class="muted">${lbl}</div><b>${displayVal}</b></div>
              ${editable ? `<button class="sm" data-edit-field="${k}" data-edit-type="${type}">Edit</button>` : ""}
            </div>`;
          }).join("")}
        </div>`;
    };

    const walletCard = groupHtml("WALLET & TREASURY", FIELD_KEYS.slice(8, 13));
    const identityCard = groupHtml("IDENTITY & CREDENTIALS", FIELD_KEYS.slice(0, 4));
    const profileCard = groupHtml("PERSONAL PROFILE", FIELD_KEYS.slice(4, 8).concat([FIELD_KEYS[24], FIELD_KEYS[25]]));
    const activityCard = groupHtml("ACTIVITY, COUNTERS & LIMITS", FIELD_KEYS.slice(13, 24));

    const badgeCardHtml = showBadgeBox ? `
      <div class="card u-light-card">
        <div class="tag" style="margin-bottom:8px;">BADGE SUBSCRIPTION (7D / 30D / 365D)</div>
        <div class="row" style="gap:8px;align-items:center;">
          ${renderBadgeIcon(badgeCur, 22)}
          <div class="muted" data-live-timer="badge" style="font-weight:600;color:${badgeCur !== "false" && bExp > Date.now() ? "#059669" : "#64748b"};">${
            badgeCur !== "false" && bExp > Date.now()
              ? `Active: ${BADGE_LABELS[badgeCur] || badgeCur} (${PLAN_LABELS[u["Badge Plan"]] || u["Badge Plan"] || "Plan"}) • ${formatCountdown(bExp)}`
              : (badgeCur !== "false" ? `${BADGE_LABELS[badgeCur] || badgeCur} • No active timer` : "Badge: false • No active badge")
          }</div>
        </div>
        ${editBadgeBox ? `
          <div class="row mt-10">
            <select id="badgeColorSel">
              <option value="false" ${badgeCur === "false" ? "selected" : ""}>No Badge (Cancel)</option>
              <option value="blue" ${badgeCur === "blue" ? "selected" : ""}>Blue Badge</option>
              <option value="green" ${badgeCur === "green" ? "selected" : ""}>Green Badge</option>
              <option value="red" ${badgeCur === "red" ? "selected" : ""}>Red Badge</option>
            </select>
            <select id="badgePlanSel">
              <option value="weekly">Weekly (7 Days Plan)</option>
              <option value="monthly">Monthly (1 Month Plan)</option>
              <option value="yearly">Yearly (1 Years Plan)</option>
            </select>
          </div>
          <button id="applyBadgeBtn" class="ok mt-10 u-btn-full">Apply Badge Subscription</button>
        ` : ""}
      </div>` : "";

    const creatorCardHtml = showCreatorBox ? `
      <div class="card u-light-card">
        <div class="tag" style="margin-bottom:8px;">CREATOR SUBSCRIPTION (7D / 30D / 365D)</div>
        <div class="muted" data-live-timer="creator" style="font-weight:600;color:${creatorCur === "true" ? "#059669" : "#64748b"};">${
          creatorCur === "true" && cExp > Date.now()
            ? `Creator Active (${PLAN_LABELS[u["Creator Plan"]] || u["Creator Plan"] || "Plan"}) • ${formatCountdown(cExp)}`
            : (creatorCur === "true" ? "Creator Active (Permanent)" : "Creator Plan: Inactive (false)")
        }</div>
        ${editCreatorBox ? `
          <div class="row mt-10">
            <select id="creatorPlanSel" style="flex:1;">
              <option value="weekly">Weekly (7 Days Plan)</option>
              <option value="monthly">Monthly (1 Month Plan)</option>
              <option value="yearly">Yearly (1 Years Plan)</option>
            </select>
          </div>
          <button id="applyCreatorBtn" class="ok mt-10 u-btn-full u-btn-creator">Activate Creator Plan</button>
        ` : ""}
      </div>` : "";

    const withdrawLockCardHtml = showWithdrawLockBox ? `
      <div class="card u-light-card">
        <div class="tag" style="margin-bottom:8px;">WITHDRAW LOCK TIMER (16 DAYS)</div>
        <div class="msg" style="margin-top:0;font-weight:600;color:${lockCur === "false" ? "#dc2626" : "#059669"};" data-live-timer="lock">${
          lockCur === "false" && lExp > Date.now()
            ? `Withdraw Locked (16d Timer) • ${formatCountdown(lExp)}`
            : (lockCur === "false" ? "Withdraw Locked (Manual)" : "Withdraw Unlocked")
        }</div>
        ${editWithdrawLockBox ? `
          <button id="lock16Btn" class="bad mt-10 u-btn-full">🔒 Withdraw Lock Now (16 Days)</button>
        ` : ""}
      </div>` : "";

    const subGridCards = [badgeCardHtml, creatorCardHtml, withdrawLockCardHtml].filter(Boolean);

    backdrop.classList.remove("hidden");
    inspEl.classList.remove("hidden");
    document.body.classList.add("u-modal-open");
    backdrop.scrollTop = 0;

    inspEl.innerHTML = `
      <div class="u-modal-sticky-header">
        <div class="row">
          <img src="${esc(u.Profile || "../assets/profile_user.png")}" class="u-avatar-lg" alt="" />
          <div>
            <b>${esc(`${u["Frist Name"] || ""} ${u["Last Name"] || ""}`.trim() || uid)} ${renderBadgeIcon(badgeCur, 18)}</b>
            <div class="muted" id="copyUidBtn" style="cursor:pointer;">Copy UID</div>
          </div>
        </div>
        <button id="closeInspBtn" class="sec sm">বন্ধ করুন</button>
      </div>

      ${(walletCard || identityCard) ? `<div class="grid2 mt-12">${walletCard}${identityCard}</div>` : ""}
      ${(profileCard || activityCard) ? `<div class="grid2 mt-12">${profileCard}${activityCard}</div>` : ""}

      ${subGridCards.length ? `<div class="grid2 mt-12">${subGridCards.join("")}</div>` : ""}

      <div class="card u-light-card mt-12">
        <div class="tag" style="margin-bottom:8px;">QUICK ACCESS TOGGLES (13 SWITCHES)</div>
        <div class="grid2">
          ${SWITCHES.map(([key, onLabel, offLabel, onVal, offVal]) => {
            const cur = String(u[key] ?? "").trim();
            const checked = key === "Device ID"
              ? (cur !== "" && cur !== "false")
              : key === "Account Type"
                ? cur.toLowerCase() !== "admin"
                : key === "Premium"
                  ? (cur === "true" || cur.toLowerCase() === "premium")
                  : cur === onVal;
            const disabled = !canSwitchEdit(key);
            const displayLabel = checked ? onLabel : offLabel;
            return `<div class="subbox u-light-subbox">
              <span data-sw-lbl="${key}" style="font-weight:600;">${displayLabel}</span>
              <input type="checkbox" style="width:auto;" ${checked ? "checked" : ""} ${disabled ? "disabled" : ""} data-sw-key="${key}" data-on="${onVal}" data-off="${offVal}" data-on-lbl="${onLabel}" data-off-lbl="${offLabel}" />
            </div>`;
          }).join("")}
        </div>
      </div>

      <div class="card u-light-card mt-12">
        <div class="tag" style="margin-bottom:8px;">ADMIN UPDATE HISTORY</div>
        ${renderSingleAdminHistory(adminHist)}
      </div>

      <div class="grid2 mt-12">
        <div class="card u-light-card">
          <div class="tag" style="margin-bottom:8px;">WITHDRAWAL LOG (${userWd.length})</div>
          ${userWd.map(w => `<div class="subbox u-light-subbox"><div><b>${w.Amount || w.amount || 0} Tk</b><div class="muted">${w.Number || w.number || ""} • ${w.status || w.Status || "pending"}</div></div><span class="tag">${w.date || ""}</span></div>`).join("") || `<div class="muted">কোনো Withdrawal Log নেই</div>`}
        </div>
        <div class="card u-light-card">
          <div class="tag" style="margin-bottom:8px;">USER ACTIVITY LOG (${userHist.length})</div>
          ${userHist.map(h => `<div class="subbox u-light-subbox"><div><b>${h.Hold || "-"}</b><div class="muted">${h.TrxId || ""} • ${h.Amount || 0} • ${h.Status || ""}</div></div><span class="tag">${h.date || ""}</span></div>`).join("") || `<div class="muted">কোনো Activity Log নেই</div>`}
        </div>
      </div>
    `;

    if (countdownTimer) clearInterval(countdownTimer);
    countdownTimer = setInterval(() => {
      const bEl = inspEl.querySelector('[data-live-timer="badge"]');
      const cEl = inspEl.querySelector('[data-live-timer="creator"]');
      const lEl = inspEl.querySelector('[data-live-timer="lock"]');
      if (bEl && badgeCur !== "false" && bExp > Date.now()) {
        bEl.textContent = `Active: ${BADGE_LABELS[badgeCur] || badgeCur} (${PLAN_LABELS[u["Badge Plan"]] || u["Badge Plan"] || "Plan"}) • ${formatCountdown(bExp)}`;
      }
      if (cEl && creatorCur === "true" && cExp > Date.now()) {
        cEl.textContent = `Creator Active (${PLAN_LABELS[u["Creator Plan"]] || u["Creator Plan"] || "Plan"}) • ${formatCountdown(cExp)}`;
      }
      if (lEl && lockCur === "false" && lExp > Date.now()) {
        lEl.textContent = `Withdraw Locked (16d Timer) • ${formatCountdown(lExp)}`;
      }
    }, 1000);

    document.getElementById("closeInspBtn").onclick = closeModal;
    document.getElementById("copyUidBtn").onclick = () => {
      navigator.clipboard?.writeText(uid);
      showToast("UID কপি হয়েছে", "success");
    };

    inspEl.querySelectorAll("[data-edit-field]").forEach(btn => {
      btn.onclick = async () => {
        const k = btn.dataset.editField;
        const type = btn.dataset.editType;
        const prevVal = String(u[k] ?? "");
        const next = await openCustomDialog({
          title: `${k} এডিট করুন`,
          subtitle: `User Edit`,
          value: prevVal,
          type
        });
        if (next === null) return;
        const raw = String(next).trim();
        const val = type === "number" ? (raw === "" ? "0" : String(Number(raw) || 0)) : raw;
        if (prevVal === val) return showToast("কোনো পরিবর্তন করা হয়নি", "warn");

        await dbUpdate(`${USER_NODE}/${uid}`, { [k]: val });
        ctx.users[uid][k] = val;
        await pushAdminHistory(uid, {
          actionType: "edit",
          summary: `${k} পরিবর্তন করেছেন`,
          changes: [{ label: k, from: prevVal || "-", to: val || "-" }]
        });
        showToast(`${k} আপডেট হয়েছে`, "success");
        openInspector(uid);
        renderList();
      };
    });

    inspEl.querySelectorAll("[data-sw-key]").forEach(cb => {
      cb.onchange = async () => {
        const key = cb.dataset.swKey;
        const onVal = cb.dataset.on;
        const offVal = cb.dataset.off;
        const onLbl = cb.dataset.onLbl;
        const offLbl = cb.dataset.offLbl;
        const prevVal = String(u[key] ?? "");
        const lblEl = inspEl.querySelector(`[data-sw-lbl="${key}"]`);
        if (lblEl) lblEl.textContent = cb.checked ? onLbl : offLbl;

        let val = cb.checked ? onVal : offVal;
        if (key === "Device ID") val = cb.checked ? `device_bound_${Date.now()}` : "";

        if (key === "Withdraw Lock") {
          const patch = { "Withdraw Lock": cb.checked ? "true" : "false", "Withdraw Lock Until": "0" };
          await dbUpdate(`${USER_NODE}/${uid}`, patch);
          Object.assign(ctx.users[uid], patch);
          await pushAdminHistory(uid, {
            actionType: cb.checked ? "approve" : "pending",
            summary: cb.checked ? "Withdraw Lock খুলে দিয়েছেন (Manual)" : "Withdraw Lock চালু করেছেন (Manual)",
            changes: [{ label: "Withdraw Lock", from: prevVal || "-", to: patch["Withdraw Lock"] }]
          });
          showToast(cb.checked ? "Withdraw Unlocked (Manual)" : "Withdraw Locked (Manual)", "success");
          return openInspector(uid);
        }

        if (key === "Creator") {
          const patch = {
            Creator: cb.checked ? "true" : "false",
            "Creator Plan": cb.checked ? "permanent" : "none",
            "Creator Last Amount": cb.checked ? "0" : (u["Creator Last Amount"] || "0"),
            "Creator Expire At": "0",
            "post limit": cb.checked ? "0" : "limit_over"
          };
          await dbUpdate(`${USER_NODE}/${uid}`, patch);
          Object.assign(ctx.users[uid], patch);
          await pushHistory(
            uid,
            "Creator",
            cb.checked ? "Active for Permanent" : "Deactive by Admin",
            cb.checked ? "0" : (u["Creator Last Amount"] || "0"),
            cb.checked ? "Approved" : "Cancel"
          );
          await pushAdminHistory(uid, {
            actionType: cb.checked ? "approve" : "pending",
            summary: cb.checked ? "Creator Permanent চালু করেছেন" : "Creator বন্ধ করেছেন",
            changes: [{ label: "Creator", from: prevVal || "-", to: patch.Creator }]
          });
          showToast(cb.checked ? "Active for Permanent" : "Deactive by Admin", "success");
          return openInspector(uid);
        }

        await dbUpdate(`${USER_NODE}/${uid}`, { [key]: val });
        ctx.users[uid][key] = val;
        await pushAdminHistory(uid, {
          actionType: cb.checked ? "approve" : "pending",
          summary: `${cb.checked ? onLbl : offLbl} করেছেন`,
          changes: [{ label: key, from: prevVal || "-", to: val || "-" }]
        });
        showToast(`${cb.checked ? onLbl : offLbl}`, "success");
        openInspector(uid);
        renderList();
      };
    });

    document.getElementById("applyBadgeBtn")?.addEventListener("click", async () => {
      await ensurePlanPricesLoaded();
      const color = document.getElementById("badgeColorSel").value;
      const plan = document.getElementById("badgePlanSel").value;
      const days = plan === "yearly" ? 365 : plan === "monthly" ? 30 : 7;
      const pLabel = PLAN_LABELS[plan] || "7 Days Plan";

      if (color === "false") {
        if (badgeCur === "false") return showToast("Badge already inactive", "warn");
        const ok = await openCustomDialog({
          title: "ব্যাজ বাতিল করবেন?",
          subtitle: "এই ইউজারের ভেরিফায়েড ব্যাজ বাতিল হবে।",
          type: "confirm-only",
          confirmText: "Cancel Badge",
          isDanger: true
        });
        if (!ok) return;
        const prevAmt = u["Badge Last Amount"] || "0";
        const patch = { "Verified Badge": "false", "Badge Plan": "none", "Badge Expire At": "0" };
        await dbUpdate(`${USER_NODE}/${uid}`, patch);
        await pushHistory(uid, "Verified", `${BADGE_LABELS[badgeCur] || "Verified Badge"} Cancel by Admin`, prevAmt, "Cancel");
        await pushAdminHistory(uid, {
          actionType: "pending",
          summary: `${BADGE_LABELS[badgeCur] || "Verified Badge"} বাতিল করেছেন`,
          changes: [{ label: "Verified Badge", from: badgeCur, to: "false" }]
        });
        Object.assign(ctx.users[uid], patch);
        showToast(`${BADGE_LABELS[badgeCur] || "Verified Badge"} Cancel by Admin`, "success");
        openInspector(uid);
        renderList();
        return;
      }

      const bTitle = BADGE_LABELS[color] || "Verified Badge";
      if (color === badgeCur && plan === String(u["Badge Plan"] || "") && bExp > Date.now()) {
        return showToast(`${bTitle} (${pLabel}) already active!`, "warn");
      }

      const pKey = BADGE_PRICE_KEYS[color]?.[plan];
      const fee = parseFee(planBuy[pKey]);
      if (fee <= 0) return showToast("প্রাইস সেট করা নেই।", "error");

      const curBal = parseFee(u["Withraw Balance"]);
      if (curBal < fee) return showToast("ব্যালেন্স কম আছে।", "error");

      const newBal = String(Math.floor(curBal - fee));
      const exp = String(Date.now() + days * 86400000);
      const patch = {
        "Verified Badge": color,
        "Badge Plan": plan,
        "Badge Last Amount": String(fee),
        "Badge Expire At": exp,
        "Withraw Balance": newBal
      };
      await dbUpdate(`${USER_NODE}/${uid}`, patch);
      await pushHistory(uid, "Verified", `${bTitle} Active for ${pLabel}`, String(fee), "Complete");
      await pushAdminHistory(uid, {
        actionType: "approve",
        summary: `${bTitle} (${pLabel}) চালু করেছেন • ৳${fee}`,
        changes: [
          { label: "Verified Badge", from: badgeCur, to: color },
          { label: "Badge Plan", from: u["Badge Plan"] || "none", to: plan }
        ]
      });
      Object.assign(ctx.users[uid], patch);
      showToast(`${bTitle} Active for ${pLabel}`, "success");
      openInspector(uid);
      renderList();
    });

    document.getElementById("applyCreatorBtn")?.addEventListener("click", async () => {
      await ensurePlanPricesLoaded();
      const plan = document.getElementById("creatorPlanSel").value;
      const days = plan === "yearly" ? 365 : plan === "monthly" ? 30 : 7;
      const pLabel = PLAN_LABELS[plan] || "7 Days Plan";

      if (creatorCur === "true" && plan === String(u["Creator Plan"] || "") && cExp > Date.now()) {
        return showToast(`Creator (${pLabel}) already active!`, "warn");
      }

      const feeKey = CREATOR_PRICE_KEYS[plan];
      const fee = parseFee(planBuy[feeKey]);
      if (fee <= 0) return showToast("Creator প্রাইস সেট করা নেই।", "error");

      const limitKey = POST_LIMIT_KEYS[plan];
      const limitVal = String(planBuy[limitKey] ?? "0").trim() || "0";

      const curBal = parseFee(u["Withraw Balance"]);
      if (curBal < fee) return showToast("ব্যালেন্স কম আছে।", "error");

      const newBal = String(Math.floor(curBal - fee));
      const exp = String(Date.now() + days * 86400000);
      const patch = {
        Creator: "true",
        "Creator Plan": plan,
        "Creator Last Amount": String(fee),
        "Creator Expire At": exp,
        "post limit": limitVal,
        "Withraw Balance": newBal
      };
      await dbUpdate(`${USER_NODE}/${uid}`, patch);
      await pushHistory(uid, "Creator", `Active for ${pLabel}`, String(fee), "Complete");
      await pushAdminHistory(uid, {
        actionType: "approve",
        summary: `Creator (${pLabel}) চালু করেছেন • ৳${fee}`,
        changes: [
          { label: "Creator", from: creatorCur, to: "true" },
          { label: "Creator Plan", from: u["Creator Plan"] || "none", to: plan }
        ]
      });
      Object.assign(ctx.users[uid], patch);
      showToast(`Active for ${pLabel}`, "success");
      openInspector(uid);
    });

    document.getElementById("lock16Btn")?.addEventListener("click", async () => {
      if (lockCur === "false" && lExp > Date.now()) {
        return showToast("16 Days Withdraw Lock already active!", "warn");
      }
      const ok = await openCustomDialog({
        title: "১৬ দিনের Withdraw Lock চালু করবেন?",
        subtitle: "ইউজার আগামী ১৬ দিন Withdraw করতে পারবে না।",
        type: "confirm-only",
        confirmText: "Lock 16 Days",
        isDanger: true
      });
      if (!ok) return;
      const exp = String(Date.now() + 16 * 86400000);
      const patch = { "Withdraw Lock": "false", "Withdraw Lock Until": exp };
      await dbUpdate(`${USER_NODE}/${uid}`, patch);
      await pushAdminHistory(uid, {
        actionType: "pending",
        summary: "১৬ দিনের Withdraw Lock চালু করেছেন",
        changes: [{ label: "Withdraw Lock", from: lockCur, to: "false (16d)" }]
      });
      Object.assign(ctx.users[uid], patch);
      showToast("Withdraw Locked for 16 Days", "success");
      openInspector(uid);
    });
  }

  renderList();
}

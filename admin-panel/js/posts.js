import { OWNER_UID, auth, safeGet, dbUpdate, dbRemove, logAdminAction } from "./firebase-init.js";

const DEFAULT_AVATAR =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
      <rect width="100" height="100" rx="50" fill="#e2e8f0"/>
      <circle cx="50" cy="38" r="18" fill="#94a3b8"/>
      <path d="M18 86c4-19 18-29 32-29s28 10 32 29" fill="#94a3b8"/>
    </svg>`
  );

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

function formatTime(val) {
  if (!val) return "";
  const num = Number(val);
  if (!Number.isFinite(num) || num <= 0) return "";
  try {
    return new Date(num).toLocaleString("bn-BD", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit"
    });
  } catch (_) {
    return new Date(num).toLocaleString();
  }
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
    (uid === OWNER_UID ? "Owner VIP" : fallbackFromEmail || "Admin");
  const roleLabel = uid === OWNER_UID ? "Owner" : "Staff";

  return { uid, name, email: email || "ইমেইল নেই", roleLabel };
}

function buildHistoryEntry({ status, actionType, summary, changes = [], actor }) {
  return {
    at: new Date().toISOString(),
    timestamp: Date.now(),
    status,
    actionType,
    note: summary,
    changes,
    byUid: actor?.uid || "",
    byName: actor?.name || "Admin",
    byEmail: actor?.email || "",
    byRole: actor?.roleLabel || "Admin"
  };
}

function isApprovedStatus(val) {
  const s = String(val ?? "").trim().toLowerCase();
  return s === "true" || s === "approved";
}

function resolveBadgeUrl(badgeCode, badgeAssets) {
  const raw = String(badgeCode || "").trim();
  if (!raw) return "";
  const lower = raw.toLowerCase();
  if (lower === "false" || lower === "null" || lower === "none" || lower === "0") return "";
  if (lower === "red") return badgeAssets.red || "";
  if (lower === "green") return badgeAssets.green || "";
  if (lower === "blue") return badgeAssets.blue || "";
  if (raw.startsWith("http://") || raw.startsWith("https://")) return raw;
  return "";
}

function resolveUserInfo(uid, usersMap, fallbackName = "User", fallbackAvatar = DEFAULT_AVATAR) {
  const cleanUid = String(uid || "").trim();
  const u = usersMap[cleanUid] || {};
  const name =
    `${u["First Name"] || u["Frist Name"] || ""} ${u["Last Name"] || ""}`.trim() ||
    fallbackName ||
    "User";
  const rawAv = String(u["Profile"] || "").trim();
  const avatar = rawAv && rawAv !== "null" && rawAv !== "false" ? rawAv : fallbackAvatar || DEFAULT_AVATAR;
  const rawBadge = u["Verified Badge"] || u["verified_badge"] || u["badge"] || u["Badge"] || "";
  return { uid: cleanUid, name, avatar, rawBadge };
}

function getEngagementMeta(views, likes, comments) {
  const v = Math.max(0, Number(views) || 0);
  const totalEng = Math.max(0, Number(likes) || 0) + Math.max(0, Number(comments) || 0);
  if (v === 0 && totalEng === 0) return { pct: 8, label: "নতুন পোস্ট", tone: "neutral" };
  const base = Math.max(v, 1);
  const ratio = (totalEng / base) * 100;
  const pct = Math.min(100, Math.max(14, Math.round(ratio * 2.2 + Math.min(v / 50, 35))));
  if (ratio >= 15 || v >= 500) return { pct, label: "উচ্চ বৃদ্ধি (+)", tone: "high" };
  if (ratio >= 5 || v >= 100) return { pct, label: "স্থিতিশীল (+)", tone: "mid" };
  return { pct, label: "ধীর গতি", tone: "low" };
}

function extractUserEntries(node) {
  if (!node || typeof node !== "object") return [];
  return Object.entries(node)
    .filter(([k, v]) => k && v !== false && v !== null && String(v).toLowerCase() !== "false")
    .map(([k, v]) => {
      let ts = 0;
      if (typeof v === "number") ts = v;
      else if (v && typeof v === "object") ts = Number(v.timestamp || v.time || v.at || 0) || 0;
      return { uid: String(k).trim(), timestamp: ts };
    });
}

function extractCommentsList(postObj, legacyNode) {
  const merged = {};
  if (legacyNode && typeof legacyNode === "object") {
    Object.entries(legacyNode).forEach(([k, v]) => {
      if (v && typeof v === "object" && String(v.comment || "").trim()) {
        merged[k] = { id: k, ...v, _source: "legacy" };
      }
    });
  }
  if (postObj?.comments && typeof postObj.comments === "object") {
    Object.entries(postObj.comments).forEach(([k, v]) => {
      if (v && typeof v === "object" && String(v.comment || "").trim()) {
        merged[k] = { id: k, ...v, _source: "primary" };
      }
    });
  }
  return Object.values(merged).sort((a, b) => Number(a.timestamp || 0) - Number(b.timestamp || 0));
}

function showToast(message, type = "success") {
  let host = document.getElementById("apToastHost");
  if (!host) {
    host = document.createElement("div");
    host.id = "apToastHost";
    host.className = "ap-toast-host";
    document.body.appendChild(host);
  }
  const toast = document.createElement("div");
  toast.className = `ap-toast ap-toast-${type}`;
  toast.textContent = message;
  host.appendChild(toast);
  requestAnimationFrame(() => toast.classList.add("show"));
  setTimeout(() => {
    toast.classList.remove("show");
    setTimeout(() => toast.remove(), 220);
  }, 2400);
}

function openConfirmModal({ title, message, confirmText = "নিশ্চিত করুন", danger = false }) {
  return new Promise((resolve) => {
    const backdrop = document.createElement("div");
    backdrop.className = "ap-modal-backdrop";
    backdrop.innerHTML = `
      <div class="ap-modal-card" style="max-width:400px;">
        <div class="ap-modal-head">
          <h4>${esc(title)}</h4>
          <button type="button" class="ap-modal-x" data-act="cancel">✕</button>
        </div>
        <div class="ap-modal-body">
          <p class="ap-confirm-text">${esc(message)}</p>
        </div>
        <div class="ap-modal-foot">
          <button type="button" class="ap-btn ap-btn-muted" data-act="cancel">বাতিল</button>
          <button type="button" class="ap-btn ${danger ? "ap-btn-del" : "ap-btn-manage"}" data-act="ok">${esc(confirmText)}</button>
        </div>
      </div>
    `;
    const close = (val) => {
      backdrop.remove();
      resolve(val);
    };
    backdrop.querySelectorAll("[data-act='cancel']").forEach((b) => { b.onclick = () => close(false); });
    backdrop.querySelector("[data-act='ok']").onclick = () => close(true);
    backdrop.addEventListener("click", (e) => { if (e.target === backdrop) close(false); });
    document.body.appendChild(backdrop);
  });
}

function injectPostStyles() {
  const existing = document.getElementById("admin-post-styles");
  if (existing) existing.remove();
  const style = document.createElement("style");
  style.id = "admin-post-styles";
  style.textContent = `
    .ap-toolbar {
      display: flex; align-items: center; justify-content: space-between;
      gap: 12px; flex-wrap: wrap; margin-bottom: 16px;
    }
    .ap-filter-bar { display: flex; gap: 8px; flex-wrap: wrap; }
    .ap-tab {
      width: auto !important; flex: 0 0 auto !important;
      padding: 8px 16px; border-radius: 999px; border: 1px solid #cbd5e1;
      background: #f8fafc; color: #334155; font-size: 13px; font-weight: 700;
      cursor: pointer; white-space: nowrap;
    }
    .ap-tab.active { background: #0f172a; border-color: #0f172a; color: #fff; }

    .ap-search-wrap {
      position: relative; display: flex; align-items: center;
      flex: 1; min-width: 240px; max-width: 380px;
    }
    .ap-search-icon {
      position: absolute; left: 12px; font-size: 14px; color: #64748b; pointer-events: none;
    }
    .ap-search-input {
      width: 100% !important; padding: 9px 34px 9px 36px !important;
      border-radius: 999px !important; border: 1px solid #cbd5e1 !important;
      background: #f8fafc !important; font-size: 13px !important; color: #0f172a !important;
    }
    .ap-search-input:focus {
      background: #fff !important; border-color: #0284c7 !important;
      box-shadow: 0 0 0 3px rgba(2, 132, 199, 0.12) !important;
    }
    .ap-search-clear {
      position: absolute; right: 6px; width: 24px !important; height: 24px !important;
      padding: 0 !important; border-radius: 999px !important; border: none !important;
      background: #e2e8f0 !important; color: #334155 !important; font-size: 11px !important;
      cursor: pointer; display: grid; place-items: center;
    }

    .ap-grid {
      display: grid; grid-template-columns: repeat(auto-fill, minmax(335px, 1fr)); gap: 18px;
    }
    .ap-card {
      background: #fff; border: 1px solid #e2e8f0; border-radius: 18px; overflow: hidden;
      box-shadow: 0 10px 28px rgba(15,23,42,0.07); color: #0f172a; display: flex; flex-direction: column;
    }
    .ap-header { padding: 12px 14px; display: flex; align-items: center; gap: 10px; border-bottom: 1px solid #f1f5f9; }
    .ap-avatar { width: 42px; height: 42px; border-radius: 999px; object-fit: cover; border: 2px solid #0284c7; background: #e2e8f0; flex-shrink: 0; }
    .ap-meta { flex: 1; min-width: 0; }
    .ap-name-row { display: flex; align-items: center; gap: 5px; font-size: 14px; font-weight: 800; color: #0f172a; flex-wrap: wrap; }
    .ap-badge-img { width: 16px; height: 16px; object-fit: contain; border-radius: 999px; flex-shrink: 0; }
    .ap-date { font-size: 11.5px; color: #64748b; margin-top: 2px; }
    .ap-banner-wrap { width: 100%; background: #0f172a; display: flex; justify-content: center; overflow: hidden; }
    .ap-banner { width: 100%; aspect-ratio: 16 / 9; max-height: 205px; object-fit: contain; display: block; }
    .ap-video-wrap { padding: 10px 14px 2px; }
    .ap-video-btn {
      width: 100% !important; height: 36px; border: none; border-radius: 999px;
      background: linear-gradient(90deg, #2563eb, #7c3aed, #db2777);
      color: #fff; font-size: 13px; font-weight: 700; cursor: pointer;
    }
    .ap-title { padding: 10px 14px; text-align: center; font-size: 15px; font-weight: 800; border-bottom: 1px solid #f1f5f9; line-height: 1.4; }
    .ap-info-grid { padding: 12px 14px; display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .ap-info-cell { background: #f8fafc; border: 1px solid #eef2f6; border-radius: 12px; padding: 9px 10px; min-width: 0; }
    .ap-label { font-size: 10.5px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: .3px; }
    .ap-val { font-size: 13px; font-weight: 700; color: #0f172a; margin-top: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .ap-price { font-size: 15px; font-weight: 800; color: #059669; }
    .ap-price-old { font-size: 11px; color: #94a3b8; text-decoration: line-through; margin-left: 5px; }
    .ap-level { font-size: 13px; font-weight: 800; color: #dc2626; }

    .ap-copy-line {
      display: flex; align-items: center; justify-content: space-between;
      gap: 6px; margin-top: 3px; min-width: 0;
    }
    .ap-copy-val {
      font-size: 12.5px; font-weight: 800; color: #0f172a;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex: 1; min-width: 0;
    }
    .ap-copy-btn {
      width: auto !important; min-width: auto !important; flex: 0 0 auto !important;
      height: auto !important; margin: 0 !important;
      border: 1px solid #cbd5e1; background: #fff; color: #0284c7;
      border-radius: 7px; padding: 3px 8px; font-size: 11px; font-weight: 700;
      cursor: pointer; white-space: nowrap; line-height: 1.2;
    }
    .ap-copy-btn:hover { background: #e0f2fe; border-color: #7dd3fc; }

    .ap-analytics {
      margin: 0 14px 12px; padding: 12px; border-radius: 14px;
      background: linear-gradient(180deg, #f8fafc 0%, #f1f5f9 100%);
      border: 1px solid #e2e8f0;
    }
    .ap-analytics-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
    .ap-analytics-title { font-size: 12px; font-weight: 800; color: #0f172a; }
    .ap-trend-pill { font-size: 11px; font-weight: 700; padding: 2px 9px; border-radius: 999px; white-space: nowrap; }
    .ap-trend-high { background: #dcfce7; color: #15803d; }
    .ap-trend-mid { background: #dbeafe; color: #1d4ed8; }
    .ap-trend-low { background: #fef3c7; color: #b45309; }
    .ap-trend-neutral { background: #e2e8f0; color: #475569; }
    .ap-bar-track { height: 6px; background: #e2e8f0; border-radius: 999px; overflow: hidden; margin-bottom: 10px; }
    .ap-bar-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, #0284c7, #10b981); }

    .ap-eng-list { display: flex; flex-direction: column; gap: 7px; }
    .ap-eng-row {
      display: flex; align-items: center; justify-content: space-between; gap: 8px;
      background: #fff; border: 1px solid #e2e8f0; border-radius: 11px; padding: 8px 10px;
    }
    .ap-eng-left { display: flex; align-items: center; gap: 8px; min-width: 0; flex: 1; }
    .ap-eng-meta { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
    .ap-eng-stat { font-size: 12.5px; font-weight: 800; color: #0f172a; white-space: nowrap; }
    .ap-eng-sub { font-size: 10.5px; color: #64748b; white-space: nowrap; }
    .ap-avatar-stack { display: flex; align-items: center; flex-shrink: 0; }
    .ap-mini-av {
      width: 24px; height: 24px; border-radius: 999px; object-fit: cover;
      border: 2px solid #fff; margin-left: -7px; background: #e2e8f0;
      box-shadow: 0 1px 3px rgba(15,23,42,0.12);
    }
    .ap-mini-av:first-child { margin-left: 0; }
    .ap-view-link {
      width: auto !important; min-width: auto !important; flex: 0 0 auto !important;
      height: auto !important; margin: 0 !important;
      border: 1px solid #bae6fd; background: #f0f9ff; color: #0284c7;
      font-size: 11px; font-weight: 800; padding: 5px 10px; border-radius: 999px;
      cursor: pointer; white-space: nowrap; line-height: 1.2;
    }
    .ap-view-link:hover { background: #e0f2fe; border-color: #7dd3fc; }

    .ap-status-row {
      padding: 9px 14px; display: flex; justify-content: space-between; align-items: center;
      background: #f8fafc; border-top: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0;
    }
    .ap-pill-ok { background: #059669; color: #fff; font-size: 11.5px; font-weight: 700; padding: 3px 11px; border-radius: 999px; }
    .ap-pill-pending { background: #d97706; color: #fff; font-size: 11.5px; font-weight: 700; padding: 3px 11px; border-radius: 999px; }

    .ap-actions { padding: 11px 14px 14px; display: flex; gap: 7px; flex-wrap: nowrap; margin-top: auto; }
    .ap-btn {
      flex: 1; width: auto !important; min-width: 0; height: 36px; border: none; border-radius: 10px;
      font-size: 12px; font-weight: 700; cursor: pointer; color: #fff; white-space: nowrap; padding: 0 10px;
    }
    .ap-btn-approve { background: #059669; }
    .ap-btn-pending { background: #d97706; }
    .ap-btn-manage { background: #0284c7; }
    .ap-btn-del { background: #dc2626; }
    .ap-btn-muted { background: #e2e8f0; color: #0f172a; }

    .ap-modal-backdrop {
      position: fixed; inset: 0; z-index: 10020; background: rgba(15,23,42,0.62);
      display: flex; align-items: center; justify-content: center; padding: 16px; overflow-y: auto;
    }
    .ap-modal-card {
      width: 100%; max-width: 640px; max-height: 90vh; background: #fff; color: #0f172a;
      border-radius: 18px; border: 1px solid #e2e8f0; box-shadow: 0 24px 60px rgba(15,23,42,0.28);
      display: flex; flex-direction: column; overflow: hidden;
    }
    .ap-modal-head {
      padding: 14px 18px; border-bottom: 1px solid #e2e8f0; display: flex;
      align-items: center; justify-content: space-between;
    }
    .ap-modal-head h4 { margin: 0; font-size: 16px; font-weight: 800; }
    .ap-modal-x {
      width: 32px !important; height: 32px !important; flex: 0 0 32px !important;
      padding: 0 !important; border-radius: 999px; border: 1px solid #e2e8f0;
      background: #f8fafc; color: #0f172a; font-weight: 700; cursor: pointer;
    }
    .ap-modal-body { padding: 16px 18px; overflow-y: auto; }
    .ap-modal-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px; }
    .ap-field { display: flex; flex-direction: column; gap: 5px; font-size: 12px; font-weight: 700; color: #334155; }
    .ap-field input, .ap-field select, .ap-field textarea {
      width: 100%; padding: 9px 11px; border-radius: 10px; border: 1px solid #cbd5e1;
      background: #f8fafc; color: #0f172a; font-size: 13px; font-family: inherit;
    }
    .ap-field input[readonly], .ap-field select:disabled {
      background: #e2e8f0; color: #475569; cursor: not-allowed;
    }
    .ap-modal-foot {
      padding: 12px 18px; border-top: 1px solid #e2e8f0; display: flex;
      justify-content: flex-end; gap: 8px; background: #f8fafc;
    }
    .ap-confirm-text { margin: 0; font-size: 14px; color: #334155; line-height: 1.5; }

    .ap-hist-box { margin-top: 16px; border-top: 1px solid #e2e8f0; padding-top: 14px; }
    .ap-hist-item {
      background: #f8fafc; border: 1px solid #e2e8f0; border-left: 3px solid #0284c7;
      border-radius: 12px; padding: 10px 12px; margin-bottom: 8px;
    }
    .ap-hist-item.approve { border-left-color: #059669; }
    .ap-hist-item.pending { border-left-color: #d97706; }
    .ap-hist-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
    .ap-hist-actor { font-size: 12.5px; font-weight: 800; color: #0f172a; }
    .ap-hist-email { font-size: 11px; color: #64748b; font-weight: 600; }
    .ap-hist-badge {
      font-size: 10.5px; font-weight: 800; padding: 2px 8px; border-radius: 999px;
      background: #e0f2fe; color: #0369a1;
    }
    .ap-hist-badge.approve { background: #dcfce7; color: #15803d; }
    .ap-hist-badge.pending { background: #fef3c7; color: #b45309; }
    .ap-hist-summary { font-size: 12.5px; color: #1e293b; font-weight: 700; margin-top: 5px; line-height: 1.45; }
    .ap-hist-changes { margin-top: 6px; display: flex; flex-direction: column; gap: 4px; }
    .ap-hist-diff {
      font-size: 11.5px; color: #334155; background: #fff; border: 1px solid #e2e8f0;
      border-radius: 8px; padding: 5px 8px; line-height: 1.35;
    }
    .ap-hist-time { font-size: 10.5px; color: #64748b; margin-top: 5px; }

    .ap-user-row {
      display: flex; align-items: center; gap: 10px; padding: 10px 12px;
      background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; margin-bottom: 8px;
    }
    .ap-user-av { width: 42px; height: 42px; border-radius: 999px; object-fit: cover; border: 2px solid #cbd5e1; flex-shrink: 0; background: #e2e8f0; }
    .ap-user-info { flex: 1; min-width: 0; }
    .ap-user-name { font-size: 13.5px; font-weight: 800; color: #0f172a; display: flex; align-items: center; gap: 5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .ap-user-time { font-size: 11px; color: #64748b; margin-top: 2px; }

    .ap-cmt-item { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 12px; padding: 10px 12px; margin-bottom: 9px; }
    .ap-cmt-item.reply { margin-left: 20px; background: #f5f3ff; border-color: #ddd6fe; }
    .ap-cmt-head { display: flex; align-items: center; gap: 8px; margin-bottom: 5px; }
    .ap-cmt-text { font-size: 13px; color: #1e293b; line-height: 1.45; margin-bottom: 7px; }
    .ap-cmt-acts { display: flex; gap: 8px; }
    .ap-mini-btn { width: auto !important; flex: 0 0 auto !important; border: none; border-radius: 7px; padding: 4px 10px; font-size: 11.5px; font-weight: 700; cursor: pointer; color: #fff; }

    .ap-toast-host { position: fixed; top: 18px; right: 18px; z-index: 10080; display: flex; flex-direction: column; gap: 8px; }
    .ap-toast {
      opacity: 0; transform: translateY(-8px); transition: .22s ease;
      padding: 11px 16px; border-radius: 12px; background: #0f172a; color: #fff;
      font-size: 13px; font-weight: 700; box-shadow: 0 12px 28px rgba(15,23,42,0.22);
    }
    .ap-toast.show { opacity: 1; transform: translateY(0); }
    .ap-toast-success { border-left: 4px solid #10b981; }
    .ap-toast-warn { border-left: 4px solid #f59e0b; }
    .ap-toast-error { border-left: 4px solid #ef4444; }
  `;
  document.head.appendChild(style);
}

async function copyText(text, btnEl) {
  const val = String(text || "").trim();
  if (!val) return;
  try {
    await navigator.clipboard.writeText(val);
  } catch (_) {
    const ta = document.createElement("textarea");
    ta.value = val;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }
  showToast("কপি করা হয়েছে");
  if (btnEl) {
    const prev = btnEl.textContent;
    btnEl.textContent = "✓";
    setTimeout(() => { btnEl.textContent = prev; }, 1200);
  }
}

async function getCurrentPostPerms() {
  const uid = auth?.currentUser?.uid || "";
  const PF_KEYS = [
    "pf_status","pf_title","pf_price","pf_discount","pf_cat","pf_name",
    "pf_uid","pf_level","pf_region","pf_phone","pf_banner","pf_video"
  ];
  if (!uid || uid === OWNER_UID) {
    return {
      isOwner: true,
      allView: true, pendingView: true, approvedView: true,
      canApprove: true, canPending: true, canManage: true, canDelete: true,
      fields: Object.fromEntries(PF_KEYS.map((k) => [k, { view: true, edit: true }]))
    };
  }
  const pp = (await safeGet(`admin_plan_permissions/${uid}`)) || {};
  const hasNewPostKeys = pp.posts_all || pp.posts_pending || pp.posts_approved;
  if (!hasNewPostKeys) {
    return {
      isOwner: false,
      allView: true, pendingView: true, approvedView: true,
      canApprove: true, canPending: true, canManage: true, canDelete: true,
      fields: Object.fromEntries(PF_KEYS.map((k) => [k, { view: true, edit: true }]))
    };
  }
  const hasGranularActs =
    pp.post_act_approve !== undefined ||
    pp.post_act_pending !== undefined ||
    pp.post_act_manage !== undefined ||
    pp.post_act_delete !== undefined;

  const fallbackEdit = !!(pp.posts_pending?.edit || pp.posts_approved?.edit || pp.posts_all?.edit);
  const fields = {};
  PF_KEYS.forEach((k) => {
    if (pp[k] !== undefined) {
      fields[k] = { view: !!pp[k]?.view, edit: !!pp[k]?.view && !!pp[k]?.edit };
    } else {
      fields[k] = { view: !hasGranularActs || fallbackEdit, edit: fallbackEdit };
    }
  });

  return {
    isOwner: false,
    allView: !!pp.posts_all?.view,
    pendingView: !!pp.posts_pending?.view,
    approvedView: !!pp.posts_approved?.view,
    canApprove: hasGranularActs ? !!pp.post_act_approve?.view : fallbackEdit,
    canPending: hasGranularActs ? !!pp.post_act_pending?.view : fallbackEdit,
    canManage: hasGranularActs ? !!pp.post_act_manage?.view : fallbackEdit,
    canDelete: hasGranularActs ? !!pp.post_act_delete?.view : fallbackEdit,
    fields
  };
}

function openUsersListPopup(title, entries, usersMap, badgeAssets) {
  const list = Array.isArray(entries) ? entries : [];
  const backdrop = document.createElement("div");
  backdrop.className = "ap-modal-backdrop";
  backdrop.innerHTML = `
    <div class="ap-modal-card" style="max-width:460px;">
      <div class="ap-modal-head">
        <h4>${esc(title)} (${list.length})</h4>
        <button type="button" class="ap-modal-x" data-close="1">✕</button>
      </div>
      <div class="ap-modal-body">
        ${list.length ? list.map((item) => {
          const info = resolveUserInfo(item.uid, usersMap);
          const badgeUrl = resolveBadgeUrl(info.rawBadge, badgeAssets);
          const timeText = formatTime(item.timestamp);
          return `
            <div class="ap-user-row">
              <img class="ap-user-av" src="${esc(info.avatar)}" onerror="this.onerror=null;this.src='${DEFAULT_AVATAR}'" alt="" />
              <div class="ap-user-info">
                <div class="ap-user-name">
                  <span>${esc(info.name)}</span>
                  ${badgeUrl ? `<img class="ap-badge-img" src="${esc(badgeUrl)}" alt="" />` : ""}
                </div>
                ${timeText ? `<div class="ap-user-time">🕒 ${esc(timeText)}</div>` : ""}
              </div>
              <button type="button" class="ap-copy-btn" data-copy-uid="${esc(info.uid)}">কপি</button>
            </div>
          `;
        }).join("") : `<p class="ap-confirm-text" style="text-align:center;">কোনো তথ্য পাওয়া যায় নি।</p>`}
      </div>
      <div class="ap-modal-foot">
        <button type="button" class="ap-btn ap-btn-muted" data-close="1" style="flex:0 0 auto;padding:0 18px;">বন্ধ করুন</button>
      </div>
    </div>
  `;
  const close = () => backdrop.remove();
  backdrop.querySelectorAll("[data-close='1']").forEach((b) => { b.onclick = close; });
  backdrop.addEventListener("click", (e) => { if (e.target === backdrop) close(); });
  backdrop.querySelectorAll("[data-copy-uid]").forEach((btn) => {
    btn.onclick = () => copyText(btn.dataset.copyUid, btn);
  });
  document.body.appendChild(backdrop);
}

function openCommentsPopup(postId, commentsList, usersMap, badgeAssets, canModerateComments, onUpdated) {
  const backdrop = document.createElement("div");
  backdrop.className = "ap-modal-backdrop";

  const renderInner = (items) => {
    backdrop.innerHTML = `
      <div class="ap-modal-card" style="max-width:560px;">
        <div class="ap-modal-head">
          <h4>কমেন্ট লিস্ট (${items.length})</h4>
          <button type="button" class="ap-modal-x" data-close="1">✕</button>
        </div>
        <div class="ap-modal-body">
          ${items.length ? items.map((c) => {
            const info = resolveUserInfo(c.uid, usersMap, c.userName, c.userAvatar);
            const badgeUrl = resolveBadgeUrl(c.userBadge || info.rawBadge, badgeAssets);
            const isReply = Boolean(String(c.replyToName || "").trim());
            const timeText = formatTime(c.timestamp);
            return `
              <div class="ap-cmt-item ${isReply ? "reply" : ""}" data-cid="${esc(c.id)}">
                <div class="ap-cmt-head">
                  <img class="ap-user-av" style="width:32px;height:32px;" src="${esc(info.avatar)}" onerror="this.onerror=null;this.src='${DEFAULT_AVATAR}'" alt="" />
                  <div style="flex:1;min-width:0;">
                    <div class="ap-user-name" style="font-size:12.5px;">
                      <span>${esc(info.name)}</span>
                      ${badgeUrl ? `<img class="ap-badge-img" src="${esc(badgeUrl)}" alt="" />` : ""}
                      ${c.edited ? `<span style="font-size:10px;color:#64748b;">• সম্পাদিত</span>` : ""}
                    </div>
                    ${timeText ? `<div class="ap-user-time">🕒 ${esc(timeText)}</div>` : ""}
                  </div>
                  <button type="button" class="ap-copy-btn" data-copy-uid="${esc(info.uid)}">কপি</button>
                </div>
                ${isReply ? `<div style="font-size:11px;color:#7c3aed;font-weight:700;margin-bottom:3px;">↪ @${esc(c.replyToName)}-এর রিপ্লাই</div>` : ""}
                <div class="ap-cmt-text" data-text-box="${esc(c.id)}">${esc(c.comment)}</div>
                ${canModerateComments ? `
                  <div class="ap-cmt-acts">
                    <button type="button" class="ap-mini-btn" style="background:#0284c7;" data-edit-cmt="${esc(c.id)}">এডিট</button>
                    <button type="button" class="ap-mini-btn" style="background:#dc2626;" data-del-cmt="${esc(c.id)}">ডিলিট</button>
                  </div>
                ` : ""}
              </div>
            `;
          }).join("") : `<p class="ap-confirm-text" style="text-align:center;">এই পোস্টে কোনো কমেন্ট নেই।</p>`}
        </div>
        <div class="ap-modal-foot">
          <button type="button" class="ap-btn ap-btn-muted" data-close="1" style="flex:0 0 auto;padding:0 18px;">বন্ধ করুন</button>
        </div>
      </div>
    `;

    backdrop.querySelectorAll("[data-close='1']").forEach((b) => { b.onclick = () => backdrop.remove(); });
    backdrop.querySelectorAll("[data-copy-uid]").forEach((btn) => {
      btn.onclick = () => copyText(btn.dataset.copyUid, btn);
    });

    if (canModerateComments) {
      backdrop.querySelectorAll("[data-edit-cmt]").forEach((btn) => {
        btn.onclick = () => {
          const cid = btn.dataset.editCmt;
          const target = items.find((x) => String(x.id) === String(cid));
          if (!target) return;
          const boxEl = backdrop.querySelector(`[data-text-box="${CSS.escape(cid)}"]`);
          if (!boxEl) return;
          boxEl.innerHTML = `
            <div class="ap-field">
              <textarea rows="2" id="editCmtInput_${esc(cid)}">${esc(target.comment)}</textarea>
              <div style="display:flex;gap:6px;margin-top:4px;">
                <button type="button" class="ap-mini-btn" style="background:#059669;" data-save-cmt="${esc(cid)}">সেভ</button>
                <button type="button" class="ap-mini-btn" style="background:#64748b;" data-cancel-cmt="1">বাতিল</button>
              </div>
            </div>
          `;
          boxEl.querySelector("[data-cancel-cmt]").onclick = () => renderInner(items);
          boxEl.querySelector("[data-save-cmt]").onclick = async () => {
            const nextText = boxEl.querySelector(`#editCmtInput_${CSS.escape(cid)}`).value.trim();
            if (!nextText) return showToast("কমেন্ট খালি রাখা যাবে না", "warn");
            const path = target._source === "legacy"
              ? `post_comments/${postId}/${cid}`
              : `Nxuri_Publish/${postId}/comments/${cid}`;
            await dbUpdate(path, { comment: nextText, edited: true });
            await logAdminAction("comment_edit", `${postId}/${cid}`);
            target.comment = nextText;
            target.edited = true;
            showToast("কমেন্ট আপডেট করা হয়েছে");
            renderInner(items);
            if (onUpdated) onUpdated();
          };
        };
      });

      backdrop.querySelectorAll("[data-del-cmt]").forEach((btn) => {
        btn.onclick = async () => {
          const cid = btn.dataset.delCmt;
          const ok = await openConfirmModal({
            title: "কমেন্ট ডিলিট",
            message: "আপনি কি নিশ্চিতভাবে এই কমেন্টটি ডিলিট করতে চান?",
            confirmText: "ডিলিট করুন",
            danger: true
          });
          if (!ok) return;
          await Promise.all([
            dbRemove(`Nxuri_Publish/${postId}/comments/${cid}`).catch(() => {}),
            dbRemove(`post_comments/${postId}/${cid}`).catch(() => {})
          ]);
          await logAdminAction("comment_delete", `${postId}/${cid}`);
          const nextItems = items.filter((x) => String(x.id) !== String(cid));
          items = nextItems;
          showToast("কমেন্ট ডিলিট করা সফল হয়েছে", "error");
          renderInner(nextItems);
          if (onUpdated) onUpdated();
        };
      });
    }
  };

  backdrop.addEventListener("click", (e) => { if (e.target === backdrop) backdrop.remove(); });
  renderInner([...commentsList]);
  document.body.appendChild(backdrop);
}

function renderHistoryList(history) {
  if (!history.length) {
    return `<div class="ap-hist-item">কোনো আপডেট হিস্টোরি নেই</div>`;
  }
  return history.slice().reverse().slice(0, 10).map((h) => {
    const approved = isApprovedStatus(h.status);
    const toneClass = h.actionType === "approve" ? "approve" : h.actionType === "pending" ? "pending" : approved ? "approve" : "";
    const actorName = h.byName || "Admin";
    const actorEmail = h.byEmail || "";
    const badgeText = h.actionType === "approve" ? "Approved" : h.actionType === "pending" ? "Pending" : "Updated";
    const changes = Array.isArray(h.changes) ? h.changes : [];

    return `
      <div class="ap-hist-item ${toneClass}">
        <div class="ap-hist-top">
          <div>
            <span class="ap-hist-actor">${esc(actorName)}</span>
            ${actorEmail ? `<span class="ap-hist-email"> • ${esc(actorEmail)}</span>` : ""}
          </div>
          <span class="ap-hist-badge ${toneClass}">${esc(badgeText)}</span>
        </div>
        <div class="ap-hist-summary">${esc(h.note || "পোস্ট আপডেট করা হয়েছে")}</div>
        ${changes.length ? `
          <div class="ap-hist-changes">
            ${changes.map((c) => `
              <div class="ap-hist-diff">
                <b>${esc(c.label)}:</b> ${esc(c.from || "-")} → <b>${esc(c.to || "-")}</b>
              </div>
            `).join("")}
          </div>
        ` : ""}
        <div class="ap-hist-time">🕒 ${esc(formatHistoryDate(h.at || h.timestamp))}</div>
      </div>
    `;
  }).join("");
}

function openManagePopup(id, p, perms, onSave) {
  const f = perms.fields || {};
  const canV = (k) => perms.isOwner || !!f[k]?.view;
  const canE = (k) => perms.isOwner || (!!f[k]?.view && !!f[k]?.edit);

  const history = Array.isArray(p.history) ? p.history : [];
  const approved = isApprovedStatus(p?.Nxuri_Status ?? p?.status);
  const currentCat = String(p.Nxuri_Gm_Catagory || "ফ্রী ফায়ার").trim();
  const hasAnyEditableField = Object.values(f).some((x) => x?.view && x?.edit) || perms.isOwner;

  const fieldHtml = [];

  if (canV("pf_status")) {
    fieldHtml.push(`
      <label class="ap-field">স্ট্যাটাস
        <select id="pmStatus" ${canE("pf_status") ? "" : "disabled"}>
          <option value="true">Approved</option>
          <option value="Pending">Pending</option>
        </select>
      </label>
    `);
  }
  if (canV("pf_title")) {
    fieldHtml.push(`
      <label class="ap-field">টাইটেল
        <input id="pmTitle" value="${esc(p.Nxuri_Id_Title || p.title || "")}" ${canE("pf_title") ? "" : "readonly"} />
      </label>
    `);
  }
  if (canV("pf_price")) {
    fieldHtml.push(`
      <label class="ap-field">বিক্রয় মূল্য (৳)
        <input id="pmPrice" value="${esc(p.Nxuri_Gm_Price || "")}" ${canE("pf_price") ? "" : "readonly"} />
      </label>
    `);
  }
  if (canV("pf_discount")) {
    fieldHtml.push(`
      <label class="ap-field">ডিসকাউন্ট (৳)
        <input id="pmDiscount" value="${esc(p.Nxuri_Discount || "0")}" ${canE("pf_discount") ? "" : "readonly"} />
      </label>
    `);
  }
  if (canV("pf_cat")) {
    fieldHtml.push(`
      <label class="ap-field">গেম নাম
        <select id="pmCat" ${canE("pf_cat") ? "" : "disabled"}>
          <option value="ফ্রী ফায়ার">ফ্রী ফায়ার</option>
          <option value="পাবজি">পাবজি</option>
        </select>
      </label>
    `);
  }
  if (canV("pf_name")) {
    fieldHtml.push(`
      <label class="ap-field">আইডি নাম
        <input id="pmGmName" value="${esc(p.Nxuri_Gm_Name || "")}" ${canE("pf_name") ? "" : "readonly"} />
      </label>
    `);
  }
  if (canV("pf_uid")) {
    fieldHtml.push(`
      <label class="ap-field">আইডি কোড (UID)
        <input id="pmGmUid" value="${esc(p.Nxuri_Gm_Uid || "")}" ${canE("pf_uid") ? "" : "readonly"} />
      </label>
    `);
  }
  if (canV("pf_level")) {
    fieldHtml.push(`
      <label class="ap-field">লেভেল
        <input id="pmLevel" value="${esc(p.Nxuri_Gm_Level || "")}" ${canE("pf_level") ? "" : "readonly"} />
      </label>
    `);
  }
  if (canV("pf_region")) {
    fieldHtml.push(`
      <label class="ap-field">অঞ্চল
        <select id="pmRegion" ${canE("pf_region") ? "" : "disabled"}>
          <option value="বাংলাদেশ">বাংলাদেশ</option>
        </select>
      </label>
    `);
  }
  if (canV("pf_phone")) {
    fieldHtml.push(`
      <label class="ap-field">ফোন নাম্বার
        <input id="pmPhone" value="${esc(p.Nxuri_Gm_phone || "")}" ${canE("pf_phone") ? "" : "readonly"} />
      </label>
    `);
  }
  if (canV("pf_banner")) {
    fieldHtml.push(`
      <label class="ap-field">ব্যানার লিংক
        <input id="pmImg" value="${esc(p.Nxuri_Banner || p.image || "")}" ${canE("pf_banner") ? "" : "readonly"} />
      </label>
    `);
  }
  if (canV("pf_video")) {
    fieldHtml.push(`
      <label class="ap-field">ভিডিও লিংক
        <input id="pmVideo" value="${esc(p.Nxuri_Gm_Video || "")}" ${canE("pf_video") ? "" : "readonly"} />
      </label>
    `);
  }

  const backdrop = document.createElement("div");
  backdrop.className = "ap-modal-backdrop";
  backdrop.innerHTML = `
    <div class="ap-modal-card">
      <div class="ap-modal-head">
        <h4>পোস্ট ম্যানেজ ও এডিট</h4>
        <button type="button" class="ap-modal-x" id="pmCloseX">✕</button>
      </div>
      <div class="ap-modal-body">
        ${fieldHtml.length ? `<div class="ap-modal-grid">${fieldHtml.join("")}</div>` : `<p class="ap-confirm-text" style="text-align:center;">আপনার জন্য কোনো ফিল্ড দেখার অনুমতি নেই।</p>`}
        <div class="ap-hist-box">
          <div class="ap-label" style="margin-bottom:8px;">আপডেট হিস্টোরি (অ্যাক্টিভিটি লগ)</div>
          ${renderHistoryList(history)}
        </div>
      </div>
      <div class="ap-modal-foot">
        <button type="button" class="ap-btn ap-btn-muted" id="pmCancel" style="flex:0 0 auto;padding:0 16px;">বন্ধ করুন</button>
        ${hasAnyEditableField ? `<button type="button" class="ap-btn ap-btn-approve" id="pmSave" style="flex:0 0 auto;padding:0 18px;">পরিবর্তন সেভ করুন</button>` : ""}
      </div>
    </div>
  `;

  const stEl = backdrop.querySelector("#pmStatus");
  if (stEl) stEl.value = approved ? "true" : "Pending";
  const catEl = backdrop.querySelector("#pmCat");
  if (catEl) catEl.value = currentCat === "পাবজি" ? "পাবজি" : "ফ্রী ফায়ার";
  const regEl = backdrop.querySelector("#pmRegion");
  if (regEl) regEl.value = "বাংলাদেশ";

  const close = () => backdrop.remove();
  backdrop.querySelector("#pmCloseX").onclick = close;
  backdrop.querySelector("#pmCancel").onclick = close;
  backdrop.addEventListener("click", (e) => { if (e.target === backdrop) close(); });

  const saveBtn = backdrop.querySelector("#pmSave");
  if (saveBtn) {
    saveBtn.onclick = async () => {
      const updates = { updatedAt: Date.now() };
      const changes = [];
      let nextStatus = approved ? "true" : "Pending";

      const track = (key, label, oldVal, newVal, dbFields) => {
        const prev = String(oldVal ?? "").trim();
        const next = String(newVal ?? "").trim();
        if (prev !== next) {
          changes.push({ key, label, from: prev || "-", to: next || "-" });
          dbFields.forEach((fName) => { updates[fName] = next; });
        }
      };

      if (canE("pf_status") && stEl) {
        nextStatus = stEl.value;
        const prevApproved = approved ? "Approved" : "Pending";
        const nextApproved = nextStatus === "true" ? "Approved" : "Pending";
        if (prevApproved !== nextApproved) {
          changes.push({ key: "status", label: "স্ট্যাটাস", from: prevApproved, to: nextApproved });
          updates.Nxuri_Status = nextStatus;
          updates.status = nextStatus === "true" ? "approved" : "pending";
        }
      }
      if (canE("pf_title")) {
        track("title", "টাইটেল", p.Nxuri_Id_Title || p.title || "", backdrop.querySelector("#pmTitle").value, ["Nxuri_Id_Title"]);
      }
      if (canE("pf_price")) {
        track("price", "বিক্রয় মূল্য", p.Nxuri_Gm_Price || "", backdrop.querySelector("#pmPrice").value, ["Nxuri_Gm_Price"]);
      }
      if (canE("pf_discount")) {
        track("discount", "ডিসকাউন্ট", p.Nxuri_Discount || "0", backdrop.querySelector("#pmDiscount").value, ["Nxuri_Discount"]);
      }
      if (canE("pf_cat") && catEl) {
        track("category", "গেম নাম", p.Nxuri_Gm_Catagory || "", catEl.value, ["Nxuri_Gm_Catagory", "Nxuri_Cat"]);
      }
      if (canE("pf_name")) {
        track("gm_name", "আইডি নাম", p.Nxuri_Gm_Name || "", backdrop.querySelector("#pmGmName").value, ["Nxuri_Gm_Name"]);
      }
      if (canE("pf_uid")) {
        track("gm_uid", "আইডি কোড (UID)", p.Nxuri_Gm_Uid || "", backdrop.querySelector("#pmGmUid").value, ["Nxuri_Gm_Uid"]);
      }
      if (canE("pf_level")) {
        track("level", "লেভেল", p.Nxuri_Gm_Level || "", backdrop.querySelector("#pmLevel").value, ["Nxuri_Gm_Level"]);
      }
      if (canE("pf_region") && regEl) {
        track("region", "অঞ্চল", p.Nxuri_Gm_region || "", regEl.value, ["Nxuri_Gm_region"]);
      }
      if (canE("pf_phone")) {
        track("phone", "ফোন নাম্বার", p.Nxuri_Gm_phone || "", backdrop.querySelector("#pmPhone").value, ["Nxuri_Gm_phone"]);
      }
      if (canE("pf_banner")) {
        track("banner", "ব্যানার লিংক", p.Nxuri_Banner || p.image || "", backdrop.querySelector("#pmImg").value, ["Nxuri_Banner"]);
      }
      if (canE("pf_video")) {
        track("video", "ভিডিও লিংক", p.Nxuri_Gm_Video || "", backdrop.querySelector("#pmVideo").value, ["Nxuri_Gm_Video"]);
      }

      if (!changes.length) {
        showToast("কোনো পরিবর্তন করা হয়নি", "warn");
        return;
      }

      const actor = await resolveActorInfo();
      const labelsList = changes.map((c) => c.label).join(", ");
      const entry = buildHistoryEntry({
        status: nextStatus,
        actionType: "edit",
        summary: `${actor.name} (${actor.email}) পোস্টটির ${labelsList} পরিবর্তন করেছেন`,
        changes,
        actor
      });

      updates.history = [...history, entry];

      await dbUpdate(`Nxuri_Publish/${id}`, updates);
      await logAdminAction("post_update", id, {
        status: nextStatus,
        byName: actor.name,
        byEmail: actor.email,
        changes
      });
      close();
      showToast("পোস্টের তথ্য পরিবর্তন করা হয়েছে");
      if (onSave) onSave();
    };
  }

  document.body.appendChild(backdrop);
}

function renderMiniAvatars(uids, usersMap) {
  const lastThree = (Array.isArray(uids) ? uids : []).slice(-3).reverse();
  if (!lastThree.length) {
    return `<span class="ap-avatar-stack"><img class="ap-mini-av" src="${DEFAULT_AVATAR}" alt="" /></span>`;
  }
  return `
    <span class="ap-avatar-stack">
      ${lastThree.map((uId) => {
        const info = resolveUserInfo(uId, usersMap);
        return `<img class="ap-mini-av" src="${esc(info.avatar)}" onerror="this.onerror=null;this.src='${DEFAULT_AVATAR}'" alt="" title="${esc(info.name)}" />`;
      }).join("")}
    </span>
  `;
}

let activeFilter = "all";
let activeSearch = "";

export async function initPosts() {
  injectPostStyles();
  const box = document.getElementById("postsBox");
  const editor = document.getElementById("postEditor");
  if (!box) return;
  if (editor) editor.classList.add("hidden");

  const [postsRaw, usersRaw, badgeRaw, likesAllRaw, viewsAllRaw, legacyCommentsAllRaw, perms] = await Promise.all([
    safeGet("Nxuri_Publish"),
    safeGet("ibasu customer app"),
    safeGet("Verified_Badge_73"),
    safeGet("post_likes"),
    safeGet("post_views"),
    safeGet("post_comments"),
    getCurrentPostPerms()
  ]);

  const vBadgeNode = badgeRaw?.["V Badge"] || badgeRaw?.V_Badge || badgeRaw || {};
  const badgeAssets = {
    blue: String(vBadgeNode.blue || vBadgeNode.Blue || "").trim(),
    red: String(vBadgeNode.red || vBadgeNode.Red || "").trim(),
    green: String(vBadgeNode.green || vBadgeNode.Green || "").trim()
  };

  const posts = postsRaw || {};
  const users = usersRaw || {};
  const likesAll = likesAllRaw || {};
  const viewsAll = viewsAllRaw || {};
  const legacyCommentsAll = legacyCommentsAllRaw || {};
  const entries = Object.entries(posts).reverse();

  if (activeFilter === "all" && !perms.allView) {
    if (perms.pendingView) activeFilter = "pending";
    else if (perms.approvedView) activeFilter = "approved";
  }

  const allCount = entries.length;
  const approvedCount = entries.filter(([, p]) => isApprovedStatus(p?.Nxuri_Status ?? p?.status)).length;
  const pendingCount = allCount - approvedCount;

  const q = activeSearch.trim().toLowerCase();

  const filteredEntries = entries.filter(([, p]) => {
    const approved = isApprovedStatus(p?.Nxuri_Status ?? p?.status);
    const tabOk =
      activeFilter === "pending"
        ? perms.pendingView && !approved
        : activeFilter === "approved"
        ? perms.approvedView && approved
        : perms.allView || (approved ? perms.approvedView : perms.pendingView);

    if (!tabOk) return false;
    if (!q) return true;

    const sellerUid = String(p?.Uid || p?.uid || "").trim();
    const gmUid = String(p?.Nxuri_Gm_Uid || "").trim().toLowerCase();
    const phone = String(p?.Nxuri_Gm_phone || users[sellerUid]?.["Number"] || "").trim().toLowerCase();
    return gmUid.includes(q) || phone.includes(q);
  });

  const toolbarHtml = `
    <div class="ap-toolbar">
      <div class="ap-filter-bar">
        ${perms.allView ? `<button type="button" class="ap-tab ${activeFilter === "all" ? "active" : ""}" data-ap-tab="all">All (${allCount})</button>` : ""}
        ${perms.pendingView ? `<button type="button" class="ap-tab ${activeFilter === "pending" ? "active" : ""}" data-ap-tab="pending">Pending (${pendingCount})</button>` : ""}
        ${perms.approvedView ? `<button type="button" class="ap-tab ${activeFilter === "approved" ? "active" : ""}" data-ap-tab="approved">Approved (${approvedCount})</button>` : ""}
      </div>

      <div class="ap-search-wrap">
        <span class="ap-search-icon">🔍</span>
        <input
          type="text"
          id="apSearchInput"
          class="ap-search-input"
          placeholder="আইডি কোড (UID) বা ফোন নাম্বার দিয়ে খুঁজুন..."
          value="${esc(activeSearch)}"
        />
        ${activeSearch ? `<button type="button" id="apSearchClear" class="ap-search-clear" title="মুছুন">✕</button>` : ""}
      </div>
    </div>
  `;

  const cardsHtml = filteredEntries.length ? filteredEntries.map(([id, p]) => {
    const sellerUid = String(p?.Uid || p?.uid || "").trim();
    const sellerInfo = resolveUserInfo(sellerUid, users, p?.Nxuri_User_Name, p?.Nxuri_Profile_User);
    const badgeUrl = resolveBadgeUrl(sellerInfo.rawBadge, badgeAssets);

    const banner = p?.Nxuri_Banner || p?.image || p?.Image || p?.img || p?.photo || "";
    const videoUrl = String(p?.Nxuri_Gm_Video || "").trim();
    const title = p?.Nxuri_Id_Title || p?.title || p?.Title || id;
    const category = p?.Nxuri_Gm_Catagory || "-";
    const gmName = p?.Nxuri_Gm_Name || "-";
    const gmUid = String(p?.Nxuri_Gm_Uid || "").trim();
    const phone = String(p?.Nxuri_Gm_phone || users[sellerUid]?.["Number"] || "").trim();
    const region = p?.Nxuri_Gm_region || "-";
    const level = p?.Nxuri_Gm_Level || "0";
    const postTime = p?.["Post Time"] || (p?.updatedAt ? new Date(p.updatedAt).toLocaleString() : "-");

    const rawPrice = Number(p?.Nxuri_Gm_Price || 0) || 0;
    const rawDisc = Math.max(0, Math.min(rawPrice, Number(p?.Nxuri_Discount || 0) || 0));
    const finalPrice = Math.max(0, Math.floor(rawPrice - rawDisc));

    const likeEntries = extractUserEntries(likesAll[id]);
    const viewEntries = extractUserEntries(viewsAll[id]?.users);
    const commentsList = extractCommentsList(p, legacyCommentsAll[id]);

    const likeUids = likeEntries.map((x) => x.uid);
    const viewUids = viewEntries.map((x) => x.uid);
    const commentUids = commentsList.map((c) => c.uid).filter(Boolean);

    const viewCount = Math.max(Number(p?.view || 0) || 0, viewUids.length);
    const likeCount = Math.max(Number(p?.like || 0) || 0, likeUids.length);
    const cmtCount = commentsList.length;
    const eng = getEngagementMeta(viewCount, likeCount, cmtCount);

    const approved = isApprovedStatus(p?.Nxuri_Status ?? p?.status);
    const showApproveBtn = perms.canApprove && !approved;
    const showPendingBtn = perms.canPending && approved;
    const showManageBtn = perms.canManage;
    const showDeleteBtn = perms.isOwner || perms.canDelete;
    const hasAnyAction = showApproveBtn || showPendingBtn || showManageBtn || showDeleteBtn;

    return `
      <div class="ap-card">
        <div class="ap-header">
          <img class="ap-avatar" src="${esc(sellerInfo.avatar)}" onerror="this.onerror=null;this.src='${DEFAULT_AVATAR}'" alt="" />
          <div class="ap-meta">
            <div class="ap-name-row">
              <span>${esc(sellerInfo.name)}</span>
              ${badgeUrl ? `<img class="ap-badge-img" src="${esc(badgeUrl)}" alt="" />` : ""}
            </div>
            <div class="ap-date">📅 ${esc(postTime)}</div>
          </div>
        </div>

        ${banner ? `<div class="ap-banner-wrap"><img class="ap-banner" src="${esc(banner)}" alt="" /></div>` : ""}

        ${videoUrl ? `
          <div class="ap-video-wrap">
            <button type="button" class="ap-video-btn" data-p-video="${esc(videoUrl)}">ভিডিও দেখুন</button>
          </div>
        ` : ""}

        <div class="ap-title">${esc(title)}</div>

        <div class="ap-info-grid">
          <div class="ap-info-cell">
            <div class="ap-label">গেম নাম</div>
            <div class="ap-val">${esc(category)}</div>
          </div>
          <div class="ap-info-cell">
            <div class="ap-label">আইডি নাম</div>
            <div class="ap-val">${esc(gmName)}</div>
          </div>
          <div class="ap-info-cell">
            <div class="ap-label">বিক্রয় মূল্য</div>
            <div class="ap-val">
              <span class="ap-price">৳${finalPrice}</span>
              ${rawDisc > 0 ? `<span class="ap-price-old">৳${Math.floor(rawPrice)}</span>` : ""}
            </div>
          </div>
          <div class="ap-info-cell">
            <div class="ap-label">আইডি কোড (UID)</div>
            <div class="ap-copy-line">
              <span class="ap-copy-val" style="color:#0284c7;">${esc(gmUid || "-")}</span>
              ${gmUid ? `<button type="button" class="ap-copy-btn" data-copy="${esc(gmUid)}">কপি</button>` : ""}
            </div>
          </div>
          <div class="ap-info-cell">
            <div class="ap-label">অঞ্চল / লেভেল</div>
            <div class="ap-val">${esc(region)} • <span class="ap-level">${esc(level)}+</span></div>
          </div>
          <div class="ap-info-cell">
            <div class="ap-label">ফোন নাম্বার</div>
            <div class="ap-copy-line">
              <span class="ap-copy-val">${esc(phone || "-")}</span>
              ${phone ? `<button type="button" class="ap-copy-btn" data-copy="${esc(phone)}">কপি</button>` : ""}
            </div>
          </div>
        </div>

        <div class="ap-analytics">
          <div class="ap-analytics-top">
            <span class="ap-analytics-title">📈 এনালিটিক্স ও এঙ্গেজমেন্ট</span>
            <span class="ap-trend-pill ap-trend-${eng.tone}">${eng.label}</span>
          </div>
          <div class="ap-bar-track">
            <div class="ap-bar-fill" style="width:${eng.pct}%;"></div>
          </div>

          <div class="ap-eng-list">
            <div class="ap-eng-row">
              <div class="ap-eng-left">
                ${renderMiniAvatars(viewUids, users)}
                <div class="ap-eng-meta">
                  <span class="ap-eng-stat">👁️ ${formatCompact(viewCount)} টি ভিউ</span>
                  <span class="ap-eng-sub">${viewUids.length ? `মোট ${viewUids.length} জন দেখেছেন` : "এখনো কেউ দেখেনি"}</span>
                </div>
              </div>
              <button type="button" class="ap-view-link" data-open-views="${esc(id)}">আরও দেখুন →</button>
            </div>

            <div class="ap-eng-row">
              <div class="ap-eng-left">
                ${renderMiniAvatars(likeUids, users)}
                <div class="ap-eng-meta">
                  <span class="ap-eng-stat">❤️ ${formatCompact(likeCount)} টি লাইক</span>
                  <span class="ap-eng-sub">${likeUids.length ? `মোট ${likeUids.length} জন লাইক দিয়েছেন` : "এখনো কোনো লাইক নেই"}</span>
                </div>
              </div>
              <button type="button" class="ap-view-link" data-open-likes="${esc(id)}">আরও দেখুন →</button>
            </div>

            <div class="ap-eng-row">
              <div class="ap-eng-left">
                ${renderMiniAvatars(commentUids, users)}
                <div class="ap-eng-meta">
                  <span class="ap-eng-stat">💬 ${formatCompact(cmtCount)} টি কমেন্ট</span>
                  <span class="ap-eng-sub">${cmtCount ? `মোট ${cmtCount} টি মতামত` : "এখনো কোনো কমেন্ট নেই"}</span>
                </div>
              </div>
              <button type="button" class="ap-view-link" data-open-cmts="${esc(id)}">আরও দেখুন →</button>
            </div>
          </div>
        </div>

        <div class="ap-status-row">
          <span class="ap-label" style="font-size:12px;color:#334155;">স্ট্যাটাস</span>
          ${approved
            ? `<span class="ap-pill-ok">Approved</span>`
            : `<span class="ap-pill-pending">Pending</span>`}
        </div>

        ${hasAnyAction ? `
          <div class="ap-actions">
            ${showApproveBtn ? `<button type="button" class="ap-btn ap-btn-approve" data-p-approve="${esc(id)}">Approve</button>` : ""}
            ${showPendingBtn ? `<button type="button" class="ap-btn ap-btn-pending" data-p-pending="${esc(id)}">Pending</button>` : ""}
            ${showManageBtn ? `<button type="button" class="ap-btn ap-btn-manage" data-p-edit="${esc(id)}">Manage</button>` : ""}
            ${showDeleteBtn ? `<button type="button" class="ap-btn ap-btn-del" data-p-del="${esc(id)}">Delete</button>` : ""}
          </div>
        ` : ""}
      </div>
    `;
  }).join("") : `<div class="msg">${q ? `"${esc(activeSearch)}" দিয়ে কোনো পোস্ট পাওয়া যায়নি।` : "এই ক্যাটাগরিতে কোনো পোস্ট নেই।"}</div>`;

  box.innerHTML = toolbarHtml + `<div class="ap-grid">${cardsHtml}</div>`;

  const searchInput = document.getElementById("apSearchInput");
  if (searchInput) {
    searchInput.addEventListener("input", () => {
      activeSearch = searchInput.value;
      const pos = searchInput.selectionStart;
      initPosts().then(() => {
        const nextInput = document.getElementById("apSearchInput");
        if (nextInput) {
          nextInput.focus();
          try { nextInput.setSelectionRange(pos, pos); } catch (_) {}
        }
      });
    });
  }
  const clearBtn = document.getElementById("apSearchClear");
  if (clearBtn) {
    clearBtn.onclick = () => {
      activeSearch = "";
      initPosts();
    };
  }

  box.querySelectorAll("[data-ap-tab]").forEach((btn) => {
    btn.onclick = () => {
      activeFilter = btn.dataset.apTab;
      initPosts();
    };
  });

  box.querySelectorAll("[data-p-video]").forEach((btn) => {
    btn.onclick = () => window.open(btn.dataset.pVideo, "_blank", "noopener");
  });

  box.querySelectorAll("[data-copy]").forEach((btn) => {
    btn.onclick = () => copyText(btn.dataset.copy, btn);
  });

  box.querySelectorAll("[data-open-views]").forEach((btn) => {
    btn.onclick = () => {
      const id = btn.dataset.openViews;
      openUsersListPopup("যারা এই পোস্ট দেখেছেন", extractUserEntries(viewsAll[id]?.users), users, badgeAssets);
    };
  });

  box.querySelectorAll("[data-open-likes]").forEach((btn) => {
    btn.onclick = () => {
      const id = btn.dataset.openLikes;
      openUsersListPopup("যারা লাইক করেছেন", extractUserEntries(likesAll[id]), users, badgeAssets);
    };
  });

  box.querySelectorAll("[data-open-cmts]").forEach((btn) => {
    btn.onclick = () => {
      const id = btn.dataset.openCmts;
      const list = extractCommentsList(posts[id], legacyCommentsAll[id]);
      openCommentsPopup(id, list, users, badgeAssets, perms.isOwner || perms.canDelete || perms.canManage, () => initPosts());
    };
  });

  box.querySelectorAll("[data-p-approve]").forEach((btn) => {
    btn.onclick = async () => {
      const id = btn.dataset.pApprove;
      const p = posts[id] || {};
      const history = Array.isArray(p.history) ? p.history : [];
      const actor = await resolveActorInfo();
      const entry = buildHistoryEntry({
        status: "true",
        actionType: "approve",
        summary: `${actor.name} (${actor.email}) পোস্টটি Approve করেছেন`,
        actor
      });
      await dbUpdate(`Nxuri_Publish/${id}`, {
        Nxuri_Status: "true",
        status: "approved",
        history: [...history, entry],
        updatedAt: Date.now()
      });
      await logAdminAction("post_approve", id, { byName: actor.name, byEmail: actor.email });
      showToast("পোস্ট অ্যাপ্রুভ হয়েছে");
      initPosts();
    };
  });

  box.querySelectorAll("[data-p-pending]").forEach((btn) => {
    btn.onclick = async () => {
      const id = btn.dataset.pPending;
      const p = posts[id] || {};
      const history = Array.isArray(p.history) ? p.history : [];
      const actor = await resolveActorInfo();
      const entry = buildHistoryEntry({
        status: "Pending",
        actionType: "pending",
        summary: `${actor.name} (${actor.email}) পোস্টটি Pending করেছেন`,
        actor
      });
      await dbUpdate(`Nxuri_Publish/${id}`, {
        Nxuri_Status: "Pending",
        status: "pending",
        history: [...history, entry],
        updatedAt: Date.now()
      });
      await logAdminAction("post_pending", id, { byName: actor.name, byEmail: actor.email });
      showToast("পোস্ট পেন্ডিং হয়েছে", "warn");
      initPosts();
    };
  });

  box.querySelectorAll("[data-p-del]").forEach((btn) => {
    btn.onclick = async () => {
      const id = btn.dataset.pDel;
      const ok = await openConfirmModal({
        title: "পোস্ট ডিলিট",
        message: "আপনি কি নিশ্চিতভাবে এই পোস্টটি ডিলিট করতে চান?",
        confirmText: "ডিলিট করুন",
        danger: true
      });
      if (!ok) return;
      const actor = await resolveActorInfo();
      await Promise.all([
        dbRemove(`Nxuri_Publish/${id}`),
        dbRemove(`post_likes/${id}`).catch(() => {}),
        dbRemove(`post_views/${id}`).catch(() => {}),
        dbRemove(`post_comments/${id}`).catch(() => {})
      ]);
      await logAdminAction("post_delete", id, { byName: actor.name, byEmail: actor.email });
      showToast("পোস্ট ডিলিট করা সফল হয়েছে", "error");
      initPosts();
    };
  });

  box.querySelectorAll("[data-p-edit]").forEach((btn) => {
    btn.onclick = () => {
      const id = btn.dataset.pEdit;
      const p = posts[id] || {};
      openManagePopup(id, p, perms, () => initPosts());
    };
  });
}

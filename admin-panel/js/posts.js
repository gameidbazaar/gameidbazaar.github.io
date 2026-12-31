import { OWNER_UID, auth, safeGet, dbUpdate, dbRemove, logAdminAction } from "./firebase-init.js";

const DEFAULT_AVATAR = "./assets/profile_user.png";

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

function getEngagementMeta(views, likes, comments) {
  const v = Math.max(0, Number(views) || 0);
  const totalEng = Math.max(0, Number(likes) || 0) + Math.max(0, Number(comments) || 0);
  if (v === 0 && totalEng === 0) {
    return { pct: 6, label: "নতুন পোস্ট", tone: "neutral" };
  }
  const base = Math.max(v, 1);
  const ratio = (totalEng / base) * 100;
  const pct = Math.min(100, Math.max(12, Math.round(ratio * 2.2 + Math.min(v / 50, 35))));
  if (ratio >= 15 || v >= 500) return { pct, label: "উচ্চ বৃদ্ধি (+)", tone: "high" };
  if (ratio >= 5 || v >= 100) return { pct, label: "স্থিতিশীল (+)", tone: "mid" };
  return { pct, label: "ধীর গতি", tone: "low" };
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
  if (document.getElementById("admin-post-styles")) return;
  const style = document.createElement("style");
  style.id = "admin-post-styles";
  style.textContent = `
    .ap-filter-bar { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 16px; }
    .ap-tab {
      padding: 8px 16px; border-radius: 999px; border: 1px solid #cbd5e1;
      background: #f8fafc; color: #334155; font-size: 13px; font-weight: 700; cursor: pointer;
    }
    .ap-tab.active { background: #0f172a; border-color: #0f172a; color: #fff; }
    .ap-grid {
      display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 18px;
    }
    .ap-card {
      background: #fff; border: 1px solid #e2e8f0; border-radius: 18px; overflow: hidden;
      box-shadow: 0 8px 24px rgba(15,23,42,0.06); color: #0f172a; display: flex; flex-direction: column;
    }
    .ap-header { padding: 12px 14px; display: flex; align-items: center; gap: 10px; border-bottom: 1px solid #f1f5f9; }
    .ap-avatar { width: 42px; height: 42px; border-radius: 999px; object-fit: cover; border: 2px solid #0284c7; background: #f8fafc; flex-shrink: 0; }
    .ap-meta { flex: 1; min-width: 0; }
    .ap-name-row { display: flex; align-items: center; gap: 5px; font-size: 14px; font-weight: 700; color: #0f172a; flex-wrap: wrap; }
    .ap-badge-img { width: 16px; height: 16px; object-fit: contain; border-radius: 999px; }
    .ap-date { font-size: 11.5px; color: #64748b; margin-top: 2px; }
    .ap-banner-wrap { width: 100%; background: #0f172a; display: flex; justify-content: center; overflow: hidden; }
    .ap-banner { width: 100%; aspect-ratio: 16 / 9; max-height: 205px; object-fit: contain; display: block; }
    .ap-video-wrap { padding: 10px 14px 2px; }
    .ap-video-btn {
      width: 100%; height: 36px; border: none; border-radius: 999px;
      background: linear-gradient(90deg, #2563eb, #7c3aed, #db2777);
      color: #fff; font-size: 13px; font-weight: 700; cursor: pointer;
    }
    .ap-title { padding: 10px 14px; text-align: center; font-size: 15px; font-weight: 800; border-bottom: 1px solid #f1f5f9; }
    .ap-info-grid { padding: 10px 14px; display: grid; grid-template-columns: 1fr 1fr; gap: 10px 12px; }
    .ap-info-cell { background: #f8fafc; border: 1px solid #f1f5f9; border-radius: 12px; padding: 8px 10px; }
    .ap-label { font-size: 11px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: .3px; }
    .ap-val { font-size: 13.5px; font-weight: 700; color: #0f172a; margin-top: 3px; word-break: break-word; }
    .ap-price { font-size: 15.5px; font-weight: 800; color: #059669; }
    .ap-price-old { font-size: 11.5px; color: #94a3b8; text-decoration: line-through; margin-left: 5px; }
    .ap-level { font-size: 13.5px; font-weight: 800; color: #dc2626; }
    .ap-copy-line { display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-top: 3px; }
    .ap-copy-btn {
      border: 1px solid #cbd5e1; background: #fff; color: #334155;
      border-radius: 7px; padding: 2px 7px; font-size: 11px; font-weight: 700; cursor: pointer; flex-shrink: 0;
    }
    .ap-copy-btn:hover { background: #e2e8f0; }

    .ap-analytics {
      margin: 0 14px 12px; padding: 11px 12px; border-radius: 14px;
      background: linear-gradient(180deg, #f8fafc 0%, #f1f5f9 100%); border: 1px solid #e2e8f0;
    }
    .ap-analytics-top { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
    .ap-analytics-title { font-size: 12px; font-weight: 800; color: #0f172a; }
    .ap-trend-pill { font-size: 11px; font-weight: 700; padding: 2px 9px; border-radius: 999px; }
    .ap-trend-high { background: #dcfce7; color: #15803d; }
    .ap-trend-mid { background: #dbeafe; color: #1d4ed8; }
    .ap-trend-low { background: #fef3c7; color: #b45309; }
    .ap-trend-neutral { background: #e2e8f0; color: #475569; }
    .ap-bar-track { height: 7px; background: #e2e8f0; border-radius: 999px; overflow: hidden; margin-bottom: 9px; }
    .ap-bar-fill { height: 100%; border-radius: 999px; background: linear-gradient(90deg, #0284c7, #10b981); }
    .ap-metrics { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; text-align: center; }
    .ap-metric { background: #fff; border: 1px solid #e2e8f0; border-radius: 10px; padding: 6px 4px; }
    .ap-metric-num { font-size: 13px; font-weight: 800; color: #0f172a; }
    .ap-metric-lbl { font-size: 10.5px; color: #64748b; font-weight: 600; }

    .ap-status-row {
      padding: 9px 14px; display: flex; justify-content: space-between; align-items: center;
      background: #f8fafc; border-top: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0;
    }
    .ap-pill-ok { background: #059669; color: #fff; font-size: 11.5px; font-weight: 700; padding: 3px 11px; border-radius: 999px; }
    .ap-pill-pending { background: #d97706; color: #fff; font-size: 11.5px; font-weight: 700; padding: 3px 11px; border-radius: 999px; }

    .ap-actions { padding: 11px 14px 14px; display: flex; gap: 7px; flex-wrap: wrap; margin-top: auto; }
    .ap-btn {
      flex: 1; min-width: 72px; height: 36px; border: none; border-radius: 10px;
      font-size: 12px; font-weight: 700; cursor: pointer; color: #fff;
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
      width: 32px; height: 32px; border-radius: 999px; border: 1px solid #e2e8f0;
      background: #f8fafc; color: #0f172a; font-weight: 700; cursor: pointer;
    }
    .ap-modal-body { padding: 16px 18px; overflow-y: auto; }
    .ap-modal-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 12px; }
    .ap-field { display: flex; flex-direction: column; gap: 5px; font-size: 12px; font-weight: 700; color: #334155; }
    .ap-field input, .ap-field select {
      width: 100%; padding: 9px 11px; border-radius: 10px; border: 1px solid #cbd5e1;
      background: #f8fafc; color: #0f172a; font-size: 13px;
    }
    .ap-field input[readonly] { background: #e2e8f0; color: #475569; cursor: not-allowed; }
    .ap-modal-foot {
      padding: 12px 18px; border-top: 1px solid #e2e8f0; display: flex;
      justify-content: flex-end; gap: 8px; background: #f8fafc;
    }
    .ap-confirm-text { margin: 0; font-size: 14px; color: #334155; line-height: 1.5; }
    .ap-hist-box { margin-top: 14px; border-top: 1px solid #e2e8f0; padding-top: 12px; }
    .ap-hist-item { font-size: 12px; color: #475569; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 8px 10px; margin-bottom: 6px; }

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
  if (!uid || uid === OWNER_UID) {
    return {
      isOwner: true,
      allView: true, pendingView: true, pendingEdit: true,
      approvedView: true, approvedEdit: true
    };
  }
  const pp = (await safeGet(`admin_plan_permissions/${uid}`)) || {};
  const hasNewPostKeys = pp.posts_all || pp.posts_pending || pp.posts_approved;
  if (!hasNewPostKeys) {
    return {
      isOwner: false,
      allView: true, pendingView: true, pendingEdit: true,
      approvedView: true, approvedEdit: true
    };
  }
  return {
    isOwner: false,
    allView: !!pp.posts_all?.view,
    pendingView: !!pp.posts_pending?.view,
    pendingEdit: !!pp.posts_pending?.edit,
    approvedView: !!pp.posts_approved?.view,
    approvedEdit: !!pp.posts_approved?.edit
  };
}

function openManagePopup(id, p, onSave) {
  const history = Array.isArray(p.history) ? p.history : [];
  const approved = isApprovedStatus(p?.Nxuri_Status ?? p?.status);
  const uidVal = String(p?.Uid || p?.uid || "").trim();

  const backdrop = document.createElement("div");
  backdrop.className = "ap-modal-backdrop";
  backdrop.innerHTML = `
    <div class="ap-modal-card">
      <div class="ap-modal-head">
        <h4>পোস্ট ম্যানেজ ও এডিট</h4>
        <button type="button" class="ap-modal-x" id="pmCloseX">✕</button>
      </div>
      <div class="ap-modal-body">
        <div class="ap-modal-grid">
          <label class="ap-field">পোস্ট কি (লকড)
            <input value="${esc(id)}" readonly />
          </label>
          <label class="ap-field">ইউজার আইডি (লকড)
            <input value="${esc(uidVal || "-")}" readonly />
          </label>
          <label class="ap-field">স্ট্যাটাস
            <select id="pmStatus">
              <option value="true">Approved</option>
              <option value="Pending">Pending</option>
            </select>
          </label>
          <label class="ap-field">টাইটেল
            <input id="pmTitle" value="${esc(p.Nxuri_Id_Title || p.title || "")}" />
          </label>
          <label class="ap-field">বিক্রয় মূল্য (৳)
            <input id="pmPrice" value="${esc(p.Nxuri_Gm_Price || "")}" />
          </label>
          <label class="ap-field">ডিসকাউন্ট (৳)
            <input id="pmDiscount" value="${esc(p.Nxuri_Discount || "0")}" />
          </label>
          <label class="ap-field">গেম নাম
            <input id="pmCat" value="${esc(p.Nxuri_Gm_Catagory || "")}" />
          </label>
          <label class="ap-field">আইডি নাম
            <input id="pmGmName" value="${esc(p.Nxuri_Gm_Name || "")}" />
          </label>
          <label class="ap-field">আইডি কোড (UID)
            <input id="pmGmUid" value="${esc(p.Nxuri_Gm_Uid || "")}" />
          </label>
          <label class="ap-field">লেভেল
            <input id="pmLevel" value="${esc(p.Nxuri_Gm_Level || "")}" />
          </label>
          <label class="ap-field">অঞ্চল
            <input id="pmRegion" value="${esc(p.Nxuri_Gm_region || "")}" />
          </label>
          <label class="ap-field">ফোন নাম্বার
            <input id="pmPhone" value="${esc(p.Nxuri_Gm_phone || "")}" />
          </label>
          <label class="ap-field">ব্যানার লিংক
            <input id="pmImg" value="${esc(p.Nxuri_Banner || p.image || "")}" />
          </label>
          <label class="ap-field">ভিডিও লিংক
            <input id="pmVideo" value="${esc(p.Nxuri_Gm_Video || "")}" />
          </label>
        </div>

        <div class="ap-hist-box">
          <div class="ap-label" style="margin-bottom:6px;">আপডেট হিস্টোরি</div>
          ${history.slice().reverse().slice(0, 5).map((h) => `
            <div class="ap-hist-item">
              <b>${isApprovedStatus(h.status) ? "Approved" : "Pending"}</b> • ${esc(h.note || "আপডেট")} • <span style="color:#64748b;">${esc(h.at || "")}</span>
            </div>
          `).join("") || `<div class="ap-hist-item">কোনো হিস্টোরি নেই</div>`}
        </div>
      </div>
      <div class="ap-modal-foot">
        <button type="button" class="ap-btn ap-btn-muted" id="pmCancel">বাতিল</button>
        <button type="button" class="ap-btn ap-btn-approve" id="pmSave">পরিবর্তন সেভ করুন</button>
      </div>
    </div>
  `;

  const statusSel = backdrop.querySelector("#pmStatus");
  statusSel.value = approved ? "true" : "Pending";

  const close = () => backdrop.remove();
  backdrop.querySelector("#pmCloseX").onclick = close;
  backdrop.querySelector("#pmCancel").onclick = close;
  backdrop.addEventListener("click", (e) => { if (e.target === backdrop) close(); });

  backdrop.querySelector("#pmSave").onclick = async () => {
    const nextStatus = statusSel.value;
    const nextHist = [
      ...history,
      { at: new Date().toISOString(), status: nextStatus, note: "অ্যাডমিন থেকে তথ্য পরিবর্তন" }
    ];

    await dbUpdate(`Nxuri_Publish/${id}`, {
      Nxuri_Status: nextStatus,
      status: nextStatus === "true" ? "approved" : "pending",
      Nxuri_Id_Title: backdrop.querySelector("#pmTitle").value.trim(),
      Nxuri_Gm_Price: backdrop.querySelector("#pmPrice").value.trim(),
      Nxuri_Discount: backdrop.querySelector("#pmDiscount").value.trim(),
      Nxuri_Gm_Catagory: backdrop.querySelector("#pmCat").value.trim(),
      Nxuri_Gm_Name: backdrop.querySelector("#pmGmName").value.trim(),
      Nxuri_Gm_Uid: backdrop.querySelector("#pmGmUid").value.trim(),
      Nxuri_Gm_Level: backdrop.querySelector("#pmLevel").value.trim(),
      Nxuri_Gm_region: backdrop.querySelector("#pmRegion").value.trim(),
      Nxuri_Gm_phone: backdrop.querySelector("#pmPhone").value.trim(),
      Nxuri_Banner: backdrop.querySelector("#pmImg").value.trim(),
      Nxuri_Gm_Video: backdrop.querySelector("#pmVideo").value.trim(),
      history: nextHist,
      updatedAt: Date.now()
    });
    await logAdminAction("post_update", id, { status: nextStatus });
    close();
    showToast("পোস্টের তথ্য পরিবর্তন করা হয়েছে");
    if (onSave) onSave();
  };

  document.body.appendChild(backdrop);
}

let activeFilter = "all";

export async function initPosts() {
  injectPostStyles();
  const box = document.getElementById("postsBox");
  const editor = document.getElementById("postEditor");
  if (!box) return;
  if (editor) editor.classList.add("hidden");

  const [postsRaw, usersRaw, badgeRaw, perms] = await Promise.all([
    safeGet("Nxuri_Publish"),
    safeGet("ibasu customer app"),
    safeGet("Verified_Badge_73"),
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
  const entries = Object.entries(posts).reverse();

  if (activeFilter === "all" && !perms.allView) {
    if (perms.pendingView) activeFilter = "pending";
    else if (perms.approvedView) activeFilter = "approved";
  }

  const allCount = entries.length;
  const approvedCount = entries.filter(([, p]) => isApprovedStatus(p?.Nxuri_Status ?? p?.status)).length;
  const pendingCount = allCount - approvedCount;

  const filteredEntries = entries.filter(([, p]) => {
    const approved = isApprovedStatus(p?.Nxuri_Status ?? p?.status);
    if (activeFilter === "pending") return perms.pendingView && !approved;
    if (activeFilter === "approved") return perms.approvedView && approved;
    return perms.allView || (approved ? perms.approvedView : perms.pendingView);
  });

  const filterBarHtml = `
    <div class="ap-filter-bar">
      ${perms.allView ? `<button type="button" class="ap-tab ${activeFilter === "all" ? "active" : ""}" data-ap-tab="all">All (${allCount})</button>` : ""}
      ${perms.pendingView ? `<button type="button" class="ap-tab ${activeFilter === "pending" ? "active" : ""}" data-ap-tab="pending">Pending (${pendingCount})</button>` : ""}
      ${perms.approvedView ? `<button type="button" class="ap-tab ${activeFilter === "approved" ? "active" : ""}" data-ap-tab="approved">Approved (${approvedCount})</button>` : ""}
    </div>
  `;

  const cardsHtml = filteredEntries.length ? filteredEntries.map(([id, p]) => {
    const sellerUid = String(p?.Uid || p?.uid || "").trim();
    const u = users[sellerUid] || {};
    const sellerName = (
      `${u["First Name"] || u["Frist Name"] || ""} ${u["Last Name"] || ""}`.trim() ||
      p?.Nxuri_User_Name || "User"
    );
    const sellerAvatar = u["Profile"] || p?.Nxuri_Profile_User || DEFAULT_AVATAR;
    const rawBadge = u["Verified Badge"] || u["verified_badge"] || u["badge"] || u["Badge"] || "";
    const badgeUrl = resolveBadgeUrl(rawBadge, badgeAssets);

    const banner = p?.Nxuri_Banner || p?.image || p?.Image || p?.img || p?.photo || "";
    const videoUrl = String(p?.Nxuri_Gm_Video || "").trim();
    const title = p?.Nxuri_Id_Title || p?.title || p?.Title || id;
    const category = p?.Nxuri_Gm_Catagory || "-";
    const gmName = p?.Nxuri_Gm_Name || "-";
    const gmUid = String(p?.Nxuri_Gm_Uid || "").trim();
    const phone = String(p?.Nxuri_Gm_phone || u["Number"] || "").trim();
    const region = p?.Nxuri_Gm_region || "-";
    const level = p?.Nxuri_Gm_Level || "0";
    const postTime = p?.["Post Time"] || (p?.updatedAt ? new Date(p.updatedAt).toLocaleString() : "-");

    const rawPrice = Number(p?.Nxuri_Gm_Price || 0) || 0;
    const rawDisc = Math.max(0, Math.min(rawPrice, Number(p?.Nxuri_Discount || 0) || 0));
    const finalPrice = Math.max(0, Math.floor(rawPrice - rawDisc));

    const viewCount = Number(p?.view || 0) || 0;
    const likeCount = Number(p?.like || 0) || 0;
    const cmtCount = p?.comments && typeof p.comments === "object" ? Object.keys(p.comments).length : 0;
    const eng = getEngagementMeta(viewCount, likeCount, cmtCount);

    const approved = isApprovedStatus(p?.Nxuri_Status ?? p?.status);
    const canEditThis = approved ? perms.approvedEdit : perms.pendingEdit;

    return `
      <div class="ap-card">
        <div class="ap-header">
          <img class="ap-avatar" src="${esc(sellerAvatar)}" onerror="this.onerror=null;this.src='${DEFAULT_AVATAR}'" alt="" />
          <div class="ap-meta">
            <div class="ap-name-row">
              <span>${esc(sellerName)}</span>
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
              <span class="ap-val" style="color:#0284c7;margin-top:0;">${esc(gmUid || "-")}</span>
              ${gmUid ? `<button type="button" class="ap-copy-btn" data-copy="${esc(gmUid)}">📋</button>` : ""}
            </div>
          </div>
          <div class="ap-info-cell">
            <div class="ap-label">অঞ্চল / লেভেল</div>
            <div class="ap-val">${esc(region)} • <span class="ap-level">${esc(level)}+</span></div>
          </div>
          <div class="ap-info-cell">
            <div class="ap-label">ফোন নাম্বার</div>
            <div class="ap-copy-line">
              <span class="ap-val" style="margin-top:0;">${esc(phone || "-")}</span>
              ${phone ? `<button type="button" class="ap-copy-btn" data-copy="${esc(phone)}">📋</button>` : ""}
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
          <div class="ap-metrics">
            <div class="ap-metric">
              <div class="ap-metric-num">${formatCompact(viewCount)}</div>
              <div class="ap-metric-lbl">ভিউ</div>
            </div>
            <div class="ap-metric">
              <div class="ap-metric-num">${formatCompact(cmtCount)}</div>
              <div class="ap-metric-lbl">কমেন্ট</div>
            </div>
            <div class="ap-metric">
              <div class="ap-metric-num">${formatCompact(likeCount)}</div>
              <div class="ap-metric-lbl">লাইক</div>
            </div>
          </div>
        </div>

        <div class="ap-status-row">
          <span class="ap-label" style="font-size:12px;color:#334155;">স্ট্যাটাস</span>
          ${approved
            ? `<span class="ap-pill-ok">Approved</span>`
            : `<span class="ap-pill-pending">Pending</span>`}
        </div>

        <div class="ap-actions">
          ${canEditThis && !approved ? `<button type="button" class="ap-btn ap-btn-approve" data-p-approve="${esc(id)}">Approve</button>` : ""}
          ${canEditThis && approved ? `<button type="button" class="ap-btn ap-btn-pending" data-p-pending="${esc(id)}">Pending</button>` : ""}
          ${canEditThis ? `<button type="button" class="ap-btn ap-btn-manage" data-p-edit="${esc(id)}">Manage</button>` : ""}
          ${perms.isOwner || canEditThis ? `<button type="button" class="ap-btn ap-btn-del" data-p-del="${esc(id)}">Delete</button>` : ""}
        </div>
      </div>
    `;
  }).join("") : "<div class='msg'>এই ক্যাটাগরিতে কোনো পোস্ট নেই।</div>";

  box.innerHTML = filterBarHtml + `<div class="ap-grid">${cardsHtml}</div>`;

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

  box.querySelectorAll("[data-p-approve]").forEach((btn) => {
    btn.onclick = async () => {
      const id = btn.dataset.pApprove;
      const p = posts[id] || {};
      const history = Array.isArray(p.history) ? p.history : [];
      const nextHist = [...history, { at: new Date().toISOString(), status: "true", note: "পোস্ট অ্যাপ্রুভ করা হয়েছে" }];
      await dbUpdate(`Nxuri_Publish/${id}`, { Nxuri_Status: "true", status: "approved", history: nextHist, updatedAt: Date.now() });
      await logAdminAction("post_approve", id);
      showToast("পোস্ট অ্যাপ্রুভ হয়েছে");
      initPosts();
    };
  });

  box.querySelectorAll("[data-p-pending]").forEach((btn) => {
    btn.onclick = async () => {
      const id = btn.dataset.pPending;
      const p = posts[id] || {};
      const history = Array.isArray(p.history) ? p.history : [];
      const nextHist = [...history, { at: new Date().toISOString(), status: "Pending", note: "পোস্ট পেন্ডিং করা হয়েছে" }];
      await dbUpdate(`Nxuri_Publish/${id}`, { Nxuri_Status: "Pending", status: "pending", history: nextHist, updatedAt: Date.now() });
      await logAdminAction("post_pending", id);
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
      await dbRemove(`Nxuri_Publish/${id}`);
      await logAdminAction("post_delete", id);
      showToast("পোস্ট ডিলিট করা সফল হয়েছে", "error");
      initPosts();
    };
  });

  box.querySelectorAll("[data-p-edit]").forEach((btn) => {
    btn.onclick = () => {
      const id = btn.dataset.pEdit;
      const p = posts[id] || {};
      openManagePopup(id, p, () => initPosts());
    };
  });
}

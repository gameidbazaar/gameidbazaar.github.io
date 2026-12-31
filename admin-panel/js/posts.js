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

function injectPostStyles() {
  if (document.getElementById("admin-post-styles")) return;
  const style = document.createElement("style");
  style.id = "admin-post-styles";
  style.textContent = `
    .ap-filter-bar { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 14px; }
    .ap-tab {
      padding: 8px 16px; border-radius: 999px; border: 1px solid #cbd5e1;
      background: #f8fafc; color: #334155; font-size: 13px; font-weight: 700; cursor: pointer;
    }
    .ap-tab.active { background: #2563eb; border-color: #2563eb; color: #fff; }
    .ap-grid {
      display: grid; grid-template-columns: repeat(auto-fill, minmax(310px, 1fr)); gap: 16px;
    }
    .ap-card {
      background: #fff; border: 1px solid #e2e8f0; border-radius: 16px; overflow: hidden;
      box-shadow: 0 2px 10px rgba(15,23,42,0.05); color: #0f172a;
    }
    .ap-header { padding: 12px; display: flex; align-items: center; gap: 10px; border-bottom: 1px solid #f1f5f9; }
    .ap-avatar { width: 42px; height: 42px; border-radius: 999px; object-fit: cover; border: 2px solid #e11d48; background: #f8fafc; flex-shrink: 0; }
    .ap-meta { flex: 1; min-width: 0; }
    .ap-name-row { display: flex; align-items: center; gap: 5px; font-size: 14px; font-weight: 700; color: #0f172a; flex-wrap: wrap; }
    .ap-badge-img { width: 16px; height: 16px; object-fit: contain; border-radius: 999px; }
    .ap-date { font-size: 11px; color: #64748b; margin-top: 2px; }
    .ap-banner-wrap { width: 100%; background: #0b1120; display: flex; justify-content: center; overflow: hidden; }
    .ap-banner { width: 100%; aspect-ratio: 16 / 9; max-height: 200px; object-fit: contain; display: block; }
    .ap-video-wrap { padding: 10px 12px 4px; }
    .ap-video-btn {
      width: 100%; height: 36px; border: none; border-radius: 999px;
      background: linear-gradient(90deg, #8e2de2, #ec4899, #fd1d1d);
      color: #fff; font-size: 13px; font-weight: 700; cursor: pointer;
    }
    .ap-title { padding: 8px 12px; text-align: center; font-size: 14.5px; font-weight: 700; border-bottom: 1px solid #e2e8f0; }
    .ap-info-row { padding: 7px 12px; display: flex; justify-content: space-between; gap: 10px; }
    .ap-info-right { text-align: right; }
    .ap-label { font-size: 11.5px; font-weight: 700; color: #64748b; }
    .ap-val { font-size: 13.5px; font-weight: 700; color: #0f172a; margin-top: 2px; }
    .ap-price { font-size: 16px; font-weight: 800; color: #15803d; }
    .ap-price-old { font-size: 12px; color: #94a3b8; text-decoration: line-through; margin-left: 5px; }
    .ap-level { font-size: 13.5px; font-weight: 800; color: #dc2626; }
    .ap-copy-line { display: inline-flex; align-items: center; gap: 5px; margin-top: 2px; }
    .ap-copy-btn {
      border: 1px solid #cbd5e1; background: #f1f5f9; color: #334155;
      border-radius: 6px; padding: 2px 6px; font-size: 11px; font-weight: 700; cursor: pointer;
    }
    .ap-copy-btn:hover { background: #e2e8f0; }
    .ap-status-row { padding: 7px 12px; display: flex; justify-content: space-between; align-items: center; background: #f8fafc; border-top: 1px solid #e2e8f0; border-bottom: 1px solid #e2e8f0; }
    .ap-pill-ok { background: #304ffe; color: #facc15; font-size: 11.5px; font-weight: 700; padding: 3px 10px; border-radius: 999px; }
    .ap-pill-pending { background: #d50000; color: #fff; font-size: 11.5px; font-weight: 700; padding: 3px 10px; border-radius: 999px; }
    .ap-engage { padding: 8px 10px; display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 6px; }
    .ap-eng-pill {
      height: 32px; border-radius: 999px; display: flex; align-items: center; justify-content: center;
      gap: 4px; font-size: 11.5px; font-weight: 700;
    }
    .ap-eng-view { background: #eff6ff; border: 1px solid #bfdbfe; color: #1d4ed8; }
    .ap-eng-cmt { background: #f5f3ff; border: 1px solid #c4b5fd; color: #6d28d9; }
    .ap-eng-like { background: #fff1f2; border: 1px solid #fda4af; color: #9f1239; }
    .ap-actions { padding: 10px 12px 12px; display: flex; gap: 6px; flex-wrap: wrap; border-top: 1px solid #f1f5f9; }
    .ap-btn {
      flex: 1; min-width: 70px; height: 34px; border: none; border-radius: 8px;
      font-size: 12px; font-weight: 700; cursor: pointer; color: #fff;
    }
    .ap-btn-approve { background: #16a34a; }
    .ap-btn-pending { background: #d97706; }
    .ap-btn-manage { background: #2563eb; }
    .ap-btn-del { background: #dc2626; }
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
  if (btnEl) {
    const prev = btnEl.textContent;
    btnEl.textContent = "✓ কপি";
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
  // যদি নতুন পোস্ট পারমিশন সেট না থাকে, তবে posts_moderate থেকে ফলব্যাক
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

let activeFilter = "all";

export async function initPosts() {
  injectPostStyles();
  const box = document.getElementById("postsBox");
  const editor = document.getElementById("postEditor");
  if (!box || !editor) return;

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

  // পারমিশন অনুযায়ী ডিফল্ট ট্যাব ঠিক করা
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

        <div class="ap-info-row">
          <div>
            <div class="ap-label">গেম নাম</div>
            <div class="ap-val">${esc(category)}</div>
          </div>
          <div class="ap-info-right">
            <div class="ap-label">আইডি নাম</div>
            <div class="ap-val">${esc(gmName)}</div>
          </div>
        </div>

        <div class="ap-info-row">
          <div>
            <div class="ap-label">বিক্রয় মূল্য</div>
            <div>
              <span class="ap-price">৳${finalPrice}</span>
              ${rawDisc > 0 ? `<span class="ap-price-old">৳${Math.floor(rawPrice)}</span>` : ""}
            </div>
          </div>
          <div class="ap-info-right">
            <div class="ap-label">আইডি কোড (UID)</div>
            <div class="ap-copy-line">
              <span class="ap-val" style="color:#2563eb;">${esc(gmUid || "-")}</span>
              ${gmUid ? `<button type="button" class="ap-copy-btn" data-copy="${esc(gmUid)}">📋</button>` : ""}
            </div>
          </div>
        </div>

        <div class="ap-info-row">
          <div>
            <div class="ap-label">অঞ্চল</div>
            <div class="ap-val">${esc(region)}</div>
          </div>
          <div class="ap-info-right">
            <div class="ap-label">লেভেল</div>
            <div class="ap-level">${esc(level)}+</div>
          </div>
        </div>

        <div class="ap-info-row" style="border-top:1px dashed #e2e8f0;">
          <div>
            <div class="ap-label">পোস্টকারীর ফোন নাম্বার</div>
            <div class="ap-copy-line">
              <span class="ap-val">${esc(phone || "-")}</span>
              ${phone ? `<button type="button" class="ap-copy-btn" data-copy="${esc(phone)}">📋</button>` : ""}
            </div>
          </div>
        </div>

        <div class="ap-status-row">
          <span class="ap-label" style="font-size:12.5px;color:#334155;">পোস্ট স্ট্যাটাস</span>
          ${approved
            ? `<span class="ap-pill-ok">Approved (True) ★</span>`
            : `<span class="ap-pill-pending">Pending</span>`}
        </div>

        <div class="ap-engage">
          <div class="ap-eng-pill ap-eng-view">👁️ ${formatCompact(viewCount)} ভিউ</div>
          <div class="ap-eng-pill ap-eng-cmt">💬 ${formatCompact(cmtCount)} কমেন্ট</div>
          <div class="ap-eng-pill ap-eng-like">❤️ ${formatCompact(likeCount)} লাইক</div>
        </div>

        <div class="ap-actions">
          ${canEditThis && !approved ? `<button type="button" class="ap-btn ap-btn-approve" data-p-approve="${esc(id)}">Approve</button>` : ""}
          ${canEditThis && approved ? `<button type="button" class="ap-btn ap-btn-pending" data-p-pending="${esc(id)}">Pending</button>` : ""}
          ${canEditThis ? `<button type="button" class="ap-btn ap-btn-manage" data-p-edit="${esc(id)}">Manage</button>` : ""}
          ${perms.isOwner || canEditThis ? `<button type="button" class="ap-btn ap-btn-del" data-p-del="${esc(id)}">Delete</button>` : ""}
        </div>
      </div>
    `;
  }).join("") : "<div class='msg'>এই ক্যাটাগরিতে কোনো Post নেই।</div>";

  box.innerHTML = filterBarHtml + `<div class="ap-grid">${cardsHtml}</div>`;

  // Filter Tabs
  box.querySelectorAll("[data-ap-tab]").forEach(btn => {
    btn.onclick = () => {
      activeFilter = btn.dataset.apTab;
      initPosts();
    };
  });

  // Video link open
  box.querySelectorAll("[data-p-video]").forEach(btn => {
    btn.onclick = () => window.open(btn.dataset.pVideo, "_blank", "noopener");
  });

  // Copy UID / Phone
  box.querySelectorAll("[data-copy]").forEach(btn => {
    btn.onclick = () => copyText(btn.dataset.copy, btn);
  });

  // Quick Approve -> Nxuri_Status: "true"
  box.querySelectorAll("[data-p-approve]").forEach(btn => {
    btn.onclick = async () => {
      const id = btn.dataset.pApprove;
      const p = posts[id] || {};
      const history = Array.isArray(p.history) ? p.history : [];
      const nextHist = [...history, { at: new Date().toISOString(), status: "true", note: "Approved from Admin" }];
      await dbUpdate(`Nxuri_Publish/${id}`, { Nxuri_Status: "true", status: "approved", history: nextHist, updatedAt: Date.now() });
      await logAdminAction("post_approve", id);
      initPosts();
    };
  });

  // Quick Pending -> Nxuri_Status: "Pending"
  box.querySelectorAll("[data-p-pending]").forEach(btn => {
    btn.onclick = async () => {
      const id = btn.dataset.pPending;
      const p = posts[id] || {};
      const history = Array.isArray(p.history) ? p.history : [];
      const nextHist = [...history, { at: new Date().toISOString(), status: "Pending", note: "Set to Pending from Admin" }];
      await dbUpdate(`Nxuri_Publish/${id}`, { Nxuri_Status: "Pending", status: "pending", history: nextHist, updatedAt: Date.now() });
      await logAdminAction("post_pending", id);
      initPosts();
    };
  });

  // Delete
  box.querySelectorAll("[data-p-del]").forEach(btn => {
    btn.onclick = async () => {
      const id = btn.dataset.pDel;
      if (!confirm("এই পোস্টটি ডিলিট করতে চান?")) return;
      await dbRemove(`Nxuri_Publish/${id}`);
      await logAdminAction("post_delete", id);
      editor.classList.add("hidden");
      initPosts();
    };
  });

  // Manage / Full Edit
  box.querySelectorAll("[data-p-edit]").forEach(btn => {
    btn.onclick = () => {
      const id = btn.dataset.pEdit;
      const p = posts[id] || {};
      const history = Array.isArray(p.history) ? p.history : [];
      const approved = isApprovedStatus(p?.Nxuri_Status ?? p?.status);

      editor.classList.remove("hidden");
      editor.innerHTML = `
        <h4>Manage Post: ${esc(id)}</h4>
        <div class="grid2">
          <label>Status
            <select id="peStatus">
              <option value="true">Approved (true)</option>
              <option value="Pending">Pending</option>
            </select>
          </label>
          <label>Title <input id="peTitle" value="${esc(p.Nxuri_Id_Title || p.title || "")}" /></label>
          <label>Price <input id="pePrice" value="${esc(p.Nxuri_Gm_Price || "")}" /></label>
          <label>Discount <input id="peDiscount" value="${esc(p.Nxuri_Discount || "0")}" /></label>
          <label>Game Name <input id="peCat" value="${esc(p.Nxuri_Gm_Catagory || "")}" /></label>
          <label>ID Name <input id="peGmName" value="${esc(p.Nxuri_Gm_Name || "")}" /></label>
          <label>ID Code (UID) <input id="peGmUid" value="${esc(p.Nxuri_Gm_Uid || "")}" /></label>
          <label>Level <input id="peLevel" value="${esc(p.Nxuri_Gm_Level || "")}" /></label>
          <label>Region <input id="peRegion" value="${esc(p.Nxuri_Gm_region || "")}" /></label>
          <label>Phone <input id="pePhone" value="${esc(p.Nxuri_Gm_phone || "")}" /></label>
          <label>Banner URL <input id="peImg" value="${esc(p.Nxuri_Banner || p.image || "")}" /></label>
          <label>Video URL <input id="peVideo" value="${esc(p.Nxuri_Gm_Video || "")}" /></label>
        </div>
        <label class="mt-10 block">Full JSON <textarea id="peJson" rows="6">${esc(JSON.stringify(p, null, 2))}</textarea></label>
        <div class="row mt-10">
          <button id="peSave" class="ok sm">Save & Log History</button>
          <button id="peClose" class="sec sm">বন্ধ</button>
        </div>
        <div class="mt-12">
          <b>History</b>
          ${history.map(h => `<div class="subbox"><span class="muted">${esc(h.at)} • ${esc(h.status)} • ${esc(h.note || "")}</span></div>`).join("") || "<div class='muted'>No history</div>"}
        </div>
      `;

      document.getElementById("peStatus").value = approved ? "true" : "Pending";
      document.getElementById("peClose").onclick = () => editor.classList.add("hidden");
      document.getElementById("peSave").onclick = async () => {
        let parsed = p;
        try { parsed = JSON.parse(document.getElementById("peJson").value); } catch (_) { return alert("Invalid JSON"); }
        const nextStatus = document.getElementById("peStatus").value;
        const nextHist = [...history, { at: new Date().toISOString(), status: nextStatus, note: "Updated from Admin" }];

        await dbUpdate(`Nxuri_Publish/${id}`, {
          ...parsed,
          Nxuri_Status: nextStatus,
          status: nextStatus === "true" ? "approved" : "pending",
          Nxuri_Id_Title: document.getElementById("peTitle").value.trim(),
          Nxuri_Gm_Price: document.getElementById("pePrice").value.trim(),
          Nxuri_Discount: document.getElementById("peDiscount").value.trim(),
          Nxuri_Gm_Catagory: document.getElementById("peCat").value.trim(),
          Nxuri_Gm_Name: document.getElementById("peGmName").value.trim(),
          Nxuri_Gm_Uid: document.getElementById("peGmUid").value.trim(),
          Nxuri_Gm_Level: document.getElementById("peLevel").value.trim(),
          Nxuri_Gm_region: document.getElementById("peRegion").value.trim(),
          Nxuri_Gm_phone: document.getElementById("pePhone").value.trim(),
          Nxuri_Banner: document.getElementById("peImg").value.trim(),
          Nxuri_Gm_Video: document.getElementById("peVideo").value.trim(),
          history: nextHist,
          updatedAt: Date.now()
        });
        await logAdminAction("post_update", id, { status: nextStatus });
        editor.classList.add("hidden");
        initPosts();
      };
      editor.scrollIntoView({ behavior: "smooth" });
    };
  });
}

import { ctx, safeGet, dbUpdate, logAdminAction, USER_NODE } from "./firebase-init.js";

const OUT_NODE = "user_money_out";
const HISTORY_NODE = "user_history";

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

function parseNum(val) {
  const n = Number(String(val ?? "0").replace(/[^0-9.-]/g, "").trim());
  return Number.isFinite(n) ? n : 0;
}

function statusStyle(status) {
  const s = String(status || "");
  if (s === "Complete") return { bg: "#ecfdf5", border: "#a7f3d0", text: "#059669", label: "Completed" };
  if (s === "Cancel") return { bg: "#fef2f2", border: "#fecaca", text: "#dc2626", label: "Cancelled" };
  if (s === "Processing...") return { bg: "#fffbeb", border: "#fde68a", text: "#d97706", label: "Processing..." };
  if (s === "Pending...") return { bg: "#fef2f2", border: "#fca5a5", text: "#e11d48", label: "Pending..." };
  return { bg: "#f1f5f9", border: "#cbd5e1", text: "#475569", label: s || "Unknown" };
}

function getWithdrawPerm(key) {
  if (ctx.role === "owner") return { view: true, edit: true };
  // আগে admin_plan_permissions বা admin_withdraw_permissions থেকে চেক করবে
  const p = ctx.planPerms?.[key] || ctx.withdrawPerms?.[key];
  if (p && typeof p === "object") {
    return { view: !!p.view, edit: !!p.view && !!p.edit };
  }
  // যদি নতুন পারমিশন এখনো সেভ না হয়ে থাকে, তবে ডিফল্টভাবে withdraw_manage অনুযায়ী দেখাবে
  return { view: true, edit: true };
}

function canViewStatus(status) {
  if (ctx.role === "owner") return true;
  if (getWithdrawPerm("withdraw_all").view) return true;
  const s = String(status || "");
  if (s === "Pending...") return getWithdrawPerm("withdraw_pending").view;
  if (s === "Processing...") return getWithdrawPerm("withdraw_processing").view;
  if (s === "Complete") return getWithdrawPerm("withdraw_complete").view;
  if (s === "Cancel") return getWithdrawPerm("withdraw_cancel").view;
  return false;
}

function canEditPending() {
  return ctx.role === "owner" || getWithdrawPerm("withdraw_pending").edit;
}

function canEditProcessing() {
  return ctx.role === "owner" || getWithdrawPerm("withdraw_processing").edit;
}

function ensureWithdrawStyles() {
  if (document.getElementById("withdrawPremiumStyles")) return;
  const style = document.createElement("style");
  style.id = "withdrawPremiumStyles";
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
    .wd-list { display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 12px; }
    .wd-card {
      background: #ffffff; border: 1px solid #e2e8f0; border-radius: 16px; padding: 14px;
      box-shadow: 0 6px 18px rgba(15, 23, 42, 0.05); transition: .18s ease;
      display: flex; flex-direction: column;
    }
    .wd-card:hover { border-color: #cbd5e1; box-shadow: 0 10px 24px rgba(15, 23, 42, 0.08); }
    .wd-card-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .wd-bar { width: 4px; height: 18px; border-radius: 999px; background: #f59e0b; flex-shrink: 0; }
    .wd-hold { font-size: 14px; font-weight: 800; color: #0f172a; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .wd-hold.cashout { color: #dc2626; }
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
  }, 2200);
}

function copyText(text, label = "Copied") {
  if (!text) return showToast("কপি করার মতো কিছু পাওয়া যায়নি", "warn");
  navigator.clipboard?.writeText(String(text)).then(
    () => showToast(`${label}: ${text}`, "success"),
    () => showToast("কপি করা যায়নি", "error")
  );
}

export async function initWithdraw() {
  ensureWithdrawStyles();
  const box = document.getElementById("withdrawBox");
  if (!box) return;

  const allowedFilters = STATUS_FILTERS.filter((f) => {
    if (f === "All") return ctx.role === "owner" || getWithdrawPerm("withdraw_all").view || STATUS_FILTERS.slice(1).some((s) => canViewStatus(s));
    return canViewStatus(f);
  });

  let activeFilter = allowedFilters[0] || "All";
  let queryText = "";

  async function render() {
    const raw = (await safeGet(OUT_NODE)) || {};
    const allRows = Object.entries(raw)
      .map(([k, v]) => ({ key: k, ...(v && typeof v === "object" ? v : {}) }))
      .reverse()
      .filter((item) => canViewStatus(item.Status || "Pending..."));

    const filtered = allRows.filter((item) => {
      const st = String(item.Status || "Pending...");
      if (activeFilter !== "All" && st !== activeFilter) return false;
      if (!queryText) return true;
      const hay = `${item.Key || item.key} ${item.Uid || ""} ${item.Number || ""} ${item.TrxId || ""} ${item.Hold || ""} ${st}`.toLowerCase();
      return hay.includes(queryText);
    });

    box.innerHTML = `
      <div class="wd-shell">
        <div class="wd-hero">
          <div class="row" style="gap:10px;">
            <div class="wd-bar" style="height:26px;"></div>
            <div>
              <h4 class="wd-title">Withdraw Money</h4>
              <div class="wd-sub">Process &amp; manage user withdrawal requests</div>
            </div>
          </div>
          <span class="wd-pill">PAYOUTS • ${allRows.length}</span>
        </div>

        <div class="wd-toolbar">
          <div class="wd-filters">
            ${allowedFilters.map((f) => {
              const count = f === "All" ? allRows.length : allRows.filter((r) => String(r.Status || "Pending...") === f).length;
              return `<button type="button" class="wd-filter-btn ${activeFilter === f ? "active" : ""}" data-wd-filter="${esc(f)}">${esc(f)} (${count})</button>`;
            }).join("")}
          </div>
          <input id="wdSearchInput" placeholder="Search by UID, Payment Number, TrxId, Hold..." value="${esc(queryText)}" />
        </div>

        <div class="wd-queue-head">
          <div class="row" style="gap:8px;">
            <div class="wd-bar" style="height:16px;background:#0284c7;"></div>
            <b style="font-size:13px;">Payout Requests &amp; History</b>
          </div>
          <span class="tag" style="color:#b45309;border-color:#fde68a;background:#fffbeb;">LIVE QUEUE</span>
        </div>

        <div class="wd-list">
          ${filtered.length ? filtered.map((item) => {
            const st = String(item.Status || "Pending...");
            const hold = String(item.Hold || "Payout");
            const isCashOut = hold === "Cash Out";
            const pill = statusStyle(st);
            const itemKey = String(item.Key || item.key);
            const uid = String(item.Uid || "");
            const payNum = String(item.Number || "");

            let actionHtml = "";
            if (st === "Pending..." && canEditPending()) {
              actionHtml = `
                <div class="wd-inline-actions">
                  <button type="button" class="wd-act-btn wd-btn-proc" data-wd-proc="${esc(itemKey)}">Processing</button>
                </div>
              `;
            } else if (st === "Processing..." && canEditProcessing()) {
              actionHtml = `
                <div class="wd-inline-actions">
                  <button type="button" class="wd-act-btn wd-btn-done" data-wd-done="${esc(itemKey)}">Complete</button>
                  <button type="button" class="wd-act-btn wd-btn-cancel" data-wd-cancel="${esc(itemKey)}">Cancel &amp; Refund</button>
                </div>
              `;
            }

            return `
              <div class="wd-card" data-wd-key="${esc(itemKey)}">
                <div class="wd-card-top">
                  <div class="row" style="gap:8px;min-width:0;flex:1;">
                    <div class="wd-bar"></div>
                    <div class="wd-hold ${isCashOut ? "cashout" : ""}">${esc(isCashOut ? "Cash Withdrawal" : hold)}</div>
                  </div>
                  <span class="wd-tag">PAYOUTS</span>
                </div>
                <div class="wd-divider"></div>
                <div class="wd-meta">
                  <div class="wd-meta-row">
                    <div class="wd-num-wrap">
                      <span class="wd-num">Payment : ${esc(payNum || "-")}</span>
                      ${payNum ? `<button type="button" class="wd-copy-btn" data-copy-num="${esc(payNum)}" title="Copy payment number">📋 Copy</button>` : ""}
                    </div>
                    <button type="button" class="sec sm" data-copy-uid="${esc(uid)}" style="padding:3px 8px;font-size:11px;">UID</button>
                  </div>
                  <div class="wd-trx">Receiver : ${esc(item.TrxId || "-")}</div>
                  <div class="wd-amt">Balance : ${esc(item.Amount ?? 0)}.TK</div>
                </div>
                <div class="wd-foot">
                  <span class="wd-status-pill" style="background:${pill.bg};border-color:${pill.border};color:${pill.text};">
                    Status : ${esc(pill.label)}
                  </span>
                  <span class="wd-date">${esc(item.date || "-")}</span>
                </div>
                ${actionHtml}
              </div>
            `;
          }).join("") : `<div class="msg">কোনো Withdraw রিকোয়েস্ট পাওয়া যায়নি।</div>`}
        </div>
      </div>
    `;

    box.querySelectorAll("[data-wd-filter]").forEach((btn) => {
      btn.onclick = () => {
        activeFilter = btn.dataset.wdFilter;
        render();
      };
    });

    const searchEl = box.querySelector("#wdSearchInput");
    if (searchEl) {
      searchEl.oninput = () => {
        queryText = searchEl.value.trim().toLowerCase();
        render();
      };
    }

    box.querySelectorAll("[data-copy-num]").forEach((btn) => {
      btn.onclick = () => copyText(btn.dataset.copyNum, "Number Copied");
    });

    box.querySelectorAll("[data-copy-uid]").forEach((btn) => {
      btn.onclick = () => copyText(btn.dataset.copyUid, "UID Copied");
    });

    // Pending -> Processing
    box.querySelectorAll("[data-wd-proc]").forEach((btn) => {
      btn.onclick = async () => {
        const key = btn.dataset.wdProc;
        const item = allRows.find((r) => String(r.Key || r.key) === key);
        if (!item) return;
        btn.disabled = true;
        const nowDate = formatNowDate();
        const patch = { Status: "Processing...", date: nowDate };
        await Promise.all([
          dbUpdate(`${OUT_NODE}/${key}`, patch),
          dbUpdate(`${HISTORY_NODE}/${key}`, patch)
        ]);
        await logAdminAction("withdraw_processing", key, { uid: item.Uid || "", amount: item.Amount || 0 });
        showToast("স্ট্যাটাস Processing-এ পাঠানো হয়েছে", "success");
        await render();
      };
    });

    // Processing -> Complete
    box.querySelectorAll("[data-wd-done]").forEach((btn) => {
      btn.onclick = async () => {
        const key = btn.dataset.wdDone;
        const item = allRows.find((r) => String(r.Key || r.key) === key);
        if (!item) return;
        btn.disabled = true;
        const uid = String(item.Uid || "");
        const amount = String(item.Amount ?? "0");
        const nowDate = formatNowDate();
        const patch = { Status: "Complete", date: nowDate };
        const updates = [
          dbUpdate(`${OUT_NODE}/${key}`, patch),
          dbUpdate(`${HISTORY_NODE}/${key}`, patch)
        ];

        if (uid) {
          const userSnap = (await safeGet(`${USER_NODE}/${uid}`)) || {};
          const prevWithdrawTk = parseNum(userSnap["Withdraw Tk"]);
          const prevTotalWithdraw = parseNum(userSnap["Total Withraw"]);
          const addAmt = parseNum(amount);
          updates.push(dbUpdate(`${USER_NODE}/${uid}`, {
            "Withdraw Tk": String(Math.round(prevWithdrawTk + addAmt)),
            "Total Withraw": String(Math.round(prevTotalWithdraw + 1))
          }));
        }

        await Promise.all(updates);
        await logAdminAction("withdraw_complete", key, { uid, amount });
        showToast("Withdraw Complete করা হয়েছে", "success");
        await render();
      };
    });

    // Processing -> Cancel & Refund
    box.querySelectorAll("[data-wd-cancel]").forEach((btn) => {
      btn.onclick = async () => {
        const key = btn.dataset.wdCancel;
        const item = allRows.find((r) => String(r.Key || r.key) === key);
        if (!item) return;
        const reason = prompt("Cancel করার কারণ লিখুন (ঐচ্ছিক):", "Cancelled by Admin");
        if (reason === null) return;
        btn.disabled = true;
        const uid = String(item.Uid || "");
        const amount = String(item.Amount ?? "0");
        const nowDate = formatNowDate();
        const patch = { Status: "Cancel", date: nowDate, cancelReason: reason.trim() || "Cancelled by Admin" };
        const updates = [
          dbUpdate(`${OUT_NODE}/${key}`, patch),
          dbUpdate(`${HISTORY_NODE}/${key}`, patch)
        ];

        if (uid) {
          const userSnap = (await safeGet(`${USER_NODE}/${uid}`)) || {};
          const curBal = parseNum(userSnap["Withraw Balance"]);
          const refundAmt = parseNum(amount);
          updates.push(dbUpdate(`${USER_NODE}/${uid}`, {
            "Withraw Balance": String(Math.round(curBal + refundAmt))
          }));
        }

        await Promise.all(updates);
        await logAdminAction("withdraw_cancel", key, { uid, amount, reason });
        showToast("Withdraw Cancel ও ব্যালেন্স রিফান্ড করা হয়েছে", "warn");
        await render();
      };
    });
  }

  await render();
}

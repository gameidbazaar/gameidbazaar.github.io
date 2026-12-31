import { safeGet, dbUpdate, logAdminAction, USER_NODE } from "./firebase-init.js";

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
  if (s === "Complete") return { bg: "#ecfdf5", border: "#a7f3d0", text: "#059669" };
  if (s === "Cancel") return { bg: "#fef2f2", border: "#fecaca", text: "#dc2626" };
  if (s === "Processing...") return { bg: "#fffbeb", border: "#fde68a", text: "#d97706" };
  if (s === "Pending...") return { bg: "#fef2f2", border: "#fca5a5", text: "#e11d48" };
  return { bg: "#f1f5f9", border: "#cbd5e1", text: "#475569" };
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
    }
    .wd-card.clickable { cursor: pointer; }
    .wd-card.clickable:hover { border-color: #0284c7; transform: translateY(-2px); box-shadow: 0 12px 26px rgba(15, 23, 42, 0.09); }
    .wd-card-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .wd-bar { width: 4px; height: 18px; border-radius: 999px; background: #f59e0b; flex-shrink: 0; }
    .wd-hold { font-size: 14px; font-weight: 800; color: #0f172a; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .wd-hold.cashout { color: #dc2626; }
    .wd-tag { background: #f0f9ff; color: #0284c7; border: 1px solid #bae6fd; padding: 3px 9px; border-radius: 999px; font-size: 10px; font-weight: 800; letter-spacing: .06em; }
    .wd-divider { height: 1px; background: #e2e8f0; margin: 10px 0; }
    .wd-meta { display: flex; flex-direction: column; gap: 5px; font-size: 12.5px; }
    .wd-meta-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .wd-num { font-weight: 700; color: #1e293b; }
    .wd-trx { color: #475569; }
    .wd-trx.copyable { color: #0284c7; font-weight: 700; text-decoration: underline; cursor: pointer; }
    .wd-amt { font-weight: 800; color: #b45309; }
    .wd-foot { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 12px; flex-wrap: wrap; }
    .wd-status-pill { display: inline-flex; align-items: center; gap: 5px; padding: 4px 10px; border-radius: 999px; font-size: 11px; font-weight: 800; border: 1px solid transparent; }
    .wd-date { font-size: 11px; color: #64748b; font-weight: 600; }
    .wd-actions-mini { display: flex; gap: 6px; margin-top: 10px; flex-wrap: wrap; }
    .wd-sheet-backdrop {
      position: fixed; inset: 0; z-index: 10020; background: rgba(15, 23, 42, 0.55);
      display: flex; align-items: flex-end; justify-content: center; padding: 12px;
    }
    .wd-sheet {
      width: 100%; max-width: 460px; background: #ffffff; color: #0f172a;
      border: 1px solid #e2e8f0; border-radius: 22px 22px 16px 16px; padding: 14px 18px 20px;
      box-shadow: 0 24px 60px rgba(15, 23, 42, 0.25); animation: wdSlideUp .2s ease;
    }
    @keyframes wdSlideUp { from { transform: translateY(40px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
    .wd-handle { width: 44px; height: 4px; border-radius: 999px; background: #cbd5e1; margin: 0 auto 12px; }
    .wd-sheet-btn { padding: 12px 14px; border-radius: 12px; font-size: 14px; font-weight: 800; }
    .wd-btn-proc { background: #f59e0b; color: #0f172a; }
    .wd-btn-done { background: #059669; color: #ffffff; }
    .wd-btn-cancel { background: #dc2626; color: #ffffff; }
  `;
  document.head.appendChild(style);
}

function copyText(text, label = "Copied") {
  if (!text) return;
  navigator.clipboard?.writeText(String(text)).catch(() => {});
  const host = document.getElementById("toastHost");
  if (host) {
    const el = document.createElement("div");
    el.className = "u-toast u-toast-success show";
    el.textContent = `${label}: ${text}`;
    host.appendChild(el);
    setTimeout(() => { el.classList.remove("show"); setTimeout(() => el.remove(), 220); }, 2200);
  }
}

function openActionSheet({ item, key, onDone }) {
  const statusVal = String(item.Status || "");
  const uid = String(item.Uid || "");
  const amount = String(item.Amount ?? "0");

  const backdrop = document.createElement("div");
  backdrop.className = "wd-sheet-backdrop";
  backdrop.innerHTML = `
    <div class="wd-sheet" role="dialog" aria-modal="true">
      <div class="wd-handle"></div>
      <div class="wd-card-top">
        <div class="row" style="gap:9px;">
          <div class="wd-bar"></div>
          <div>
            <div style="font-weight:800;font-size:15px;">Request Action</div>
            <div class="muted">Choose status update for this payout • UID: ${esc(uid || "-")}</div>
          </div>
        </div>
        <span class="wd-tag">ADMIN</span>
      </div>
      <div class="wd-divider"></div>
      <div class="muted" style="margin-bottom:12px;">
        <b>${esc(item.Hold || "Payout")}</b> • Payment: <b>${esc(item.Number || "-")}</b> • Amount: <b>${esc(amount)} TK</b>
      </div>
      <div style="display:flex;flex-direction:column;gap:10px;" id="wdSheetBtns"></div>
      <button type="button" class="sec wd-sheet-btn mt-10" id="wdSheetClose">বাতিল</button>
    </div>
  `;

  document.body.appendChild(backdrop);
  const close = () => backdrop.remove();
  backdrop.addEventListener("click", (e) => { if (e.target === backdrop) close(); });
  backdrop.querySelector("#wdSheetClose").onclick = close;

  const btnsWrap = backdrop.querySelector("#wdSheetBtns");
  const nowDate = formatNowDate();

  if (statusVal === "Pending...") {
    const b1 = document.createElement("button");
    b1.type = "button";
    b1.className = "wd-sheet-btn wd-btn-proc";
    b1.textContent = "Processing";
    b1.onclick = async () => {
      b1.disabled = true;
      const patch = { Status: "Processing...", date: nowDate };
      await Promise.all([
        dbUpdate(`${OUT_NODE}/${key}`, patch),
        dbUpdate(`${HISTORY_NODE}/${key}`, patch)
      ]);
      await logAdminAction("withdraw_processing", key, { uid, amount });
      close();
      await onDone();
    };
    btnsWrap.appendChild(b1);
  } else if (statusVal === "Processing...") {
    const b1 = document.createElement("button");
    b1.type = "button";
    b1.className = "wd-sheet-btn wd-btn-done";
    b1.textContent = "Complete";
    b1.onclick = async () => {
      b1.disabled = true;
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
      close();
      await onDone();
    };

    const b2 = document.createElement("button");
    b2.type = "button";
    b2.className = "wd-sheet-btn wd-btn-cancel";
    b2.textContent = "Cancel & Refund";
    b2.onclick = async () => {
      const reason = prompt("Cancel করার কারণ লিখুন (ঐচ্ছিক):", "Cancelled by Admin");
      if (reason === null) return;
      b2.disabled = true;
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
      close();
      await onDone();
    };

    btnsWrap.append(b1, b2);
  }
}

export async function initWithdraw() {
  ensureWithdrawStyles();
  const box = document.getElementById("withdrawBox");
  if (!box) return;

  let activeFilter = "All";
  let queryText = "";

  async function render() {
    const raw = (await safeGet(OUT_NODE)) || {};
    const rows = Object.entries(raw)
      .map(([k, v]) => ({ key: k, ...(v && typeof v === "object" ? v : {}) }))
      .reverse();

    const filtered = rows.filter((item) => {
      const st = String(item.Status || "");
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
          <span class="wd-pill">PAYOUTS • ${rows.length}</span>
        </div>

        <div class="wd-toolbar">
          <div class="wd-filters">
            ${STATUS_FILTERS.map((f) => {
              const count = f === "All" ? rows.length : rows.filter((r) => String(r.Status || "") === f).length;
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
            const isProc = st === "Processing...";
            const canAct = st === "Pending..." || st === "Processing...";
            const pill = statusStyle(st);
            const itemKey = String(item.Key || item.key);
            const uid = String(item.Uid || "");

            return `
              <div class="wd-card ${canAct ? "clickable" : ""}" data-wd-key="${esc(itemKey)}" data-wd-uid="${esc(uid)}">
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
                    <span class="wd-num">Payment : ${esc(item.Number || "-")}</span>
                    <button type="button" class="sec sm" data-copy-uid="${esc(uid)}" style="padding:3px 8px;font-size:11px;">UID</button>
                  </div>
                  <div class="wd-trx ${isProc ? "copyable" : ""}" data-copy-trx="${esc(item.TrxId || "")}" title="${isProc ? "Tap to copy" : ""}">
                    Receiver : ${esc(item.TrxId || "-")}
                  </div>
                  <div class="wd-amt">Balance : ${esc(item.Amount ?? 0)}.TK</div>
                </div>
                <div class="wd-foot">
                  <span class="wd-status-pill" style="background:${pill.bg};border-color:${pill.border};color:${pill.text};">
                    Status : ${esc(st)}
                  </span>
                  <span class="wd-date">${esc(item.date || "-")}</span>
                </div>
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

    box.querySelectorAll("[data-copy-uid]").forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        copyText(btn.dataset.copyUid || "UID not found", "UID Copied");
      };
    });

    box.querySelectorAll("[data-copy-trx]").forEach((el) => {
      const card = el.closest(".wd-card");
      const key = card?.dataset.wdKey;
      const item = rows.find((r) => String(r.Key || r.key) === key);
      if (item && String(item.Status || "") === "Processing...") {
        el.onclick = (e) => {
          e.stopPropagation();
          const val = String(item.TrxId || "").trim();
          copyText(val || "Number not found", "Number Copied");
        };
      }
    });

    box.querySelectorAll(".wd-card.clickable").forEach((card) => {
      card.onclick = () => {
        const key = card.dataset.wdKey;
        const item = rows.find((r) => String(r.Key || r.key) === key);
        if (!item) return;
        openActionSheet({ item, key, onDone: render });
      };
    });
  }

  await render();
}

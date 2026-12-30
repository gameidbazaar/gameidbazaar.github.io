import { ctx, canView, canEdit, safeGet, dbUpdate, USER_NODE } from "./firebase-init.js";
import { getDatabase, ref, push, update } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

const HISTORY_NODE = "user_history";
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

const SWITCHES = [
  ["Account Active","Account Active","true","false"],
  ["Suspension","Account Suspended","true","false"],
  ["Device ID","Device Bind","bound",""],
  ["Account Type","User Account","user","admin"],
  ["Creator","Creator Account","true","false"],
  ["Number Verified","Number Lock","true","false"],
  ["Email Verified","DOB Lock","true","false"],
  ["AddMoney Lock","AddMoney Unlocked","true","false"],
  ["Withdraw Lock","Withdraw Unlocked","true","false"],
  ["Buyer Lock","Buyer Unlocked","true","false"],
  ["Chat Lock","Chat Unlocked","true","false"],
  ["Premium","Premium Active","true","false"],
  ["fingerprint","Fingerprint ON","true","false"]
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

let activeUid = null;
let planBuy = {};
let searchMode = "email";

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
  if (diff <= 0) return "Expired";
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
  const db = getDatabase();
  const k = push(ref(db, HISTORY_NODE)).key;
  const dateStr = new Date().toLocaleString("en-GB", {
    day:"2-digit", month:"short", year:"numeric", hour:"2-digit", minute:"2-digit", hour12:true
  });
  await update(ref(db, `${HISTORY_NODE}/${k}`), {
    Hold: hold, Number: "", TrxId: trxId, Amount: String(amount), Status: status, date: dateStr, Uid: uid, Key: k
  });
}

export async function initUsers() {
  planBuy = (await safeGet(`${PLAN_NODE}/buy`)) || {};
  const listEl = document.getElementById("userListBox");
  const inspEl = document.getElementById("inspector");
  const sEmail = document.getElementById("searchEmail");
  const sUid = document.getElementById("searchUid");
  const swapBtn = document.getElementById("swapBtn");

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
    listEl.innerHTML = entries.map(([uid, u]) => {
      const susp = String(u?.Suspension) === "true";
      const name = `${u?.["Frist Name"] || ""} ${u?.["Last Name"] || ""}`.trim() || uid;
      return `<div class="subbox" data-open-uid="${uid}" style="cursor:pointer;">
        <div><b>${name}</b><div class="muted">${u?.Email || ""} • UID: ${uid}</div></div>
        <span class="tag">${susp ? "Suspended" : "Active"}</span>
      </div>`;
    }).join("") || "<div class='msg'>কোনো ইউজার পাওয়া যায়নি।</div>";

    listEl.querySelectorAll("[data-open-uid]").forEach(el => {
      el.onclick = () => openInspector(el.dataset.openUid);
    });
  }

  async function openInspector(uid) {
    activeUid = uid;
    const u = ctx.users[uid] || {};
    const [allHistory, allWithdraw] = await Promise.all([
      safeGet(HISTORY_NODE),
      safeGet(WITHDRAW_NODE)
    ]);

    const userHist = Object.values(allHistory || {}).filter(x => String(x?.Uid || x?.uid || "") === uid).reverse();
    const userWd = Object.values(allWithdraw || {}).filter(x => String(x?.Uid || x?.uid || "") === uid).reverse();

    const bExp = Number(u["Badge Expire At"] || 0);
    const cExp = Number(u["Creator Expire At"] || 0);
    const lExp = Number(u["Withdraw Lock Until"] || 0);
    const badgeCur = String(u["Verified Badge"] || "false").trim();
    const creatorCur = String(u.Creator || "false").trim();
    const lockCur = String(u["Withdraw Lock"] ?? "true").trim();

    const showBadgeBox = canPlanView("badge_plan");
    const editBadgeBox = canPlanEdit("badge_plan");
    const showCreatorBox = canPlanView("creator_plan");
    const editCreatorBox = canPlanEdit("creator_plan");

    const groupHtml = (title, items) => `
      <div class="card">
        <div class="tag" style="margin-bottom:8px;">${title}</div>
        ${items.filter(([k]) => canView(k)).map(([k, lbl, type]) => {
          const editable = canEdit(k);
          const val = u[k] ?? "";
          return `<div class="subbox">
            <div><div class="muted">${lbl}</div><b>${val || "-"}</b></div>
            ${editable ? `<button class="sm" data-edit-field="${k}" data-edit-type="${type}">Edit</button>` : `<span class="tag">View Only</span>`}
          </div>`;
        }).join("") || `<div class="muted">View permission নেই</div>`}
      </div>`;

    inspEl.classList.remove("hidden");
    inspEl.innerHTML = `
      <div class="card">
        <div class="row between">
          <div class="row">
            <img src="${u.Profile || "../assets/profile_user.png"}" style="width:56px;height:56px;border-radius:50%;object-fit:cover;" alt="" />
            <div>
              <b>${`${u["Frist Name"] || ""} ${u["Last Name"] || ""}`.trim() || uid}</b>
              <div class="muted" id="copyUidBtn" style="cursor:pointer;">UID: ${uid} (Copy)</div>
            </div>
          </div>
          <div class="row">
            <span class="tag">Badge: ${badgeCur}</span>
            <button id="closeInspBtn" class="sec sm">বন্ধ</button>
          </div>
        </div>
      </div>

      <div class="grid2">
        ${groupHtml("WALLET & TREASURY", FIELD_KEYS.slice(8, 13))}
        ${groupHtml("IDENTITY & CREDENTIALS", FIELD_KEYS.slice(0, 4))}
      </div>

      <div class="grid2">
        ${groupHtml("PERSONAL PROFILE", FIELD_KEYS.slice(4, 8).concat([FIELD_KEYS[24], FIELD_KEYS[25]]))}
        ${groupHtml("ACTIVITY, COUNTERS & LIMITS", FIELD_KEYS.slice(13, 24))}
      </div>

      <div class="grid2">
        ${showBadgeBox ? `
        <div class="card">
          <div class="tag" style="margin-bottom:8px;">BADGE SUBSCRIPTION (7D / 30D / 365D)</div>
          <div class="muted">${
            badgeCur !== "false" && bExp > Date.now()
              ? `Active: ${BADGE_LABELS[badgeCur] || badgeCur} (${PLAN_LABELS[u["Badge Plan"]] || u["Badge Plan"] || "Plan"}) • ${formatCountdown(bExp)}`
              : `Badge: ${badgeCur} • No active timer`
          }</div>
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
          <button id="applyBadgeBtn" class="ok mt-10">Apply Badge Subscription</button>
          ` : `<div class="msg">View Only (Apply permission নেই)</div>`}
        </div>` : `<div class="card"><div class="muted">Badge Plan permission নেই</div></div>`}

        <div class="card">
          ${showCreatorBox ? `
          <div class="tag" style="margin-bottom:8px;">CREATOR SUBSCRIPTION (7D / 30D / 365D)</div>
          <div class="muted">${
            creatorCur === "true" && cExp > Date.now()
              ? `Creator Active (${PLAN_LABELS[u["Creator Plan"]] || u["Creator Plan"] || "Plan"}) • ${formatCountdown(cExp)}`
              : (creatorCur === "true" ? "Creator Active (Permanent)" : "Creator Plan: Inactive (false)")
          }</div>
          ${editCreatorBox ? `
          <div class="row mt-10">
            <select id="creatorPlanSel">
              <option value="weekly">Weekly (7 Days Plan)</option>
              <option value="monthly">Monthly (1 Month Plan)</option>
              <option value="yearly">Yearly (1 Years Plan)</option>
            </select>
            <button id="applyCreatorBtn" class="ok sm">Activate Creator</button>
          </div>
          ` : `<div class="msg">View Only (Activate permission নেই)</div>`}
          ` : `<div class="muted">Creator Plan permission নেই</div>`}

          <div class="mt-12">
            <button id="lock16Btn" class="bad" ${!canSwitchEdit("Withdraw Lock") ? "disabled" : ""}>🔒 Withdraw Lock Now (16 Days)</button>
            <div class="msg">${
              lockCur.toLowerCase() === "false" && lExp > Date.now()
                ? `Withdraw Locked (16d Timer) • ${formatCountdown(lExp)}`
                : (lockCur.toLowerCase() === "false" ? "Withdraw Locked (Manual)" : "Status: Unlocked")
            }</div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="tag" style="margin-bottom:8px;">QUICK ACCESS TOGGLES (13 SWITCHES)</div>
        <div class="grid2">
          ${SWITCHES.map(([key, label, onVal, offVal]) => {
            const cur = String(u[key] ?? "");
            const checked = key === "Device ID" ? (cur !== "" && cur !== "false") : key === "Account Type" ? cur.toLowerCase() !== "admin" : cur === onVal;
            const disabled = !canSwitchEdit(key);
            return `<div class="subbox">
              <span>${label} ${disabled ? '<span class="muted">(Locked)</span>' : ""}</span>
              <input type="checkbox" style="width:auto;" ${checked ? "checked" : ""} ${disabled ? "disabled" : ""} data-sw-key="${key}" data-on="${onVal}" data-off="${offVal}" />
            </div>`;
          }).join("")}
        </div>
      </div>

      <div class="grid2">
        <div class="card">
          <div class="tag" style="margin-bottom:8px;">WITHDRAWAL LOG (${userWd.length})</div>
          ${userWd.map(w => `<div class="subbox"><div><b>${w.Amount || w.amount || 0} Tk</b><div class="muted">${w.Number || w.number || ""} • ${w.status || w.Status || "pending"}</div></div><span class="tag">${w.date || ""}</span></div>`).join("") || `<div class="muted">কোনো Withdrawal Log নেই</div>`}
        </div>
        <div class="card">
          <div class="tag" style="margin-bottom:8px;">USER ACTIVITY / HISTORY LOG (${userHist.length})</div>
          ${userHist.map(h => `<div class="subbox"><div><b>${h.Hold || "-"}</b><div class="muted">${h.TrxId || ""} • ${h.Amount || 0} • ${h.Status || ""}</div></div><span class="tag">${h.date || ""}</span></div>`).join("") || `<div class="muted">কোনো Activity Log নেই</div>`}
        </div>
      </div>
    `;

    document.getElementById("closeInspBtn").onclick = () => inspEl.classList.add("hidden");
    document.getElementById("copyUidBtn").onclick = () => navigator.clipboard?.writeText(uid);

    inspEl.querySelectorAll("[data-edit-field]").forEach(btn => {
      btn.onclick = async () => {
        const k = btn.dataset.editField;
        const type = btn.dataset.editType;
        const next = prompt(`${k} পরিবর্তন করুন:`, String(u[k] ?? ""));
        if (next === null) return;
        const val = type === "number" ? (Number(next) || 0) : next.trim();
        await dbUpdate(`${USER_NODE}/${uid}`, { [k]: val });
        ctx.users[uid][k] = val;
        openInspector(uid);
      };
    });

    inspEl.querySelectorAll("[data-sw-key]").forEach(cb => {
      cb.onchange = async () => {
        const key = cb.dataset.swKey;
        const onVal = cb.dataset.on;
        const offVal = cb.dataset.off;
        let val = cb.checked ? onVal : offVal;
        if (key === "Device ID") val = cb.checked ? `device_bound_${Date.now()}` : "";

        if (key === "Withdraw Lock") {
          const patch = { "Withdraw Lock": cb.checked ? "true" : "false", "Withdraw Lock Until": "0" };
          await dbUpdate(`${USER_NODE}/${uid}`, patch);
          Object.assign(ctx.users[uid], patch);
          return openInspector(uid);
        }

        await dbUpdate(`${USER_NODE}/${uid}`, { [key]: val });
        if (key === "Creator") {
          const patch = {
            Creator: cb.checked ? "true" : "false",
            "Creator Plan": cb.checked ? "permanent" : "none",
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
          return openInspector(uid);
        }

        ctx.users[uid][key] = val;
        openInspector(uid);
      };
    });

    document.getElementById("applyBadgeBtn")?.addEventListener("click", async () => {
      const color = document.getElementById("badgeColorSel").value;
      const plan = document.getElementById("badgePlanSel").value;
      const days = plan === "yearly" ? 365 : plan === "monthly" ? 30 : 7;
      const pLabel = PLAN_LABELS[plan] || "7 Days Plan";

      if (color === "false") {
        if (badgeCur === "false") return alert("Badge already inactive.");
        const prevAmt = u["Badge Last Amount"] || "0";
        const patch = { "Verified Badge": "false", "Badge Plan": "none", "Badge Expire At": "0" };
        await dbUpdate(`${USER_NODE}/${uid}`, patch);
        await pushHistory(uid, "Verified", `${BADGE_LABELS[badgeCur] || "Verified Badge"} Cancel by Admin`, prevAmt, "Cancel");
        Object.assign(ctx.users[uid], patch);
        return openInspector(uid);
      }

      const bTitle = BADGE_LABELS[color] || "Verified Badge";
      if (color === badgeCur && plan === String(u["Badge Plan"] || "") && bExp > Date.now()) {
        return alert(`${bTitle} (${pLabel}) already active!`);
      }

      const pKey = `${color[0].toUpperCase()}${color.slice(1)} ${plan[0].toUpperCase()}${plan.slice(1)} Price`;
      const fee = parseFee(planBuy[pKey]);
      if (fee <= 0) return alert("প্রাইস সেট করা নেই।");

      const curBal = parseFee(u["Withraw Balance"]);
      if (curBal < fee) return alert("ব্যালেন্স কম আছে।");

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
      Object.assign(ctx.users[uid], patch);
      openInspector(uid);
    });

    document.getElementById("applyCreatorBtn")?.addEventListener("click", async () => {
      const plan = document.getElementById("creatorPlanSel").value;
      const days = plan === "yearly" ? 365 : plan === "monthly" ? 30 : 7;
      const pLabel = PLAN_LABELS[plan] || "7 Days Plan";

      if (creatorCur === "true" && plan === String(u["Creator Plan"] || "") && cExp > Date.now()) {
        return alert(`Creator (${pLabel}) already active!`);
      }

      const fee = parseFee(planBuy[`Cr ${plan[0].toUpperCase()}${plan.slice(1)} Price`]);
      if (fee <= 0) return alert("Creator প্রাইস সেট করা নেই।");

      const limitVal = plan === "yearly"
        ? (planBuy["Yearly Post Limit"] || "0")
        : plan === "monthly" ? (planBuy["Monthly Post Limit"] || "0") : (planBuy["Weekly Post Limit"] || "0");

      const curBal = parseFee(u["Withraw Balance"]);
      if (curBal < fee) return alert("ব্যালেন্স কম আছে।");

      const newBal = String(Math.floor(curBal - fee));
      const exp = String(Date.now() + days * 86400000);
      const patch = {
        Creator: "true",
        "Creator Plan": plan,
        "Creator Last Amount": String(fee),
        "Creator Expire At": exp,
        "post limit": String(limitVal),
        "Withraw Balance": newBal
      };
      await dbUpdate(`${USER_NODE}/${uid}`, patch);
      await pushHistory(uid, "Creator", `Active for ${pLabel}`, String(fee), "Complete");
      Object.assign(ctx.users[uid], patch);
      openInspector(uid);
    });

    document.getElementById("lock16Btn")?.addEventListener("click", async () => {
      if (lockCur.toLowerCase() === "false" && lExp > Date.now()) {
        return alert("16 Days Withdraw Lock already active!");
      }
      const exp = String(Date.now() + 16 * 86400000);
      const patch = { "Withdraw Lock": "false", "Withdraw Lock Until": exp };
      await dbUpdate(`${USER_NODE}/${uid}`, patch);
      Object.assign(ctx.users[uid], patch);
      openInspector(uid);
    });
  }

  renderList();
}

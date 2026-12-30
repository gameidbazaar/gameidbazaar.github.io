import { OWNER_UID, safeGet, dbSet, dbRemove } from "./firebase-init.js";

const MODULES = [
  "users_view","withdraw_manage","deposit_manage","complaints_manage",
  "posts_moderate","app_config","apk_manage","buy_plan","users_ban"
];

const FIELDS = [
  "Frist Name","Last Name","Email","PIN","Number","Birth Day","Din","Gender",
  "Withraw Balance","Balance","Coins","Add Money Tk","Withdraw Tk",
  "Total Complaint","Total Add Money","Total Withraw","Total ID Buy","ID Post","post limit",
  "Followers","Following","Liked","Like","Review","Profile","status"
];

const SWITCH_KEYS = [
  "Account Active","Suspension","Device ID","Account Type","Creator",
  "Number Verified","Email Verified","AddMoney Lock","Withdraw Lock",
  "Buyer Lock","Chat Lock","Premium","fingerprint"
];

export async function initStaff() {
  const staffTab = document.getElementById("tab-staff");
  const uidInput = document.getElementById("staffUid");
  const roleSelect = document.getElementById("staffRole");
  const saveBtn = document.getElementById("saveStaffBtn");
  const msgEl = document.getElementById("staffMsg");
  const permsHost = document.getElementById("fieldPermsBox");

  let listHost = document.getElementById("staffListBox");
  if (!listHost) {
    listHost = document.createElement("div");
    listHost.id = "staffListBox";
    listHost.className = "mt-12";
    staffTab.appendChild(listHost);
  }

  permsHost.innerHTML = `
    <div class="card" style="grid-column:1/-1;">
      <div class="tag" style="margin-bottom:8px;">Modules</div>
      <div class="perm-box">
        ${MODULES.map(m => `<label class="perm-item"><span>${m}</span><input type="checkbox" data-mod="${m}" /></label>`).join("")}
      </div>
    </div>
    <div class="card" style="grid-column:1/-1;">
      <div class="tag" style="margin-bottom:8px;">Fields (V = View, E = Edit)</div>
      <div class="perm-box">
        ${FIELDS.map(f => `<div class="perm-item"><span>${f}</span><span class="row"><label><input type="checkbox" data-fv="${f}" />V</label><label><input type="checkbox" data-fe="${f}" />E</label></span></div>`).join("")}
      </div>
    </div>
    <div class="card" style="grid-column:1/-1;">
      <div class="tag" style="margin-bottom:8px;">Switches Edit</div>
      <div class="perm-box">
        ${SWITCH_KEYS.map(s => `<label class="perm-item"><span>${s}</span><input type="checkbox" data-sw="${s}" /></label>`).join("")}
      </div>
    </div>
  `;

  async function loadStaffIntoForm(uid) {
    const [r, mp, fp, sp] = await Promise.all([
      safeGet(`admin_roles/${uid}`),
      safeGet(`admin_permissions/${uid}`),
      safeGet(`admin_field_permissions/${uid}`),
      safeGet(`admin_switch_permissions/${uid}`)
    ]);
    uidInput.value = uid;
    if (r) roleSelect.value = r;
    MODULES.forEach(m => { const el = permsHost.querySelector(`[data-mod="${m}"]`); if (el) el.checked = !!mp?.[m]; });
    FIELDS.forEach(f => {
      const v = permsHost.querySelector(`[data-fv="${f}"]`);
      const e = permsHost.querySelector(`[data-fe="${f}"]`);
      if (v) v.checked = !!fp?.[f]?.view;
      if (e) e.checked = !!fp?.[f]?.edit;
    });
    SWITCH_KEYS.forEach(s => { const el = permsHost.querySelector(`[data-sw="${s}"]`); if (el) el.checked = !!sp?.[s]; });
  }

  async function renderStaffList() {
    const roles = (await safeGet("admin_roles")) || {};
    const entries = Object.entries(roles).filter(([uid]) => uid !== OWNER_UID);
    listHost.innerHTML = `<div class="tag" style="margin-bottom:8px;">Saved Staff (${entries.length})</div>` + (
      entries.length ? entries.map(([uid, r]) => `
        <div class="subbox">
          <div><b>${uid}</b><div class="muted">Role: ${r}</div></div>
          <div class="row">
            <button class="sm" data-load-staff="${uid}">Edit</button>
            <button class="bad sm" data-del-staff="${uid}">Remove</button>
          </div>
        </div>`).join("") : `<div class="muted">কোনো স্টাফ সেভ করা নেই।</div>`
    );

    listHost.querySelectorAll("[data-load-staff]").forEach(b => b.onclick = () => loadStaffIntoForm(b.dataset.loadStaff));
    listHost.querySelectorAll("[data-del-staff]").forEach(b => b.onclick = async () => {
      const uid = b.dataset.delStaff;
      await Promise.all([
        dbRemove(`admin_roles/${uid}`),
        dbRemove(`admin_permissions/${uid}`),
        dbRemove(`admin_field_permissions/${uid}`),
        dbRemove(`admin_switch_permissions/${uid}`)
      ]);
      msgEl.textContent = `${uid} রিমুভ করা হয়েছে।`;
      renderStaffList();
    });
  }

  saveBtn.onclick = async () => {
    const uid = uidInput.value.trim();
    const role = roleSelect.value;
    if (!uid || uid === OWNER_UID) return;

    const modObj = {};
    MODULES.forEach(m => { modObj[m] = !!permsHost.querySelector(`[data-mod="${m}"]`)?.checked; });

    const fieldObj = {};
    FIELDS.forEach(f => {
      const view = !!permsHost.querySelector(`[data-fv="${f}"]`)?.checked;
      const edit = view && !!permsHost.querySelector(`[data-fe="${f}"]`)?.checked;
      fieldObj[f] = { view, edit };
    });

    const swObj = {};
    SWITCH_KEYS.forEach(s => { swObj[s] = !!permsHost.querySelector(`[data-sw="${s}"]`)?.checked; });

    await Promise.all([
      dbSet(`admin_roles/${uid}`, role),
      dbSet(`admin_permissions/${uid}`, modObj),
      dbSet(`admin_field_permissions/${uid}`, fieldObj),
      dbSet(`admin_switch_permissions/${uid}`, swObj)
    ]);

    msgEl.textContent = `${uid} (${role}) এর পারমিশন সেভ হয়েছে।`;
    renderStaffList();
  };

  await renderStaffList();
}

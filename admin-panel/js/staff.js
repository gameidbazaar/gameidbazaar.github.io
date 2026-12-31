import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, createUserWithEmailAndPassword, signOut as secondarySignOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { OWNER_UID, firebaseConfig, safeGet, dbSet, dbRemove, logAdminAction } from "./firebase-init.js";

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

const PLAN_PERMS = [
  ["badge_plan", "Badge Subscription (7D/30D/365D)"],
  ["creator_plan", "Creator Subscription (7D/30D/365D)"],
  ["withdraw_lock", "Withdraw Lock Timer (16 Days)"],
  ["withdraw_all", "Withdraw: All History (Auto-Select All)"],
  ["withdraw_pending", "Withdraw: Pending (V = View, E = Send Processing)"],
  ["withdraw_processing", "Withdraw: Processing (V = View, E = Complete/Cancel)"],
  ["withdraw_complete", "Withdraw: Complete (V = View)"],
  ["withdraw_cancel", "Withdraw: Cancel (V = View)"],
  ["addmoney_all", "Add Money: All History (Auto-Select All)"],
  ["addmoney_pending", "Add Money: Pending (V = View, E = Send Processing)"],
  ["addmoney_processing", "Add Money: Processing (V = View, E = Complete/Cancel)"],
  ["addmoney_complete", "Add Money: Complete (V = View)"],
  ["addmoney_cancel", "Add Money: Cancel (V = View)"]
];

const WITHDRAW_CHILD_KEYS = ["withdraw_pending", "withdraw_processing", "withdraw_complete", "withdraw_cancel"];
const ADDMONEY_CHILD_KEYS = ["addmoney_pending", "addmoney_processing", "addmoney_complete", "addmoney_cancel"];

const ALL_MODS = Object.fromEntries(MODULES.map(m => [m, true]));
const ALL_FIELDS = Object.fromEntries(FIELDS.map(f => [f, { view: true, edit: true }]));
const ALL_SWITCHES = Object.fromEntries(SWITCH_KEYS.map(s => [s, true]));
const ALL_PLANS = {
  badge_plan: { view: true, edit: true },
  creator_plan: { view: true, edit: true },
  withdraw_lock: { view: true, edit: true },
  withdraw_all: { view: true, edit: true },
  withdraw_pending: { view: true, edit: true },
  withdraw_processing: { view: true, edit: true },
  withdraw_complete: { view: true, edit: false },
  withdraw_cancel: { view: true, edit: false },
  addmoney_all: { view: true, edit: true },
  addmoney_pending: { view: true, edit: true },
  addmoney_processing: { view: true, edit: true },
  addmoney_complete: { view: true, edit: false },
  addmoney_cancel: { view: true, edit: false }
};

const ROLE_PRESETS = {
  admin: {
    modules: ALL_MODS,
    fields: ALL_FIELDS,
    switches: ALL_SWITCHES,
    plans: ALL_PLANS
  },
  sub_admin: {
    modules: {
      users_view: true, withdraw_manage: true, deposit_manage: true,
      complaints_manage: true, posts_moderate: true, app_config: false,
      apk_manage: false, buy_plan: false, users_ban: true
    },
    fields: {
      ...Object.fromEntries(FIELDS.map(f => [f, { view: true, edit: false }])),
      "Frist Name": { view: true, edit: true },
      "Last Name": { view: true, edit: true },
      "Birth Day": { view: true, edit: true },
      "status": { view: true, edit: true }
    },
    switches: {
      "Account Active": true, "Suspension": true, "Creator": true, "Withdraw Lock": true
    },
    plans: {
      badge_plan: { view: true, edit: true },
      creator_plan: { view: true, edit: true },
      withdraw_lock: { view: true, edit: true },
      withdraw_all: { view: true, edit: true },
      withdraw_pending: { view: true, edit: true },
      withdraw_processing: { view: true, edit: true },
      withdraw_complete: { view: true, edit: false },
      withdraw_cancel: { view: true, edit: false },
      addmoney_all: { view: true, edit: true },
      addmoney_pending: { view: true, edit: true },
      addmoney_processing: { view: true, edit: true },
      addmoney_complete: { view: true, edit: false },
      addmoney_cancel: { view: true, edit: false }
    }
  },
  manager: {
    modules: {
      users_view: true, withdraw_manage: true, deposit_manage: true,
      complaints_manage: false, posts_moderate: false, app_config: false,
      apk_manage: false, buy_plan: false, users_ban: false
    },
    fields: {
      "Frist Name": { view: true, edit: false },
      "Last Name": { view: true, edit: false },
      "Email": { view: true, edit: false },
      "Number": { view: true, edit: false },
      "Withraw Balance": { view: true, edit: true },
      "Balance": { view: true, edit: true },
      "Add Money Tk": { view: true, edit: false },
      "Withdraw Tk": { view: true, edit: false }
    },
    switches: {
      "AddMoney Lock": true, "Withdraw Lock": true
    },
    plans: {
      badge_plan: { view: true, edit: false },
      creator_plan: { view: true, edit: false },
      withdraw_lock: { view: true, edit: false },
      withdraw_all: { view: true, edit: false },
      withdraw_pending: { view: true, edit: false },
      withdraw_processing: { view: true, edit: false },
      withdraw_complete: { view: true, edit: false },
      withdraw_cancel: { view: true, edit: false },
      addmoney_all: { view: true, edit: false },
      addmoney_pending: { view: true, edit: false },
      addmoney_processing: { view: true, edit: false },
      addmoney_complete: { view: true, edit: false },
      addmoney_cancel: { view: true, edit: false }
    }
  },
  moderator: {
    modules: {
      users_view: true, withdraw_manage: false, deposit_manage: false,
      complaints_manage: true, posts_moderate: true, app_config: false,
      apk_manage: false, buy_plan: false, users_ban: false
    },
    fields: {
      "Frist Name": { view: true, edit: true },
      "Last Name": { view: true, edit: true },
      "Birth Day": { view: true, edit: true },
      "Email": { view: true, edit: false },
      "status": { view: true, edit: true }
    },
    switches: {
      "Suspension": true, "Chat Lock": true
    },
    plans: {
      badge_plan: { view: false, edit: false },
      creator_plan: { view: false, edit: false },
      withdraw_lock: { view: false, edit: false },
      withdraw_all: { view: false, edit: false },
      withdraw_pending: { view: false, edit: false },
      withdraw_processing: { view: false, edit: false },
      withdraw_complete: { view: false, edit: false },
      withdraw_cancel: { view: false, edit: false },
      addmoney_all: { view: false, edit: false },
      addmoney_pending: { view: false, edit: false },
      addmoney_processing: { view: false, edit: false },
      addmoney_complete: { view: false, edit: false },
      addmoney_cancel: { view: false, edit: false }
    }
  }
};

function getSecondaryAuth() {
  if (!firebaseConfig) throw new Error("Firebase config পাওয়া যায়নি।");
  const existing = getApps().find((a) => a.name === "StaffCreator");
  const secondaryApp = existing || initializeApp(firebaseConfig, "StaffCreator");
  return getAuth(secondaryApp);
}

export async function initStaff() {
  const staffTab = document.getElementById("tab-staff");
  if (!staffTab) return;

  staffTab.innerHTML = `
    <div class="row between">
      <h3>Staff Accounts & Permissions</h3>
      <span id="staffModeTag" class="tag">Create Mode</span>
    </div>

    <div id="createStaffCard" class="card mt-12">
      <div class="tag" style="margin-bottom:8px;">নতুন স্টাফ অ্যাকাউন্ট তৈরি</div>
      <div class="grid2">
        <label>Name <input id="newStaffName" placeholder="স্টাফের নাম" /></label>
        <label>Role (Auto-Suggest)
          <select id="staffRoleSelect">
            <option value="admin">Admin</option>
            <option value="sub_admin">Sub-Admin</option>
            <option value="manager">Manager</option>
            <option value="moderator">Moderator</option>
          </select>
        </label>
        <label>Email <input id="newStaffEmail" type="email" placeholder="staff@domain.com" /></label>
        <label>Password <input id="newStaffPass" type="password" placeholder="কমপক্ষে ৬ অক্ষর" /></label>
      </div>
    </div>

    <div id="editStaffBanner" class="card mt-12 hidden">
      <div class="row between">
        <div>
          <div class="tag">Edit Mode</div>
          <div id="editingStaffInfo" class="mt-10" style="font-weight:700;"></div>
        </div>
        <button id="cancelEditStaffBtn" class="sec sm">Cancel Edit</button>
      </div>
    </div>

    <div id="staffPermsHost" class="mt-12"></div>

    <div class="row mt-12">
      <button id="submitStaffBtn" class="ok sm">Create & Save Staff</button>
      <div id="staffMsg" class="msg" style="margin-top:0;"></div>
    </div>

    <div id="staffListBox" class="mt-12"></div>
  `;

  const modeTag = document.getElementById("staffModeTag");
  const createCard = document.getElementById("createStaffCard");
  const editBanner = document.getElementById("editStaffBanner");
  const editingInfo = document.getElementById("editingStaffInfo");
  const cancelEditBtn = document.getElementById("cancelEditStaffBtn");

  const nameInput = document.getElementById("newStaffName");
  const roleSelect = document.getElementById("staffRoleSelect");
  const emailInput = document.getElementById("newStaffEmail");
  const passInput = document.getElementById("newStaffPass");
  const permsHost = document.getElementById("staffPermsHost");
  const submitBtn = document.getElementById("submitStaffBtn");
  const msgEl = document.getElementById("staffMsg");
  const listHost = document.getElementById("staffListBox");

  let editingUid = null;
  let editingProfile = null;

  permsHost.innerHTML = `
    <div class="card">
      <div class="tag" style="margin-bottom:8px;">Modules</div>
      <div class="perm-box">
        ${MODULES.map(m => `<label class="perm-item"><span>${m}</span><input type="checkbox" data-mod="${m}" /></label>`).join("")}
      </div>
    </div>
    <div class="card">
      <div class="tag" style="margin-bottom:8px;">Plan, Lock, Withdraw & Add Money Permissions (V = View, E = Edit)</div>
      <div class="perm-box">
        ${PLAN_PERMS.map(([k, lbl]) => `<div class="perm-item"><span>${lbl}</span><span class="row"><label><input type="checkbox" data-pv="${k}" />V</label><label><input type="checkbox" data-pe="${k}" />E</label></span></div>`).join("")}
      </div>
    </div>
    <div class="card">
      <div class="tag" style="margin-bottom:8px;">Fields (V = View, E = Edit)</div>
      <div class="perm-box">
        ${FIELDS.map(f => `<div class="perm-item"><span>${f}</span><span class="row"><label><input type="checkbox" data-fv="${f}" />V</label><label><input type="checkbox" data-fe="${f}" />E</label></span></div>`).join("")}
      </div>
    </div>
    <div class="card">
      <div class="tag" style="margin-bottom:8px;">Switches Edit</div>
      <div class="perm-box">
        ${SWITCH_KEYS.map(s => `<label class="perm-item"><span>${s}</span><input type="checkbox" data-sw="${s}" /></label>`).join("")}
      </div>
    </div>
  `;

  // All History টিক দিলে সবগুলো অটো টিক হবে
  function bindAutoSelect(allKey, childKeys) {
    const allV = permsHost.querySelector(`[data-pv="${allKey}"]`);
    const allE = permsHost.querySelector(`[data-pe="${allKey}"]`);
    if (allV) {
      allV.addEventListener("change", () => {
        const checked = allV.checked;
        childKeys.forEach((ck) => {
          const cv = permsHost.querySelector(`[data-pv="${ck}"]`);
          if (cv) cv.checked = checked;
          if (!checked) {
            const ce = permsHost.querySelector(`[data-pe="${ck}"]`);
            if (ce) ce.checked = false;
          }
        });
        if (!checked && allE) allE.checked = false;
      });
    }
    if (allE) {
      allE.addEventListener("change", () => {
        const checked = allE.checked;
        if (checked && allV) allV.checked = true;
        childKeys.forEach((ck) => {
          const cv = permsHost.querySelector(`[data-pv="${ck}"]`);
          const ce = permsHost.querySelector(`[data-pe="${ck}"]`);
          if (checked && cv) cv.checked = true;
          if (ce && (ck.endsWith("_pending") || ck.endsWith("_processing"))) {
            ce.checked = checked;
          }
        });
      });
    }
  }

  bindAutoSelect("withdraw_all", WITHDRAW_CHILD_KEYS);
  bindAutoSelect("addmoney_all", ADDMONEY_CHILD_KEYS);

  function applyPreset(roleKey) {
    const preset = ROLE_PRESETS[roleKey] || ROLE_PRESETS.moderator;
    MODULES.forEach(m => {
      const el = permsHost.querySelector(`[data-mod="${m}"]`);
      if (el) el.checked = !!preset.modules?.[m];
    });
    PLAN_PERMS.forEach(([k]) => {
      const pp = preset.plans?.[k] || { view: false, edit: false };
      const v = permsHost.querySelector(`[data-pv="${k}"]`);
      const e = permsHost.querySelector(`[data-pe="${k}"]`);
      if (v) v.checked = !!pp.view;
      if (e) e.checked = !!pp.view && !!pp.edit;
    });
    FIELDS.forEach(f => {
      const fp = preset.fields?.[f] || { view: false, edit: false };
      const v = permsHost.querySelector(`[data-fv="${f}"]`);
      const e = permsHost.querySelector(`[data-fe="${f}"]`);
      if (v) v.checked = !!fp.view;
      if (e) e.checked = !!fp.view && !!fp.edit;
    });
    SWITCH_KEYS.forEach(s => {
      const el = permsHost.querySelector(`[data-sw="${s}"]`);
      if (el) el.checked = !!preset.switches?.[s];
    });
  }

  function readPerms() {
    const modObj = {};
    MODULES.forEach(m => { modObj[m] = !!permsHost.querySelector(`[data-mod="${m}"]`)?.checked; });

    const planObj = {};
    PLAN_PERMS.forEach(([k]) => {
      const view = !!permsHost.querySelector(`[data-pv="${k}"]`)?.checked;
      const edit = view && !!permsHost.querySelector(`[data-pe="${k}"]`)?.checked;
      planObj[k] = { view, edit };
    });

    const fieldObj = {};
    FIELDS.forEach(f => {
      const view = !!permsHost.querySelector(`[data-fv="${f}"]`)?.checked;
      const edit = view && !!permsHost.querySelector(`[data-fe="${f}"]`)?.checked;
      fieldObj[f] = { view, edit };
    });

    const swObj = {};
    SWITCH_KEYS.forEach(s => { swObj[s] = !!permsHost.querySelector(`[data-sw="${s}"]`)?.checked; });

    return { modObj, planObj, fieldObj, swObj };
  }

  function setCreateMode() {
    editingUid = null;
    editingProfile = null;
    modeTag.textContent = "Create Mode";
    createCard.classList.remove("hidden");
    editBanner.classList.add("hidden");
    submitBtn.textContent = "Create & Save Staff";
    nameInput.value = "";
    emailInput.value = "";
    passInput.value = "";
    roleSelect.value = "admin";
    applyPreset("admin");
  }

  async function enterEditMode(uid) {
    const [roleVal, prof, mp, pp, fp, sp] = await Promise.all([
      safeGet(`admin_roles/${uid}`),
      safeGet(`admin_profiles/${uid}`),
      safeGet(`admin_permissions/${uid}`),
      safeGet(`admin_plan_permissions/${uid}`),
      safeGet(`admin_field_permissions/${uid}`),
      safeGet(`admin_switch_permissions/${uid}`)
    ]);

    editingUid = uid;
    editingProfile = prof || {};
    modeTag.textContent = "Edit Mode";

    createCard.classList.add("hidden");
    editBanner.classList.remove("hidden");
    editingInfo.textContent = `${editingProfile.name || uid} (${editingProfile.email || "no-email"})`;
    submitBtn.textContent = "Save Changes";

    roleSelect.value = ROLE_PRESETS[roleVal] ? roleVal : "moderator";

    MODULES.forEach(m => {
      const el = permsHost.querySelector(`[data-mod="${m}"]`);
      if (el) el.checked = mp ? !!mp[m] : !!ROLE_PRESETS[roleSelect.value]?.modules?.[m];
    });
    PLAN_PERMS.forEach(([k]) => {
      const v = permsHost.querySelector(`[data-pv="${k}"]`);
      const e = permsHost.querySelector(`[data-pe="${k}"]`);
      if (v) v.checked = !!pp?.[k]?.view;
      if (e) e.checked = !!pp?.[k]?.edit;
    });
    FIELDS.forEach(f => {
      const v = permsHost.querySelector(`[data-fv="${f}"]`);
      const e = permsHost.querySelector(`[data-fe="${f}"]`);
      if (v) v.checked = !!fp?.[f]?.view;
      if (e) e.checked = !!fp?.[f]?.edit;
    });
    SWITCH_KEYS.forEach(s => {
      const el = permsHost.querySelector(`[data-sw="${s}"]`);
      if (el) el.checked = !!sp?.[s];
    });

    msgEl.textContent = "";
    staffTab.scrollIntoView({ behavior: "smooth" });
  }

  async function renderStaffList() {
    const [roles, profiles] = await Promise.all([
      safeGet("admin_roles"),
      safeGet("admin_profiles")
    ]);
    const entries = Object.entries(roles || {}).filter(([uid]) => uid !== OWNER_UID);

    listHost.innerHTML = `<div class="tag" style="margin-bottom:8px;">Staff List (${entries.length})</div>` + (
      entries.length ? entries.map(([uid, roleVal]) => {
        const p = profiles?.[uid] || {};
        return `
          <div class="subbox">
            <div>
              <b>${p.name || p.email || uid}</b>
              <div class="muted">${p.email ? `${p.email} • ` : ""}Role: ${roleVal}</div>
            </div>
            <div class="row">
              <button class="sm" data-edit-staff="${uid}">Edit</button>
              <button class="bad sm" data-del-staff="${uid}">Remove</button>
            </div>
          </div>`;
      }).join("") : `<div class="muted">কোনো স্টাফ তৈরি করা হয়নি।</div>`
    );

    listHost.querySelectorAll("[data-edit-staff]").forEach(btn => {
      btn.onclick = () => enterEditMode(btn.dataset.editStaff);
    });

    listHost.querySelectorAll("[data-del-staff]").forEach(btn => {
      btn.onclick = async () => {
        const uid = btn.dataset.delStaff;
        await Promise.all([
          dbRemove(`admin_roles/${uid}`),
          dbRemove(`admin_profiles/${uid}`),
          dbRemove(`admin_permissions/${uid}`),
          dbRemove(`admin_plan_permissions/${uid}`),
          dbRemove(`admin_field_permissions/${uid}`),
          dbRemove(`admin_switch_permissions/${uid}`)
        ]);
        await logAdminAction("staff_remove", uid);
        msgEl.textContent = "স্টাফ রিমুভ করা হয়েছে।";
        if (editingUid === uid) setCreateMode();
        await renderStaffList();
      };
    });
  }

  roleSelect.onchange = () => {
    if (!editingUid) applyPreset(roleSelect.value);
  };

  cancelEditBtn.onclick = () => {
    setCreateMode();
    msgEl.textContent = "";
  };

  submitBtn.onclick = async () => {
    const roleVal = roleSelect.value;
    const { modObj, planObj, fieldObj, swObj } = readPerms();
    submitBtn.disabled = true;

    try {
      if (editingUid) {
        await Promise.all([
          dbSet(`admin_roles/${editingUid}`, roleVal),
          dbSet(`admin_profiles/${editingUid}`, {
            ...(editingProfile || {}),
            role: roleVal,
            updatedAt: Date.now()
          }),
          dbSet(`admin_permissions/${editingUid}`, modObj),
          dbSet(`admin_plan_permissions/${editingUid}`, planObj),
          dbSet(`admin_field_permissions/${editingUid}`, fieldObj),
          dbSet(`admin_switch_permissions/${editingUid}`, swObj)
        ]);
        await logAdminAction("staff_update", editingUid, { role: roleVal });
        msgEl.textContent = "পারমিশন আপডেট হয়েছে।";
        setCreateMode();
      } else {
        const nameVal = nameInput.value.trim();
        const emailVal = emailInput.value.trim();
        const passVal = passInput.value;

        if (!emailVal || passVal.length < 6) {
          msgEl.textContent = "সঠিক Email এবং কমপক্ষে ৬ অক্ষরের Password দিন।";
          return;
        }

        msgEl.textContent = "অ্যাকাউন্ট তৈরি হচ্ছে...";
        const secAuth = getSecondaryAuth();
        const cred = await createUserWithEmailAndPassword(secAuth, emailVal, passVal);
        const newUid = cred.user.uid;
        await secondarySignOut(secAuth);

        await Promise.all([
          dbSet(`admin_roles/${newUid}`, roleVal),
          dbSet(`admin_profiles/${newUid}`, {
            name: nameVal || emailVal,
            email: emailVal,
            role: roleVal,
            createdAt: Date.now()
          }),
          dbSet(`admin_permissions/${newUid}`, modObj),
          dbSet(`admin_plan_permissions/${newUid}`, planObj),
          dbSet(`admin_field_permissions/${newUid}`, fieldObj),
          dbSet(`admin_switch_permissions/${newUid}`, swObj)
        ]);

        await logAdminAction("staff_create", newUid, { role: roleVal, email: emailVal });
        msgEl.textContent = "নতুন স্টাফ তৈরি ও পারমিশন সেভ হয়েছে।";
        setCreateMode();
      }

      await renderStaffList();
    } catch (err) {
      msgEl.textContent = err?.message || "সেভ করতে সমস্যা হয়েছে।";
    } finally {
      submitBtn.disabled = false;
    }
  };

  setCreateMode();
  await renderStaffList();
}

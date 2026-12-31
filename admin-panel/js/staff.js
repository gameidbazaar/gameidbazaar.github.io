import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, createUserWithEmailAndPassword, signOut as secondarySignOut } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { OWNER_UID, firebaseConfig, safeGet, dbSet, dbRemove, logAdminAction } from "./firebase-init.js";

const MODULES = [
  ["users_view", "Users View"],
  ["withdraw_manage", "Withdraw View"],
  ["deposit_manage", "Add Money View"],
  ["complaints_manage", "Complaints View"],
  ["posts_moderate", "Posts View"],
  ["app_config", "App Config"],
  ["apk_manage", "APK Manage"],
  ["buy_plan", "Buy Plan"],
  ["users_ban", "Users Ban"]
];

const MODULE_KEYS = MODULES.map(([k]) => k);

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

const POST_TAB_PERMS = [
  ["posts_all", "Posts: All Tab"],
  ["posts_pending", "Posts: Pending Tab"],
  ["posts_approved", "Posts: Approved Tab"]
];

const POST_ACTION_PERMS = [
  ["post_act_approve", "Approve বাটন দেখানো ও ব্যবহার"],
  ["post_act_pending", "Pending বাটন দেখানো ও ব্যবহার"],
  ["post_act_manage", "Manage বাটন দেখানো ও ব্যবহার"],
  ["post_act_delete", "Delete বাটন দেখানো ও ব্যবহার"]
];

const POST_FIELD_PERMS = [
  ["pf_status", "স্ট্যাটাস (Status)"],
  ["pf_title", "টাইটেল (Title)"],
  ["pf_price", "বিক্রয় মূল্য (Price)"],
  ["pf_discount", "ডিসকাউন্ট (Discount)"],
  ["pf_cat", "গেম নাম (Category)"],
  ["pf_name", "আইডি নাম (In-Game Name)"],
  ["pf_uid", "আইডি কোড (Game UID)"],
  ["pf_level", "লেভেল (Level)"],
  ["pf_region", "অঞ্চল (Region)"],
  ["pf_phone", "ফোন নাম্বার (Phone)"],
  ["pf_banner", "ব্যানার লিংক (Banner)"],
  ["pf_video", "ভিডিও লিংক (Video)"]
];

const WITHDRAW_PERMS = [
  ["withdraw_all", "Withdraw: All"],
  ["withdraw_pending", "Withdraw: Pending"],
  ["withdraw_processing", "Withdraw: Processing"],
  ["withdraw_complete", "Withdraw: Complete"],
  ["withdraw_cancel", "Withdraw: Cancel"]
];

const ADDMONEY_PERMS = [
  ["addmoney_all", "Add Money: All"],
  ["addmoney_pending", "Add Money: Pending"],
  ["addmoney_processing", "Add Money: Processing"],
  ["addmoney_complete", "Add Money: Complete"],
  ["addmoney_cancel", "Add Money: Cancel"]
];

const OTHER_PLAN_PERMS = [
  ["badge_plan", "Badge Subscription"],
  ["creator_plan", "Creator Subscription"],
  ["withdraw_lock", "Withdraw Lock Timer"]
];

const ALL_VE_KEYS = [
  ...OTHER_PLAN_PERMS,
  ...POST_TAB_PERMS,
  ...POST_FIELD_PERMS,
  ...WITHDRAW_PERMS,
  ...ADDMONEY_PERMS
].map(([k]) => k);

const POST_CHILD_KEYS = ["posts_pending", "posts_approved"];
const WITHDRAW_CHILD_KEYS = ["withdraw_pending", "withdraw_processing", "withdraw_complete", "withdraw_cancel"];
const ADDMONEY_CHILD_KEYS = ["addmoney_pending", "addmoney_processing", "addmoney_complete", "addmoney_cancel"];

const ALL_MODS = Object.fromEntries(MODULE_KEYS.map((m) => [m, true]));
const ALL_FIELDS = Object.fromEntries(FIELDS.map((f) => [f, { view: true, edit: true }]));
const ALL_SWITCHES = Object.fromEntries(SWITCH_KEYS.map((s) => [s, true]));
const ALL_POST_ACTS = Object.fromEntries(POST_ACTION_PERMS.map(([k]) => [k, true]));

const ALL_PLANS = {
  ...Object.fromEntries(ALL_VE_KEYS.map((k) => [k, { view: true, edit: true }])),
  withdraw_complete: { view: true, edit: false },
  withdraw_cancel: { view: true, edit: false },
  addmoney_complete: { view: true, edit: false },
  addmoney_cancel: { view: true, edit: false },
  ...Object.fromEntries(POST_ACTION_PERMS.map(([k]) => [k, { view: true, edit: true }]))
};

const ROLE_PRESETS = {
  admin: {
    modules: ALL_MODS,
    fields: ALL_FIELDS,
    switches: ALL_SWITCHES,
    plans: ALL_PLANS,
    postActions: ALL_POST_ACTS
  },
  sub_admin: {
    modules: {
      users_view: true, withdraw_manage: true, deposit_manage: true,
      complaints_manage: true, posts_moderate: true, app_config: false,
      apk_manage: false, buy_plan: false, users_ban: true
    },
    fields: {
      ...Object.fromEntries(FIELDS.map((f) => [f, { view: true, edit: false }])),
      "Frist Name": { view: true, edit: true },
      "Last Name": { view: true, edit: true },
      "Birth Day": { view: true, edit: true },
      "status": { view: true, edit: true }
    },
    switches: {
      "Account Active": true, "Suspension": true, "Creator": true, "Withdraw Lock": true
    },
    plans: { ...ALL_PLANS },
    postActions: { ...ALL_POST_ACTS }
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
      ...Object.fromEntries(ALL_VE_KEYS.map((k) => [k, { view: false, edit: false }])),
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
    },
    postActions: {
      post_act_approve: false,
      post_act_pending: false,
      post_act_manage: false,
      post_act_delete: false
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
      ...Object.fromEntries(ALL_VE_KEYS.map((k) => [k, { view: false, edit: false }])),
      posts_all: { view: true, edit: true },
      posts_pending: { view: true, edit: true },
      posts_approved: { view: true, edit: false },
      pf_title: { view: true, edit: false },
      pf_price: { view: true, edit: false },
      pf_uid: { view: true, edit: false },
      pf_status: { view: true, edit: true }
    },
    postActions: {
      post_act_approve: true,
      post_act_pending: true,
      post_act_manage: false,
      post_act_delete: false
    }
  }
};

function injectStaffStyles() {
  const existing = document.getElementById("staff-premium-styles");
  if (existing) existing.remove();
  const style = document.createElement("style");
  style.id = "staff-premium-styles";
  style.textContent = `
    .stf-section-box {
      background: #ffffff;
      border: 1px solid #e2e8f0;
      border-radius: 16px;
      padding: 14px 16px;
      margin-bottom: 14px;
      box-shadow: 0 6px 18px rgba(15, 23, 42, 0.04);
    }
    .stf-box-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding-bottom: 10px;
      margin-bottom: 12px;
      border-bottom: 1px solid #f1f5f9;
      flex-wrap: wrap;
    }
    .stf-box-title {
      font-size: 14px;
      font-weight: 800;
      color: #0f172a;
      display: flex;
      align-items: center;
      gap: 7px;
    }
    .stf-box-sub {
      font-size: 11px;
      color: #64748b;
      font-weight: 600;
    }
    .stf-box-post { border-top: 3px solid #0284c7; }
    .stf-box-withdraw { border-top: 3px solid #d97706; }
    .stf-box-addmoney { border-top: 3px solid #059669; }
    .stf-box-mods { border-top: 3px solid #7c3aed; }
    .stf-box-fields { border-top: 3px solid #334155; }
    .stf-sub-label {
      font-size: 11.5px;
      font-weight: 800;
      color: #475569;
      margin: 12px 0 8px;
      text-transform: uppercase;
      letter-spacing: 0.35px;
    }
    .stf-ve-wrap {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      flex-shrink: 0;
    }
    .stf-ve-wrap label {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 12px;
      font-weight: 700;
      color: #334155;
      cursor: pointer;
    }
    .stf-perm-item {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      padding: 8px 11px;
      border-radius: 10px;
      font-size: 12.5px;
      font-weight: 600;
      color: #0f172a;
    }
    .stf-perm-item input[type="checkbox"] {
      width: 16px;
      height: 16px;
      accent-color: #0284c7;
      cursor: pointer;
    }
    .stf-post-act-item {
      background: #f0f9ff;
      border-color: #bae6fd;
    }
  `;
  document.head.appendChild(style);
}

function getSecondaryAuth() {
  if (!firebaseConfig) throw new Error("Firebase config পাওয়া যায়নি।");
  const existing = getApps().find((a) => a.name === "StaffCreator");
  const secondaryApp = existing || initializeApp(firebaseConfig, "StaffCreator");
  return getAuth(secondaryApp);
}

export async function initStaff() {
  injectStaffStyles();
  const staffTab = document.getElementById("tab-staff");
  if (!staffTab) return;

  staffTab.innerHTML = `
    <div class="row between">
      <h3>Staff Accounts &amp; Permissions</h3>
      <span id="staffModeTag" class="tag">Create Mode</span>
    </div>

    <div id="createStaffCard" class="stf-section-box mt-12">
      <div class="stf-box-head">
        <div class="stf-box-title">👤 নতুন স্টাফ অ্যাকাউন্ট তৈরি</div>
        <div class="stf-box-sub">ইমেইল ও পাসওয়ার্ড দিয়ে স্টাফ যুক্ত করুন</div>
      </div>
      <div class="grid2">
        <label>Name <input id="newStaffName" placeholder="স্টাফের নাম" /></label>
        <label>Role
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

    <div id="editStaffBanner" class="stf-section-box mt-12 hidden" style="border-top:3px solid #0284c7;">
      <div class="row between">
        <div>
          <div class="tag">Edit Mode</div>
          <div id="editingStaffInfo" class="mt-10" style="font-weight:800;font-size:15px;"></div>
        </div>
        <button id="cancelEditStaffBtn" class="sec sm" type="button">Cancel Edit</button>
      </div>
    </div>

    <div id="staffPermsHost" class="mt-12"></div>

    <div class="row mt-12">
      <button id="submitStaffBtn" class="ok sm" type="button">Create &amp; Save Staff</button>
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

  const renderVERow = ([k, lbl]) => `
    <div class="stf-perm-item">
      <span>${lbl}</span>
      <span class="stf-ve-wrap">
        <label><input type="checkbox" data-pv="${k}" />V</label>
        <label><input type="checkbox" data-pe="${k}" />E</label>
      </span>
    </div>
  `;

  permsHost.innerHTML = `
    <div class="stf-section-box stf-box-mods">
      <div class="stf-box-head">
        <div class="stf-box-title">🧩 Modules Access</div>
        <div class="stf-box-sub">সাইডবারে কোন ট্যাবগুলো দেখাবে</div>
      </div>
      <div class="perm-box">
        ${MODULES.map(([k, lbl]) => `<label class="stf-perm-item"><span>${lbl}</span><input type="checkbox" data-mod="${k}" /></label>`).join("")}
      </div>
    </div>

    <div class="stf-section-box stf-box-post">
      <div class="stf-box-head">
        <div class="stf-box-title">📝 Posts Control Permissions</div>
        <div class="stf-box-sub">V = দেখবে, E = এডিট করতে পারবে (টিক না থাকলে পুরোপুরি হাইড থাকবে)</div>
      </div>
      <div class="stf-sub-label">ট্যাব অ্যাক্সেস</div>
      <div class="perm-box">${POST_TAB_PERMS.map(renderVERow).join("")}</div>

      <div class="stf-sub-label">বাটন অ্যাক্সেস (শুধু টিক দেওয়া বাটনই স্টাফ দেখতে পারবে)</div>
      <div class="perm-box">
        ${POST_ACTION_PERMS.map(([k, lbl]) => `<label class="stf-perm-item stf-post-act-item"><span>${lbl}</span><input type="checkbox" data-pa="${k}" /></label>`).join("")}
      </div>

      <div class="stf-sub-label">Manage পপ-আপ ফিল্ড পারমিশন (V = দেখা, E = পরিবর্তন করা)</div>
      <div class="perm-box">${POST_FIELD_PERMS.map(renderVERow).join("")}</div>
    </div>

    <div class="stf-section-box stf-box-withdraw">
      <div class="stf-box-head">
        <div class="stf-box-title">💸 Withdraw Control Permissions</div>
        <div class="stf-box-sub">উইথড্র রিকোয়েস্টের জন্য আলাদা বক্স (V = View, E = Edit)</div>
      </div>
      <div class="perm-box">${WITHDRAW_PERMS.map(renderVERow).join("")}</div>
    </div>

    <div class="stf-section-box stf-box-addmoney">
      <div class="stf-box-head">
        <div class="stf-box-title">💰 Add Money Control Permissions</div>
        <div class="stf-box-sub">অ্যাড মানি রিকোয়েস্টের জন্য আলাদা বক্স (V = View, E = Edit)</div>
      </div>
      <div class="perm-box">${ADDMONEY_PERMS.map(renderVERow).join("")}</div>
    </div>

    <div class="stf-section-box">
      <div class="stf-box-head">
        <div class="stf-box-title">⚙️ Plans &amp; Timer Permissions</div>
        <div class="stf-box-sub">Badge, Creator ও Withdraw Lock Timer</div>
      </div>
      <div class="perm-box">${OTHER_PLAN_PERMS.map(renderVERow).join("")}</div>
    </div>

    <div class="stf-section-box stf-box-fields">
      <div class="stf-box-head">
        <div class="stf-box-title">👥 User Profile Fields (V = View, E = Edit)</div>
        <div class="stf-box-sub">ইউজার প্রোফাইলের তথ্য দেখার ও এডিট করার নিয়ন্ত্রণ</div>
      </div>
      <div class="perm-box">
        ${FIELDS.map((f) => `<div class="stf-perm-item"><span>${f}</span><span class="stf-ve-wrap"><label><input type="checkbox" data-fv="${f}" />V</label><label><input type="checkbox" data-fe="${f}" />E</label></span></div>`).join("")}
      </div>
    </div>

    <div class="stf-section-box">
      <div class="stf-box-head">
        <div class="stf-box-title">🔘 Switches Control</div>
        <div class="stf-box-sub">ইউজার অ্যাকাউন্টের সুইচ/লক কন্ট্রোল</div>
      </div>
      <div class="perm-box">
        ${SWITCH_KEYS.map((s) => `<label class="stf-perm-item"><span>${s}</span><input type="checkbox" data-sw="${s}" /></label>`).join("")}
      </div>
    </div>
  `;

  function bindAutoSelect(allKey, childKeys, editAllChildren = false) {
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
          if (ce && (editAllChildren || ck.endsWith("_pending") || ck.endsWith("_processing"))) {
            ce.checked = checked;
          }
        });
      });
    }
  }

  bindAutoSelect("posts_all", POST_CHILD_KEYS, true);
  bindAutoSelect("withdraw_all", WITHDRAW_CHILD_KEYS, false);
  bindAutoSelect("addmoney_all", ADDMONEY_CHILD_KEYS, false);

  function applyPreset(roleKey) {
    const preset = ROLE_PRESETS[roleKey] || ROLE_PRESETS.moderator;
    MODULE_KEYS.forEach((m) => {
      const el = permsHost.querySelector(`[data-mod="${m}"]`);
      if (el) el.checked = !!preset.modules?.[m];
    });
    ALL_VE_KEYS.forEach((k) => {
      const pp = preset.plans?.[k] || { view: false, edit: false };
      const v = permsHost.querySelector(`[data-pv="${k}"]`);
      const e = permsHost.querySelector(`[data-pe="${k}"]`);
      if (v) v.checked = !!pp.view;
      if (e) e.checked = !!pp.view && !!pp.edit;
    });
    POST_ACTION_PERMS.forEach(([k]) => {
      const el = permsHost.querySelector(`[data-pa="${k}"]`);
      if (el) el.checked = !!preset.postActions?.[k];
    });
    FIELDS.forEach((f) => {
      const fp = preset.fields?.[f] || { view: false, edit: false };
      const v = permsHost.querySelector(`[data-fv="${f}"]`);
      const e = permsHost.querySelector(`[data-fe="${f}"]`);
      if (v) v.checked = !!fp.view;
      if (e) e.checked = !!fp.view && !!fp.edit;
    });
    SWITCH_KEYS.forEach((s) => {
      const el = permsHost.querySelector(`[data-sw="${s}"]`);
      if (el) el.checked = !!preset.switches?.[s];
    });
  }

  function readPerms() {
    const modObj = {};
    MODULE_KEYS.forEach((m) => { modObj[m] = !!permsHost.querySelector(`[data-mod="${m}"]`)?.checked; });

    const planObj = {};
    ALL_VE_KEYS.forEach((k) => {
      const view = !!permsHost.querySelector(`[data-pv="${k}"]`)?.checked;
      const edit = view && !!permsHost.querySelector(`[data-pe="${k}"]`)?.checked;
      planObj[k] = { view, edit };
    });
    POST_ACTION_PERMS.forEach(([k]) => {
      const checked = !!permsHost.querySelector(`[data-pa="${k}"]`)?.checked;
      planObj[k] = { view: checked, edit: checked };
    });

    const fieldObj = {};
    FIELDS.forEach((f) => {
      const view = !!permsHost.querySelector(`[data-fv="${f}"]`)?.checked;
      const edit = view && !!permsHost.querySelector(`[data-fe="${f}"]`)?.checked;
      fieldObj[f] = { view, edit };
    });

    const swObj = {};
    SWITCH_KEYS.forEach((s) => { swObj[s] = !!permsHost.querySelector(`[data-sw="${s}"]`)?.checked; });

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

    MODULE_KEYS.forEach((m) => {
      const el = permsHost.querySelector(`[data-mod="${m}"]`);
      if (el) el.checked = mp ? !!mp[m] : !!ROLE_PRESETS[roleSelect.value]?.modules?.[m];
    });
    ALL_VE_KEYS.forEach((k) => {
      const v = permsHost.querySelector(`[data-pv="${k}"]`);
      const e = permsHost.querySelector(`[data-pe="${k}"]`);
      if (v) v.checked = !!pp?.[k]?.view;
      if (e) e.checked = !!pp?.[k]?.edit;
    });
    POST_ACTION_PERMS.forEach(([k]) => {
      const el = permsHost.querySelector(`[data-pa="${k}"]`);
      if (el) el.checked = !!pp?.[k]?.view || !!pp?.[k]?.edit;
    });
    FIELDS.forEach((f) => {
      const v = permsHost.querySelector(`[data-fv="${f}"]`);
      const e = permsHost.querySelector(`[data-fe="${f}"]`);
      if (v) v.checked = !!fp?.[f]?.view;
      if (e) e.checked = !!fp?.[f]?.edit;
    });
    SWITCH_KEYS.forEach((s) => {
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

    listHost.innerHTML = `
      <div class="stf-section-box">
        <div class="stf-box-head">
          <div class="stf-box-title">🛡️ Staff List (${entries.length})</div>
          <div class="stf-box-sub">এডিট বা রিমুভ করুন</div>
        </div>
        ${entries.length ? entries.map(([uid, roleVal]) => {
          const p = profiles?.[uid] || {};
          return `
            <div class="subbox">
              <div>
                <b>${p.name || p.email || uid}</b>
                <div class="muted">${p.email ? `${p.email} • ` : ""}Role: ${roleVal}</div>
              </div>
              <div class="row">
                <button class="sm" data-edit-staff="${uid}" type="button">Edit</button>
                <button class="bad sm" data-del-staff="${uid}" type="button">Remove</button>
              </div>
            </div>`;
        }).join("") : `<div class="muted">কোনো স্টাফ তৈরি করা হয়নি।</div>`}
      </div>
    `;

    listHost.querySelectorAll("[data-edit-staff]").forEach((btn) => {
      btn.onclick = () => enterEditMode(btn.dataset.editStaff);
    });

    listHost.querySelectorAll("[data-del-staff]").forEach((btn) => {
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

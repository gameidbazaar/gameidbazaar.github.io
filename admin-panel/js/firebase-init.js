import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getDatabase, ref, get, set, update, remove, push, onValue } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { initOverview } from "./overview.js";
import { initUsers } from "./users.js";
import { initWithdraw } from "./withdraw.js";
import { initAddMoney } from "./addmoney.js";
import { initComplaints } from "./complaints.js";
import { initPosts } from "./posts.js";
import { initPlans } from "./plans.js";
import { initStaff } from "./staff.js";

export const OWNER_UID = "SgLsqy8FuxMj9py6kaPRFCqzfRv1";
export const USER_NODE = "ibasu customer app";
const TAB_KEY = "admin_active_tab";

const ROLE_MODULES = {
  owner: ["users_view","withdraw_manage","deposit_manage","complaints_manage","posts_moderate","app_config","apk_manage","buy_plan","users_ban"],
  admin: ["users_view","withdraw_manage","deposit_manage","complaints_manage","posts_moderate","app_config","apk_manage","buy_plan","users_ban"],
  sub_admin: ["users_view","withdraw_manage","deposit_manage","complaints_manage","posts_moderate"],
  manager: ["users_view","withdraw_manage","deposit_manage"],
  moderator: ["users_view","complaints_manage","posts_moderate"]
};

const ROLE_LABELS = {
  owner: "Owner",
  admin: "Admin",
  sub_admin: "Sub-Admin",
  manager: "Manager",
  moderator: "Moderator"
};

function normalizeRole(val) {
  if (typeof val !== "string") return null;
  const key = val.trim().toLowerCase().replace(/[\s-]+/g, "_");
  return ROLE_LABELS[key] ? key : null;
}

let cfg = window.FIREBASE_CONFIG || null;
if (!cfg) {
  try {
    const m = await import("../../firebase-config.js");
    cfg = m.firebaseConfig || m.default || null;
  } catch (e) {
    console.error("firebase-config import error:", e);
  }
}

export const firebaseConfig = cfg;
const app = cfg ? initializeApp(cfg) : null;
export const auth = app ? getAuth(app) : null;
export const db = app ? getDatabase(app) : null;

export const ctx = {
  uid: null,
  email: null,
  role: null,
  perms: [],
  permsObj: {},
  fieldPerms: {},
  switchPerms: {},
  planPerms: {},
  postPerms: {},
  withdrawPerms: {},
  addMoneyPerms: {},
  users: {}
};

export async function safeGet(path) {
  if (!db) return null;
  try {
    const snap = await get(ref(db, path));
    return snap.exists() ? snap.val() : null;
  } catch (e) {
    console.warn(`safeGet failed (${path}):`, e?.message || e);
    return null;
  }
}

export const dbSet = (path, val) => set(ref(db, path), val);
export const dbUpdate = (path, val) => update(ref(db, path), val);
export const dbRemove = (path) => remove(ref(db, path));

export async function logAdminAction(action, target, meta = {}) {
  if (!db || !ctx.uid) return;
  try {
    const k = push(ref(db, "admin_audit_logs")).key;
    await set(ref(db, `admin_audit_logs/${k}`), {
      key: k,
      byUid: ctx.uid,
      byEmail: ctx.email || "",
      role: ctx.role || "",
      action,
      target,
      meta,
      at: Date.now()
    });
  } catch (_) {}
}

export function canMod(key) {
  if (ctx.role === "owner") return true;
  if (ctx.permsObj && Object.prototype.hasOwnProperty.call(ctx.permsObj, key)) {
    return !!ctx.permsObj[key];
  }
  return Array.isArray(ctx.perms) && ctx.perms.includes(key);
}

export const canView = (key) => ctx.role === "owner" || !!ctx.fieldPerms?.[key]?.view;
export const canEdit = (key) => ctx.role === "owner" || (!!ctx.fieldPerms?.[key]?.view && !!ctx.fieldPerms?.[key]?.edit);

const authLoader = document.getElementById("authLoader");
const loginBtn = document.getElementById("loginBtn");
const loginMsg = document.getElementById("loginMsg");
const logoutBtn = document.getElementById("logoutBtn");
const loginView = document.getElementById("loginView");
const appView = document.getElementById("appView");
const roleBadge = document.getElementById("roleBadge");

const drawer = document.getElementById("sidebarDrawer");
const navBackdrop = document.getElementById("navBackdrop");

function setDrawer(open) {
  drawer?.classList.toggle("open", open);
  navBackdrop?.classList.toggle("hidden", !open);
  document.body.classList.toggle("nav-open", open);
}

document.getElementById("menuToggleBtn")?.addEventListener("click", () => setDrawer(true));
document.getElementById("closeSidebarBtn")?.addEventListener("click", () => setDrawer(false));
navBackdrop?.addEventListener("click", () => setDrawer(false));

let lastLoggedSessionUid = null;
let roleUnsubscribe = null;

function stopRoleWatcher() {
  if (roleUnsubscribe) {
    roleUnsubscribe();
    roleUnsubscribe = null;
  }
}

function resetCtx() {
  stopRoleWatcher();
  ctx.uid = null;
  ctx.email = null;
  ctx.role = null;
  ctx.perms = [];
  ctx.permsObj = {};
  ctx.fieldPerms = {};
  ctx.switchPerms = {};
  ctx.planPerms = {};
  ctx.postPerms = {};
  ctx.withdrawPerms = {};
  ctx.addMoneyPerms = {};
  ctx.users = {};
  lastLoggedSessionUid = null;
  setDrawer(false);
}

function showLogin(msg = "") {
  authLoader?.classList.add("hidden");
  appView?.classList.add("hidden");
  loginView?.classList.remove("hidden");
  if (loginMsg) loginMsg.textContent = msg;
}

function activateTab(tabName) {
  const btn = document.querySelector(`.nav[data-tab="${tabName}"]:not(.hidden)`);
  const fallback = [...document.querySelectorAll(".nav[data-tab]:not(.hidden)")][0];
  const targetBtn = btn || fallback;
  if (!targetBtn) return;

  const finalTab = targetBtn.dataset.tab;
  document.querySelectorAll(".nav").forEach((b) => b.classList.remove("active"));
  targetBtn.classList.add("active");
  document.querySelectorAll(".tab").forEach((t) => t.classList.add("hidden"));
  document.getElementById(`tab-${finalTab}`)?.classList.remove("hidden");
  localStorage.setItem(TAB_KEY, finalTab);

  const tabLabel = document.getElementById("activeTabLabel");
  if (tabLabel) tabLabel.textContent = targetBtn.textContent.replace(/^[^\w]+/, "").trim() || targetBtn.textContent.trim();
  setDrawer(false);
}

document.querySelectorAll(".nav[data-tab]").forEach((btn) => {
  btn.onclick = () => activateTab(btn.dataset.tab);
});

if (loginBtn) {
  loginBtn.onclick = async () => {
    if (loginMsg) loginMsg.textContent = "লগইন হচ্ছে...";
    loginBtn.disabled = true;
    try {
      if (!auth) throw new Error("Firebase config পাওয়া যায়নি।");
      const emailVal = document.getElementById("email")?.value.trim() || "";
      const passVal = document.getElementById("pass")?.value || "";
      if (!emailVal || !passVal) throw new Error("ইমেইল এবং পাসওয়ার্ড দিন।");
      await signInWithEmailAndPassword(auth, emailVal, passVal);
      if (loginMsg) loginMsg.textContent = "";
    } catch (e) {
      if (loginMsg) loginMsg.textContent = e?.message || "লগইন ব্যর্থ হয়েছে।";
    } finally {
      loginBtn.disabled = false;
    }
  };
}

if (logoutBtn) {
  logoutBtn.onclick = async () => {
    await logAdminAction("logout", ctx.uid || "");
    localStorage.removeItem(TAB_KEY);
    resetCtx();
    if (auth) await signOut(auth);
  };
}

function applyVipIdentity(roleVal, prof, email) {
  const displayName = prof?.name || email || "Admin Account";
  const controlText = roleVal === "owner" ? "VIP Owner Control" : `Control by ${ROLE_LABELS[roleVal]}`;

  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  setText("vipControlBy", controlText);
  setText("vipName", displayName);
  setText("vipEmail", email || "");
  setText("topbarControlLabel", controlText);
  setText("topbarIdentity", `${displayName} • ${email || ""}`);
}

if (auth) {
  const loaderFallback = setTimeout(() => {
    if (authLoader && !authLoader.classList.contains("hidden")) {
      showLogin("সেশন যাচাইয়ে সময় বেশি লাগছে। আবার লগইন করুন।");
    }
  }, 8000);

  onAuthStateChanged(auth, async (user) => {
    clearTimeout(loaderFallback);

    if (!user) {
      resetCtx();
      document.body.classList.remove("theme-owner");
      showLogin("");
      return;
    }

    try {
      const rawRole = user.uid === OWNER_UID ? "owner" : (await safeGet(`admin_roles/${user.uid}`));
      const roleVal = normalizeRole(rawRole);

      if (!roleVal) {
        await signOut(auth);
        showLogin("এই অ্যাকাউন্টটি রিমুভ করা হয়েছে অথবা কোনো Admin/Staff রোলে নেই।");
        return;
      }

      stopRoleWatcher();
      if (user.uid !== OWNER_UID && db) {
        const roleRef = ref(db, `admin_roles/${user.uid}`);
        roleUnsubscribe = onValue(roleRef, async (snap) => {
          const liveRole = snap.exists() ? normalizeRole(snap.val()) : null;
          if (!liveRole) {
            localStorage.removeItem(TAB_KEY);
            resetCtx();
            await signOut(auth);
            showLogin("আপনার স্টাফ অ্যাকাউন্টটি Owner কর্তৃক রিমুভ করা হয়েছে।");
          }
        });
      }

      const [permsObj, fieldPerms, switchPerms, planPerms, prof] = roleVal === "owner"
        ? [{}, {}, {}, {}, { name: "Owner VIP" }]
        : await Promise.all([
            safeGet(`admin_permissions/${user.uid}`),
            safeGet(`admin_field_permissions/${user.uid}`),
            safeGet(`admin_switch_permissions/${user.uid}`),
            safeGet(`admin_plan_permissions/${user.uid}`),
            safeGet(`admin_profiles/${user.uid}`)
          ]);

      const mergedPlans = planPerms || {};
      ctx.uid = user.uid;
      ctx.email = user.email || "";
      ctx.role = roleVal;
      ctx.perms = ROLE_MODULES[roleVal] || [];
      ctx.permsObj = permsObj || {};
      ctx.fieldPerms = fieldPerms || {};
      ctx.switchPerms = switchPerms || {};
      ctx.planPerms = mergedPlans;
      ctx.postPerms = Object.fromEntries(
        Object.entries(mergedPlans).filter(([k]) => k.startsWith("posts_"))
      );
      ctx.withdrawPerms = Object.fromEntries(
        Object.entries(mergedPlans).filter(([k]) => k.startsWith("withdraw_"))
      );
      ctx.addMoneyPerms = Object.fromEntries(
        Object.entries(mergedPlans).filter(([k]) => k.startsWith("addmoney_"))
      );

      document.body.classList.toggle("theme-owner", roleVal === "owner");
      if (roleBadge) roleBadge.textContent = ROLE_LABELS[roleVal];
      applyVipIdentity(roleVal, prof || {}, ctx.email);

      document.querySelectorAll("[data-perm]").forEach((el) => {
        el.classList.toggle("hidden", !canMod(el.dataset.perm));
      });
      document.querySelectorAll("[data-owner-only]").forEach((el) => {
        el.classList.toggle("hidden", roleVal !== "owner");
      });

      authLoader?.classList.add("hidden");
      loginView?.classList.add("hidden");
      appView?.classList.remove("hidden");

      const savedTab = localStorage.getItem(TAB_KEY) || "overview";
      activateTab(savedTab);

      if (canMod("users_view")) {
        ctx.users = (await safeGet(USER_NODE)) || {};
      } else {
        ctx.users = {};
      }

      const loaders = [
        ["overview", () => initOverview()],
        ["users", () => canMod("users_view") && initUsers()],
        ["withdraw", () => canMod("withdraw_manage") && initWithdraw()],
        ["addmoney", () => canMod("deposit_manage") && initAddMoney()],
        ["complaints", () => canMod("complaints_manage") && initComplaints()],
        ["posts", () => canMod("posts_moderate") && initPosts()],
        ["plans", () => canMod("app_config") && initPlans()],
        ["staff", () => roleVal === "owner" && initStaff()]
      ];

      for (const [name, fn] of loaders) {
        try {
          await fn();
        } catch (err) {
          console.error(`[${name}] init error:`, err);
        }
      }

      if (lastLoggedSessionUid !== user.uid) {
        lastLoggedSessionUid = user.uid;
        await logAdminAction("login", user.uid, { role: roleVal });
      }
    } catch (err) {
      console.error("Auth state error:", err);
      showLogin(err?.message || "রোল লোড করতে সমস্যা হয়েছে।");
    }
  });
} else {
  showLogin("Firebase config পাওয়া যায়নি।");
}

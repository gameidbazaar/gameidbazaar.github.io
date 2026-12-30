import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getDatabase, ref, get, set, update, remove, push } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { initUsers } from "./users.js";
import { initWithdraw } from "./withdraw.js";
import { initAddMoney } from "./add-money.js";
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

let cfg = window.FIREBASE_CONFIG || null;
if (!cfg) {
  try {
    const m = await import("../../firebase-config.js");
    cfg = m.firebaseConfig || m.default || null;
  } catch (_) {}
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
  users: {}
};

export async function safeGet(path) {
  if (!db) return null;
  try {
    const snap = await get(ref(db, path));
    return snap.exists() ? snap.val() : null;
  } catch (_) {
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

function resetCtx() {
  ctx.uid = null;
  ctx.email = null;
  ctx.role = null;
  ctx.perms = [];
  ctx.permsObj = {};
  ctx.fieldPerms = {};
  ctx.switchPerms = {};
  ctx.users = {};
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
}

document.querySelectorAll(".nav[data-tab]").forEach((btn) => {
  btn.onclick = () => activateTab(btn.dataset.tab);
});

if (loginBtn) {
  loginBtn.onclick = async () => {
    loginMsg.textContent = "লগইন হচ্ছে...";
    loginBtn.disabled = true;
    try {
      if (!auth) throw new Error("Firebase config পাওয়া যায়নি।");
      const emailVal = document.getElementById("email")?.value.trim() || "";
      const passVal = document.getElementById("pass")?.value || "";
      if (!emailVal || !passVal) throw new Error("ইমেইল এবং পাসওয়ার্ড দিন।");
      await signInWithEmailAndPassword(auth, emailVal, passVal);
      loginMsg.textContent = "";
    } catch (e) {
      loginMsg.textContent = e?.message || "লগইন ব্যর্থ হয়েছে।";
    } finally {
      loginBtn.disabled = false;
    }
  };
}

if (logoutBtn) {
  logoutBtn.onclick = async () => {
    await logAdminAction("logout", ctx.uid || "");
    localStorage.removeItem(TAB_KEY);
    if (auth) await signOut(auth);
  };
}

if (auth) {
  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      resetCtx();
      document.body.classList.remove("theme-owner");
      authLoader?.classList.add("hidden");
      appView?.classList.add("hidden");
      loginView?.classList.remove("hidden");
      return;
    }

    try {
      const roleVal = user.uid === OWNER_UID ? "owner" : (await safeGet(`admin_roles/${user.uid}`));
      if (!roleVal || !ROLE_LABELS[roleVal]) {
        loginMsg.textContent = `এই UID (${user.uid}) কোনো Admin/Staff রোলে নেই।`;
        authLoader?.classList.add("hidden");
        appView?.classList.add("hidden");
        loginView?.classList.remove("hidden");
        await signOut(auth);
        return;
      }

      const [permsObj, fieldPerms, switchPerms] = roleVal === "owner"
        ? [{}, {}, {}]
        : await Promise.all([
            safeGet(`admin_permissions/${user.uid}`),
            safeGet(`admin_field_permissions/${user.uid}`),
            safeGet(`admin_switch_permissions/${user.uid}`)
          ]);

      ctx.uid = user.uid;
      ctx.email = user.email || "";
      ctx.role = roleVal;
      ctx.perms = ROLE_MODULES[roleVal] || [];
      ctx.permsObj = permsObj || {};
      ctx.fieldPerms = fieldPerms || {};
      ctx.switchPerms = switchPerms || {};

      document.body.classList.toggle("theme-owner", roleVal === "owner");
      if (roleBadge) roleBadge.textContent = ROLE_LABELS[roleVal];

      document.querySelectorAll("[data-perm]").forEach((el) => {
        el.classList.toggle("hidden", !canMod(el.dataset.perm));
      });
      document.querySelectorAll("[data-owner-only]").forEach((el) => {
        el.classList.toggle("hidden", roleVal !== "owner");
      });

      authLoader?.classList.add("hidden");
      loginView?.classList.add("hidden");
      appView?.classList.remove("hidden");

      // রিফ্রেশে যে ট্যাবে ছিলে সেখানেই রাখো
      const savedTab = localStorage.getItem(TAB_KEY) || "users";
      activateTab(savedTab);

      ctx.users = (canMod("users_view") ? await safeGet(USER_NODE) : {}) || {};

      if (canMod("users_view")) await initUsers();
      if (canMod("withdraw_manage")) await initWithdraw();
      if (canMod("deposit_manage")) await initAddMoney();
      if (canMod("complaints_manage")) await initComplaints();
      if (canMod("posts_moderate")) await initPosts();
      if (canMod("app_config")) await initPlans();
      if (roleVal === "owner") await initStaff();

      await logAdminAction("login", user.uid, { role: roleVal });
    } catch (err) {
      authLoader?.classList.add("hidden");
      appView?.classList.add("hidden");
      loginView?.classList.remove("hidden");
      loginMsg.textContent = err?.message || "রোল লোড করতে সমস্যা হয়েছে।";
    }
  });
} else {
  authLoader?.classList.add("hidden");
  loginView?.classList.remove("hidden");
  if (loginMsg) loginMsg.textContent = "Firebase config পাওয়া যায়নি।";
}

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getDatabase, ref, get, set, update, remove } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";
import { initUsers } from "./users.js";
import { initWithdraw } from "./withdraw.js";
import { initAddMoney } from "./add-money.js";
import { initComplaints } from "./complaints.js";
import { initPosts } from "./posts.js";
import { initPlans } from "./plans.js";
import { initStaff } from "./staff.js";

export const OWNER_UID = "SgLsqy8FuxMj9py6kaPRFCqzfRv1";
export const USER_NODE = "ibasu customer app";

const ROLE_MODULES = {
  owner: ["users_view","withdraw_manage","deposit_manage","complaints_manage","posts_moderate","app_config"],
  admin: ["users_view","withdraw_manage","deposit_manage","complaints_manage","posts_moderate","app_config"],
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
  try { const m = await import("../../firebase-config.js"); cfg = m.firebaseConfig || m.default || null; } catch (_) {}
}

const app = cfg ? initializeApp(cfg) : null;
export const auth = app ? getAuth(app) : null;
export const db = app ? getDatabase(app) : null;

export const ctx = { role: null, perms: [], fieldPerms: {}, users: {} };

export async function safeGet(path) {
  try { return (await get(ref(db, path))).val(); } catch (_) { return null; }
}
export const dbSet = (path, val) => set(ref(db, path), val);
export const dbUpdate = (path, val) => update(ref(db, path), val);
export const dbRemove = (path) => remove(ref(db, path));
export const canMod = (k) => ctx.role === "owner" || ctx.perms.includes(k);
export const canView = (k) => ctx.role === "owner" || !!ctx.fieldPerms?.[k]?.view;
export const canEdit = (k) => ctx.role === "owner" || (!!ctx.fieldPerms?.[k]?.view && !!ctx.fieldPerms?.[k]?.edit);

const loginBtn = document.getElementById("loginBtn");
const loginMsg = document.getElementById("loginMsg");
const logoutBtn = document.getElementById("logoutBtn");
const loginView = document.getElementById("loginView");
const appView = document.getElementById("appView");
const roleBadge = document.getElementById("roleBadge");

loginBtn.onclick = async () => {
  loginMsg.textContent = "লগইন হচ্ছে...";
  loginBtn.disabled = true;
  try {
    if (!auth) throw new Error("Firebase config পাওয়া যায়নি।");
    await signInWithEmailAndPassword(auth, document.getElementById("email").value.trim(), document.getElementById("pass").value);
    loginMsg.textContent = "";
  } catch (e) {
    loginMsg.textContent = e?.message || "লগইন ব্যর্থ হয়েছে।";
  } finally {
    loginBtn.disabled = false;
  }
};

logoutBtn.onclick = () => signOut(auth);

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    document.body.classList.remove("theme-owner");
    appView.classList.add("hidden");
    loginView.classList.remove("hidden");
    return;
  }
  try {
    const roleVal = user.uid === OWNER_UID ? "owner" : (await safeGet(`admin_roles/${user.uid}`));
    if (!roleVal || !ROLE_LABELS[roleVal]) {
      loginMsg.textContent = `এই UID (${user.uid}) কোনো Admin/Staff রোলে নেই।`;
      await signOut(auth);
      return;
    }
    ctx.role = roleVal;
    ctx.perms = ROLE_MODULES[roleVal] || [];
    ctx.fieldPerms = roleVal === "owner" ? {} : ((await safeGet(`admin_field_permissions/${user.uid}`)) || {});

    document.body.classList.toggle("theme-owner", roleVal === "owner");
    roleBadge.textContent = ROLE_LABELS[roleVal];

    document.querySelectorAll("[data-perm]").forEach(el => el.classList.toggle("hidden", !canMod(el.dataset.perm)));
    document.querySelectorAll("[data-owner-only]").forEach(el => el.classList.toggle("hidden", roleVal !== "owner"));

    loginView.classList.add("hidden");
    appView.classList.remove("hidden");

    ctx.users = (canMod("users_view") ? await safeGet(USER_NODE) : {}) || {};
    initUsers();
    if (canMod("withdraw_manage")) initWithdraw();
    if (canMod("deposit_manage")) initAddMoney();
    if (canMod("complaints_manage")) initComplaints();
    if (canMod("posts_moderate")) initPosts();
    if (canMod("app_config")) initPlans();
    if (roleVal === "owner") initStaff();

    const firstVisible = [...document.querySelectorAll(".nav:not(.hidden)")][0];
    if (firstVisible) firstVisible.click();
  } catch (err) {
    loginMsg.textContent = err?.message || "রোল লোড করতে সমস্যা হয়েছে।";
  }
});

document.querySelectorAll(".nav[data-tab]").forEach(btn => {
  btn.onclick = () => {
    document.querySelectorAll(".nav").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    document.querySelectorAll(".tab").forEach(t => t.classList.add("hidden"));
    document.getElementById(`tab-${btn.dataset.tab}`).classList.remove("hidden");
  };
});

import { ctx, canMod, safeGet, USER_NODE } from "./firebase-init.js";

const NODES = {
  withdraw: "user_money_out",
  addmoney: "user_money_ads",
  complaints: "user_complaints",
  posts: "user_posts",
  staff: "admin_roles"
};

function countRecords(val) {
  if (!val || typeof val !== "object") return 0;
  return Object.keys(val).length;
}

export async function initOverview() {
  const box = document.getElementById("overviewStatsBox");
  const refreshBtn = document.getElementById("refreshOverviewBtn");
  if (!box) return;

  async function renderStats() {
    box.innerHTML = `<div class="muted">কাউন্ট লোড হচ্ছে...</div>`;

    const [usersData, withdrawData, addMoneyData, complaintsData, postsData, staffData] = await Promise.all([
      canMod("users_view") ? safeGet(USER_NODE) : Promise.resolve(ctx.users || {}),
      canMod("withdraw_manage") ? safeGet(NODES.withdraw) : Promise.resolve(null),
      canMod("deposit_manage") ? safeGet(NODES.addmoney) : Promise.resolve(null),
      canMod("complaints_manage") ? safeGet(NODES.complaints) : Promise.resolve(null),
      canMod("posts_moderate") ? safeGet(NODES.posts) : Promise.resolve(null),
      ctx.role === "owner" ? safeGet(NODES.staff) : Promise.resolve(null)
    ]);

    if (usersData && typeof usersData === "object") {
      ctx.users = usersData;
    }

    const usersList = Object.values(ctx.users || {});
    const totalUsers = usersList.length;
    const suspendedUsers = usersList.filter((u) => String(u?.Suspension) === "true").length;
    const creatorUsers = usersList.filter((u) => String(u?.Creator) === "true").length;
    const badgeUsers = usersList.filter((u) => {
      const b = String(u?.["Verified Badge"] || "false").trim().toLowerCase();
      return b !== "false" && b !== "none" && b !== "";
    }).length;

    const cards = [
      { label: "Total Users", value: totalUsers, icon: "👥", color: "#0284c7", tab: "users", show: canMod("users_view") },
      { label: "Active Creators", value: creatorUsers, icon: "⭐", color: "#059669", tab: "users", show: canMod("users_view") },
      { label: "Verified Badges", value: badgeUsers, icon: "Verified", color: "#2563eb", tab: "users", show: canMod("users_view") },
      { label: "Suspended Users", value: suspendedUsers, icon: "🚫", color: "#dc2626", tab: "users", show: canMod("users_view") },
      { label: "Withdraw Requests", value: countRecords(withdrawData), icon: "💸", color: "#d97706", tab: "withdraw", show: canMod("withdraw_manage") },
      { label: "Add Money Requests", value: countRecords(addMoneyData), icon: "💰", color: "#0d9488", tab: "addmoney", show: canMod("deposit_manage") },
      { label: "Complaints", value: countRecords(complaintsData), icon: "⚠️", color: "#e11d48", tab: "complaints", show: canMod("complaints_manage") },
      { label: "Total Posts", value: countRecords(postsData), icon: "📝", color: "#7c3aed", tab: "posts", show: canMod("posts_moderate") },
      { label: "Staff Accounts", value: countRecords(staffData), icon: "🛡️", color: "#4f46e5", tab: "staff", show: ctx.role === "owner" }
    ].filter((c) => c.show);

    box.innerHTML = cards.map((c) => `
      <div class="stat-card" style="--stat-accent:${c.color};" data-jump-tab="${c.tab}">
        <div class="stat-top">
          <span class="stat-label">${c.label}</span>
          <span class="stat-badge">${c.icon === "Verified" ? "✓" : c.icon}</span>
        </div>
        <div class="stat-value">${c.value}</div>
        <div class="stat-hint">বিস্তারিত দেখতে ক্লিক করুন →</div>
      </div>
    `).join("") || `<div class="muted">কোনো স্ট্যাটস দেখার অনুমতি নেই।</div>`;

    box.querySelectorAll("[data-jump-tab]").forEach((el) => {
      el.onclick = () => {
        const navBtn = document.querySelector(`.nav[data-tab="${el.dataset.jumpTab}"]:not(.hidden)`);
        navBtn?.click();
      };
    });
  }

  if (refreshBtn) {
    refreshBtn.onclick = renderStats;
  }

  await renderStats();
}

import { safeGet, dbUpdate } from "./firebase-init.js";
export async function initWithdraw() {
  const box = document.getElementById("withdrawBox");
  const data = (await safeGet("user_money_out")) || {};
  const entries = Object.entries(data);
  box.innerHTML = entries.length ? entries.map(([k, v]) => `
    <div class="subbox">
      <div><b>${k}</b><div class="muted">${JSON.stringify(v)}</div></div>
      <div class="row">
        <button class="ok sm" data-w-act="${k}" data-st="approved">Approve</button>
        <button class="bad sm" data-w-act="${k}" data-st="rejected">Reject</button>
      </div>
    </div>`).join("") : "<div class='msg'>কোনো Withdraw রিকোয়েস্ট নেই।</div>";
  box.querySelectorAll("[data-w-act]").forEach(btn => {
    btn.onclick = async () => { await dbUpdate(`user_money_out/${btn.dataset.wAct}`, { status: btn.dataset.st, updatedAt: Date.now() }); initWithdraw(); };
  });
}

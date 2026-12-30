import { safeGet, dbUpdate } from "./firebase-init.js";
export async function initAddMoney() {
  const box = document.getElementById("addMoneyBox");
  const data = (await safeGet("AddMoney")) || {};
  const entries = Object.entries(data);
  box.innerHTML = entries.length ? entries.map(([k, v]) => `
    <div class="subbox">
      <div><b>${k}</b><div class="muted">${JSON.stringify(v)}</div></div>
      <div class="row">
        <button class="ok sm" data-d-act="${k}" data-st="approved">Approve</button>
        <button class="bad sm" data-d-act="${k}" data-st="rejected">Reject</button>
      </div>
    </div>`).join("") : "<div class='msg'>কোনো Add Money রিকোয়েস্ট নেই।</div>";
  box.querySelectorAll("[data-d-act]").forEach(btn => {
    btn.onclick = async () => { await dbUpdate(`AddMoney/${btn.dataset.dAct}`, { status: btn.dataset.st, updatedAt: Date.now() }); initAddMoney(); };
  });
}

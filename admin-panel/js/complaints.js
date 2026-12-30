import { safeGet, dbUpdate, dbRemove } from "./firebase-init.js";
export async function initComplaints() {
  const box = document.getElementById("complaintsBox");
  const data = (await safeGet("complaint_data")) || {};
  const entries = Object.entries(data);
  box.innerHTML = entries.length ? entries.map(([k, v]) => `
    <div class="subbox">
      <div><b>${k}</b><div class="muted">${JSON.stringify(v)}</div></div>
      <div class="row">
        <button class="ok sm" data-c-solve="${k}">Solved</button>
        <button class="bad sm" data-c-del="${k}">Delete</button>
      </div>
    </div>`).join("") : "<div class='msg'>কোনো Complaint নেই।</div>";
  box.querySelectorAll("[data-c-solve]").forEach(b => b.onclick = async () => { await dbUpdate(`complaint_data/${b.dataset.cSolve}`, { status: "solved", updatedAt: Date.now() }); initComplaints(); });
  box.querySelectorAll("[data-c-del]").forEach(b => b.onclick = async () => { await dbRemove(`complaint_data/${b.dataset.cDel}`); initComplaints(); });
}

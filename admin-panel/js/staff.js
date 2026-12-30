import { OWNER_UID, dbSet } from "./firebase-init.js";
const FIELDS = ["Frist Name","Last Name","Email","PIN","Number","Birth Day","Withraw Balance","Balance","Coins","Profile","status"];
export function initStaff() {
  const box = document.getElementById("fieldPermsBox");
  box.innerHTML = FIELDS.map(k => `
    <div class="perm-item">
      <span>${k}</span>
      <span class="row"><label><input type="checkbox" data-fv="${k}" checked />V</label><label><input type="checkbox" data-fe="${k}" />E</label></span>
    </div>`).join("");
  document.getElementById("saveStaffBtn").onclick = async () => {
    const uid = document.getElementById("staffUid").value.trim();
    const role = document.getElementById("staffRole").value;
    if (!uid || uid === OWNER_UID) return;
    const fld = {};
    FIELDS.forEach(k => { fld[k] = { view: document.querySelector(`[data-fv="${k}"]`).checked, edit: document.querySelector(`[data-fe="${k}"]`).checked }; });
    await dbSet(`admin_roles/${uid}`, role);
    await dbSet(`admin_field_permissions/${uid}`, fld);
    document.getElementById("staffMsg").textContent = `${uid} -> ${role} সেভ হয়েছে।`;
  };
}

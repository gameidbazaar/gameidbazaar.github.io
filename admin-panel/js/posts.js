import { safeGet, dbUpdate, dbRemove } from "./firebase-init.js";
export async function initPosts() {
  const box = document.getElementById("postsBox");
  const editor = document.getElementById("postEditor");
  const posts = (await safeGet("Nxuri_Publish")) || {};
  const entries = Object.entries(posts);

  box.innerHTML = entries.length ? entries.map(([id, p]) => {
    const img = p?.image || p?.Image || p?.img || p?.photo || "";
    return `<div class="subbox">
      <div style="flex:1;min-width:220px;">
        <b>${p?.title || p?.Title || id}</b>
        <div class="muted">Status: ${p?.status || "pending"} • UID: ${p?.uid || p?.Uid || "-"}</div>
        ${img ? `<img class="post-img" src="${img}" alt="" />` : ""}
      </div>
      <div class="row">
        <button class="sm" data-p-edit="${id}">Manage</button>
        <button class="bad sm" data-p-del="${id}">Delete</button>
      </div>
    </div>`;
  }).join("") : "<div class='msg'>কোনো Post নেই।</div>";

  box.querySelectorAll("[data-p-del]").forEach(b => b.onclick = async () => { await dbRemove(`Nxuri_Publish/${b.dataset.pDel}`); editor.classList.add("hidden"); initPosts(); });
  box.querySelectorAll("[data-p-edit]").forEach(b => b.onclick = () => {
    const id = b.dataset.pEdit;
    const p = posts[id] || {};
    const history = Array.isArray(p.history) ? p.history : [];
    editor.classList.remove("hidden");
    editor.innerHTML = `
      <h4>Post Edit: ${id}</h4>
      <div class="grid2">
        <label>Status <select id="peStatus"><option value="approved">approved</option><option value="pending">pending</option><option value="rejected">rejected</option></select></label>
        <label>Image URL <input id="peImg" value="${p.image || p.Image || ""}" /></label>
      </div>
      <label class="mt-10 block">Full JSON <textarea id="peJson" rows="6">${JSON.stringify(p, null, 2)}</textarea></label>
      <div class="row mt-10">
        <button id="peSave" class="ok sm">Save & Log History</button>
        <button id="peClose" class="sec sm">বন্ধ</button>
      </div>
      <div class="mt-12"><b>History</b>${history.map(h => `<div class="subbox"><span class="muted">${h.at} • ${h.status} • ${h.note || ""}</span></div>`).join("") || "<div class='muted'>No history</div>"}</div>`;
    document.getElementById("peStatus").value = p.status || "pending";
    document.getElementById("peClose").onclick = () => editor.classList.add("hidden");
    document.getElementById("peSave").onclick = async () => {
      let parsed = p;
      try { parsed = JSON.parse(document.getElementById("peJson").value); } catch (_) { return alert("Invalid JSON"); }
      const nextStatus = document.getElementById("peStatus").value;
      const nextImg = document.getElementById("peImg").value.trim();
      const nextHist = [...history, { at: new Date().toISOString(), status: nextStatus, note: "Updated from Admin" }];
      await dbUpdate(`Nxuri_Publish/${id}`, { ...parsed, status: nextStatus, image: nextImg, history: nextHist, updatedAt: Date.now() });
      initPosts();
    };
  });
}

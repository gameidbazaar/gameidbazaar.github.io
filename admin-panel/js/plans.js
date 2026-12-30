// js/plans.js
import { safeGet, dbSet } from "./firebase-init.js";
export async function initPlans() {
  document.getElementById("cfgNotice").value = (await safeGet("Home_Notice")) || "";
  const apk = (await safeGet("app_config/apk")) || {};
  document.getElementById("cfgApkUrl").value = apk.url || "";
  document.getElementById("cfgApkVer").value = apk.version || "";
  document.getElementById("cfgApkSize").value = apk.size || "";
  document.getElementById("saveCfgBtn").onclick = async () => {
    await dbSet("Home_Notice", document.getElementById("cfgNotice").value);
    await dbSet("app_config/apk", { url: document.getElementById("cfgApkUrl").value.trim(), version: document.getElementById("cfgApkVer").value.trim(), size: document.getElementById("cfgApkSize").value.trim() });
    alert("সেভ হয়েছে");
  };
}

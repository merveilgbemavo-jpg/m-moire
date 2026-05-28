// ═══════════════════════════════════════════════════
//  CONFIGURATION — À MODIFIER
// ═══════════════════════════════════════════════════

const ESP32_IP         = "192.168.1.100";       // ← IP fixe de votre ESP32
const API_URL          = `http://${ESP32_IP}`;
const TOKEN            = "SolarPompe@2026";      // ← même token que dans le code ESP32
const POLLING_INTERVAL = 2000;                   // rafraîchissement toutes les 2 secondes

// ═══════════════════════════════════════════════════
//  MODE DEMO
//  true  = fonctionne sans ESP32 (pour développement)
//  false = connexion réelle à l'ESP32
// ═══════════════════════════════════════════════════

let MODE_DEMO = true;  // ← passer à false quand l'ESP32 est branché

// ═══════════════════════════════════════════════════
//  ÉTAT INTERNE — MODE DÉMO
// ═══════════════════════════════════════════════════

let demoEtat  = "ARRET";
let demoFreq  = 0.0;
let demoHisto = [];

// ═══════════════════════════════════════════════════
//  DICTIONNAIRE DES DÉFAUTS AE300-01
// ═══════════════════════════════════════════════════

const DEFAUTS = {
  0:  "Aucun défaut",
  1:  "Court-circuit convertisseur",
  2:  "Surintensité accélération",
  3:  "Surintensité décélération",
  4:  "Surintensité vitesse constante",
  5:  "Surtension accélération",
  6:  "Surtension décélération",
  7:  "Surtension vitesse constante",
  8:  "Défaut alimentation",
  9:  "Sous-tension",
  10: "Surcharge variateur",
  11: "Surcharge moteur",
  12: "Défaut phase entrée",
  13: "Défaut phase sortie",
  14: "Surchauffe IGBT",
  15: "Défaut périphérique"
};

// ═══════════════════════════════════════════════════
//  SLIDER FRÉQUENCE
// ═══════════════════════════════════════════════════

function updateSlider(valeur) {
  const hz  = (valeur / 100).toFixed(1);
  const pct = Math.round(valeur / 50);
  document.getElementById("freq-affichage").textContent = hz;
  document.getElementById("freq-pct").textContent       = pct + " %";
}

async function appliquerFrequence() {
  const valeur = document.getElementById("freq-slider").value;
  const hz     = (valeur / 100).toFixed(1);
  await setFrequence(hz);
}

// ═══════════════════════════════════════════════════
//  FETCH STATUS — lecture des mesures ESP32
// ═══════════════════════════════════════════════════

async function fetchStatus() {

  // ── Mode démo ──────────────────────────────────
  if (MODE_DEMO) {
    const enMarche = demoEtat === "EN MARCHE";
    const data = {
      run:       enMarche,
      freq:      enMarche ? parseFloat((demoFreq + (Math.random() * 0.4 - 0.2)).toFixed(1)) : 0,
      cur:       enMarche ? parseFloat((1.2 + Math.random() * 0.5).toFixed(2)) : 0,
      volt:      enMarche ? parseFloat((220 + Math.random() * 2).toFixed(1)) : 0,
      fault:     0,
      connexion: true
    };
    if (enMarche) {
      const now = Math.floor(Date.now() / 1000);
      if (demoHisto.length === 0 || now - demoHisto[demoHisto.length - 1].t >= 5) {
        demoHisto.push({ t: now, f: data.freq, c: data.cur, v: data.volt });
        if (demoHisto.length > 50) demoHisto.shift();
        afficherHistorique(demoHisto);
      }
    }
    updateUI(data);
    return;
  }

  // ── Mode réel — appel ESP32 ────────────────────
  try {
    const response = await fetch(`${API_URL}/status?key=${TOKEN}`);
    if (!response.ok) throw new Error("HTTP " + response.status);
    const data = await response.json();
    data.connexion = true;
    updateUI(data);
  } catch (error) {
    setConnexion(false);
    addLog("⚠️ ESP32 non joignable — " + error.message, "info");
  }
}

// ═══════════════════════════════════════════════════
//  MISE À JOUR DE L'INTERFACE
// ═══════════════════════════════════════════════════

function updateUI(data) {
  setConnexion(data.connexion);

  // État pompe
  const etatTexte = data.run ? "EN MARCHE" : (data.fault > 0 ? "DÉFAUT" : "ARRET");
  const valEtat   = document.getElementById("val-etat");
  const carteEtat = document.getElementById("carte-etat");
  valEtat.textContent = etatTexte;
  carteEtat.className = "carte";
  if (data.run)            carteEtat.classList.add("en-marche");
  else if (data.fault > 0) carteEtat.classList.add("defaut");
  else                     carteEtat.classList.add("arret");

  // Mesures
  document.getElementById("val-freq").textContent    = data.freq  >= 0 ? data.freq  : "--";
  document.getElementById("val-courant").textContent = data.cur   >= 0 ? data.cur   : "--";
  document.getElementById("val-tension").textContent = data.volt  >= 0 ? data.volt  : "--";

  // Code défaut
  const valDefaut   = document.getElementById("val-defaut");
  const descDefaut  = document.getElementById("desc-defaut");
  const carteDefaut = document.getElementById("carte-defaut");
  if (data.fault > 0) {
    valDefaut.textContent  = "E-" + String(data.fault).padStart(2, "0");
    descDefaut.textContent = DEFAUTS[data.fault] || "Défaut inconnu (" + data.fault + ")";
    carteDefaut.classList.remove("aucun-defaut");
  } else {
    valDefaut.textContent  = "OK";
    descDefaut.textContent = "Aucun défaut";
    carteDefaut.classList.add("aucun-defaut");
  }
}

// ═══════════════════════════════════════════════════
//  BADGE CONNEXION
// ═══════════════════════════════════════════════════

function setConnexion(estConnecte) {
  const badge = document.getElementById("connexion-status");
  if (estConnecte) {
    badge.textContent = "✅ ESP32 En ligne";
    badge.className   = "badge online";
  } else {
    badge.textContent = "⛔ ESP32 Hors ligne";
    badge.className   = "badge offline";
  }
}

// ═══════════════════════════════════════════════════
//  COMMANDES START / STOP
// ═══════════════════════════════════════════════════

async function sendCommand(cmd) {
  addLog(`→ Commande : ${cmd}`, cmd === "START" ? "start" : "stop");
  if (MODE_DEMO) {
    demoEtat = cmd === "START" ? "EN MARCHE" : "ARRET";
    if (cmd === "STOP") demoFreq = 0;
    addLog(`✔ Pompe ${demoEtat} (mode démo)`, cmd === "START" ? "start" : "stop");
    fetchStatus();
    return;
  }
  const action = cmd === "START" ? "start" : "stop";
  try {
    const response = await fetch(`${API_URL}/cmd?a=${action}&key=${TOKEN}`);
    if (!response.ok) throw new Error("HTTP " + response.status);
    const data = await response.json();
    addLog(data.ok ? `✔ ${data.msg}` : `✘ ${data.msg}`,
           data.ok ? (cmd === "START" ? "start" : "stop") : "info");
    setTimeout(fetchStatus, 400);
  } catch (error) {
    addLog(`✘ Échec commande ${cmd} — ${error.message}`, "info");
  }
}

// ═══════════════════════════════════════════════════
//  RESET DÉFAUT
// ═══════════════════════════════════════════════════

async function sendReset() {
  addLog("→ Reset défaut envoyé", "info");
  if (MODE_DEMO) { addLog("✔ Défaut réinitialisé (mode démo)", "info"); return; }
  try {
    const response = await fetch(`${API_URL}/cmd?a=reset&key=${TOKEN}`);
    if (!response.ok) throw new Error("HTTP " + response.status);
    const data = await response.json();
    addLog(data.ok ? `✔ ${data.msg}` : `✘ ${data.msg}`, "info");
    setTimeout(fetchStatus, 400);
  } catch (error) {
    addLog("✘ Échec reset — " + error.message, "info");
  }
}

// ═══════════════════════════════════════════════════
//  RÉGLAGE FRÉQUENCE
// ═══════════════════════════════════════════════════

async function setFrequence(hz) {
  addLog(`→ Fréquence demandée : ${hz} Hz`, "info");
  if (MODE_DEMO) {
    demoFreq = parseFloat(hz);
    addLog(`✔ Fréquence réglée à ${hz} Hz (mode démo)`, "start");
    return;
  }
  try {
    const response = await fetch(`${API_URL}/freq?hz=${hz}&key=${TOKEN}`);
    if (!response.ok) throw new Error("HTTP " + response.status);
    const data = await response.json();
    addLog(data.ok ? `✔ ${data.msg}` : `✘ ${data.msg}`, data.ok ? "start" : "info");
  } catch (error) {
    addLog("✘ Échec fréquence — " + error.message, "info");
  }
}

// ═══════════════════════════════════════════════════
//  HISTORIQUE DES MESURES
// ═══════════════════════════════════════════════════

async function fetchHistorique() {
  if (MODE_DEMO) { afficherHistorique(demoHisto); return; }
  try {
    const response = await fetch(`${API_URL}/histo?key=${TOKEN}`);
    if (!response.ok) throw new Error("HTTP " + response.status);
    const data = await response.json();
    afficherHistorique(data);
  } catch (error) {
    addLog("⚠️ Impossible de charger l'historique", "info");
  }
}

function afficherHistorique(data) {
  const tbody = document.getElementById("histo-body");
  if (!tbody) return;
  if (!data || data.length === 0) {
    tbody.innerHTML = '<tr><td colspan="4" class="histo-vide">Aucune mesure — démarrez la pompe</td></tr>';
    return;
  }
  tbody.innerHTML = "";
  for (let i = data.length - 1; i >= 0; i--) {
    const d    = data[i];
    const min  = Math.floor(d.t / 60);
    const sec  = d.t % 60;
    const tStr = (min > 0 ? min + "min " : "") + sec + "s";
    tbody.innerHTML += `
      <tr>
        <td>${tStr}</td>
        <td style="color:#00d4ff">${d.f} Hz</td>
        <td style="color:#e0e0e0">${d.c} A</td>
        <td style="color:#ffaa00">${d.v} V</td>
      </tr>`;
  }
}

async function clearHistorique() {
  if (MODE_DEMO) {
    demoHisto = [];
    afficherHistorique([]);
    addLog("🗑 Historique effacé (mode démo)", "info");
    return;
  }
  try {
    const response = await fetch(`${API_URL}/clear?key=${TOKEN}`);
    const data = await response.json();
    addLog(data.ok ? "🗑 " + data.msg : "✘ Échec effacement", "info");
    fetchHistorique();
  } catch (error) {
    addLog("✘ Échec effacement — " + error.message, "info");
  }
}

// ═══════════════════════════════════════════════════
//  LOGS — JOURNAL DES ÉVÉNEMENTS
// ═══════════════════════════════════════════════════

function addLog(message, type = "info") {
  const liste = document.getElementById("liste-logs");
  const li    = document.createElement("li");
  const heure = new Date().toLocaleTimeString();
  li.textContent = `[${heure}] ${message}`;
  li.className   = `action-${type}`;
  liste.prepend(li);
  while (liste.children.length > 20) liste.removeChild(liste.lastChild);
}

// ═══════════════════════════════════════════════════
//  DÉMARRAGE DE L'APPLICATION
// ═══════════════════════════════════════════════════

addLog("🚀 Interface SCADA démarrée", "info");
if (MODE_DEMO) {
  addLog("⚠️ Mode démo actif — données simulées", "info");
} else {
  addLog(`📡 Connexion ESP32 : ${ESP32_IP}`, "info");
}

fetchStatus();
fetchHistorique();
setInterval(fetchStatus,     POLLING_INTERVAL);
setInterval(fetchHistorique, 10000);

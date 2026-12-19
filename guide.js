// ============== GUIDE: onboarding, readability, death insight ==============
// Loaded last. Wraps render / hitPlayer / die / restartGame / corrupt in the
// same style as the other modules. Nothing here changes game rules.
//
//  - first-run controls card (any key or click dismisses it)
//  - one-time contextual tips, taught the moment they matter
//  - HP bars on enemies
//  - death screen says what killed you and what to try next
//  - TEXT: GLITCH / CLEAR toggle so Corruption never hides what you need

var GUIDE_KEY = "aegis_guide_v1";
var GUIDE = (function(){
  var g = { cardSeen:false, tips:{}, clearText:false };
  try { var s = JSON.parse(localStorage.getItem(GUIDE_KEY) || "null"); if (s) { g.cardSeen=!!s.cardSeen; g.tips=s.tips||{}; g.clearText=!!s.clearText; } } catch(e) {}
  g.lastHit = null;            // { label, amt, hpAfter }
  return g;
})();
function guideSave(){
  try { localStorage.setItem(GUIDE_KEY, JSON.stringify({ cardSeen:GUIDE.cardSeen, tips:GUIDE.tips, clearText:GUIDE.clearText })); } catch(e) {}
}

// ---- tips: shown once each, in the log and as a toast over the map ----
var TIPS = {
  threat:  "Red-outlined tiles are where enemies strike on their next turn. Step off them and the attack misses.",
  enemy:   "Walk into an enemy to attack it. The bar under each enemy is its health — hover for exact numbers.",
  chest:   "A chest. Stand next to it and press E to open it. Locked ones need a Corroded Key, or press V to force them (it costs blood).",
  vial:    "You're carrying a Vial of Ichor. Press Q to drink it and restore vitality.",
  lowhp:   "Vitality is low. Get out of the red tiles, drink a vial (Q), or cast Ward (4) to heal — Rites feed your Corruption.",
  stairs:  "Stairs down. Step on them to descend — each descent restores some vitality. The Choirmaster waits on floor 5.",
  levelup: "Level up! Press 1, 2 or 3 (or click a choice) to decide how the Choir changes you.",
  status:  "Nova chilled them — a chilled foe loses its next turn (❄). Nova again to Freeze it for two turns, then hit it to Shatter for double damage.",
  reload:  "That shooter just fired and is reloading (…). Close the distance now, before it can shoot again.",
  corrupt: "Corruption climbs as you cast Rites and descend. Past 25, HERMES's words start to rot — switch TEXT to CLEAR in the top bar if you need to read them."
};
var _toastTimer = null;
function guideTip(id){
  if (GUIDE.tips[id] || !TIPS[id]) return;
  GUIDE.tips[id] = 1; guideSave();
  log("<span class='tip-tag'>TIP//</span> " + TIPS[id], "log-tip");
  var t = document.getElementById("guideToast");
  if (t){
    t.innerHTML = "<b>TIP</b> " + TIPS[id];
    t.classList.add("show");
    clearTimeout(_toastTimer);
    _toastTimer = setTimeout(function(){ t.classList.remove("show"); }, 6500);
  }
}
function guideCheckTips(){
  var card = document.getElementById("guideCard");
  if (gameOver || (card && card.classList.contains("show"))) return;
  if (document.querySelector("#map .tile.threat")) guideTip("threat");
  for (var i=0;i<enemies.length;i++){ var e=enemies[i]; if (e.hp>0 && vis(e.x,e.y)){ guideTip("enemy"); break; } }
  for (var j=0;j<chests.length;j++){ var c=chests[j]; if (!c.opened && vis(c.x,c.y)){ guideTip("chest"); break; } }
  if (inventory.indexOf("Vial of Ichor")>=0) guideTip("vial");
  for (var k=0;k<enemies.length;k++){ var f=enemies[k]; if (f.hp<=0 || !vis(f.x,f.y)) continue;
    if (f.st && (f.st.chill>0 || f.st.frozen>0)) guideTip("status");
    if (f.intent && f.intent.type==="reload") guideTip("reload"); }
  if (player.hp>0 && player.hp<=player.maxHp*0.5) guideTip("lowhp");
  if (stairs.x>=0 && vis(stairs.x,stairs.y)) guideTip("stairs");
  if (typeof choiceQueue!=="undefined" && choiceQueue.length) guideTip("levelup");
  if (corruption>=25) guideTip("corrupt");
}

// ---- enemy HP bars ----
function guideHpBars(){
  var m = document.getElementById("map"); if (!m) return;
  for (var i=0;i<enemies.length;i++){
    var e = enemies[i];
    if (e.hp<=0 || !vis(e.x,e.y)) continue;
    var t = m.children[e.y*N + e.x]; if (!t) continue;
    var pct = Math.max(0, Math.min(100, Math.round(e.hp/e.maxHp*100)));
    var b = document.createElement("div"); b.className = "hp-pip";
    b.innerHTML = "<i style='width:"+pct+"%'></i>";
    t.appendChild(b);
  }
}

var _guideRender = render;
render = function(){ _guideRender(); guideHpBars(); guideCheckTips(); };

// ---- death insight ----
var _guideHit = hitPlayer;
hitPlayer = function(amt, label){
  var landed = _guideHit(amt, label);
  if (landed) GUIDE.lastHit = { label:label, hpAfter:player.hp };
  return landed;
};
function guideDeathReason(){
  var h = GUIDE.lastHit;
  if (!h || h.hpAfter>0) return { cause:"the Vaults themselves — fire, water or a ritual's price", tip:"Fire spreads and water carries your own static. Watch the floor as closely as the enemies." };
  var L = h.label;
  if (/shot/.test(L))     return { cause:L.replace(/ finds you$/,""), tip:"Shooters mark a single tile — yours. Step sideways when it glows red and the bolt misses." };
  if (/blast/.test(L))    return { cause:"an exploding Marrow Hound", tip:"Exploders light up every tile around them before they burst. Keep two steps away until they pop." };
  if (/barrels/.test(L))  return { cause:L.replace(/ barrels into you$/,"")+"'s charge", tip:"Chargers telegraph a straight line. Step out of the line, then hit them while they recover." };
  if (/strikes/.test(L))  return { cause:L.replace(/ strikes you$/,""), tip:"Fight in corridors so only one enemy can reach you, and step off red tiles before you swing." };
  return { cause:L, tip:"Red tiles are tomorrow's damage. Move first, attack second." };
}
var _guideDie = die;
die = function(){
  _guideDie();
  var r = guideDeathReason();
  var o = document.getElementById("overlaySub");
  if (o) o.innerHTML = "<div class='death-why'><div><span>KILLED BY</span> "+r.cause+"</div><div><span>NEXT RUN</span> "+r.tip+"</div></div>" + o.innerHTML;
};
var _guideRestart = restartGame;
restartGame = function(){ GUIDE.lastHit = null; _guideRestart(); };

// ---- TEXT: GLITCH / CLEAR ----
var _guideCorrupt = corrupt;
corrupt = function(t){ return GUIDE.clearText ? t : _guideCorrupt(t); };
function guideToggleText(){
  GUIDE.clearText = !GUIDE.clearText; guideSave();
  var b = document.getElementById("txtBtn"); if (b) b.innerText = "TEXT: " + (GUIDE.clearText ? "CLEAR" : "GLITCH");
}

// ---- first-run controls card ----
function guideHideCard(){
  var c = document.getElementById("guideCard"); if (c) c.classList.remove("show");
  GUIDE.cardSeen = true; guideSave();
  guideCheckTips();
}
function guideShowCard(){ var c = document.getElementById("guideCard"); if (c) c.classList.add("show"); }
document.addEventListener("keydown", function(e){
  var c = document.getElementById("guideCard");
  if (c && c.classList.contains("show")){ guideHideCard(); e.preventDefault(); e.stopImmediatePropagation(); }
}, true);

(function(){
  var b = document.getElementById("txtBtn"); if (b) b.innerText = "TEXT: " + (GUIDE.clearText ? "CLEAR" : "GLITCH");
  if (!GUIDE.cardSeen) guideShowCard();
})();

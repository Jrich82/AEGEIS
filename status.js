// ============== STATUS & FEEL: chill, freeze, shatter, burn, bleed + juice ==============
// A deliberately small status set, every effect visible on the board:
//
//   Chill   Nova hits chill a foe: it loses its next turn, then acts normally.
//   Freeze  Nova a foe that is already Chilled: it loses its next two turns.
//           A thawed foe resists the cold for 2 turns, Nova never extends a
//           freeze, and the Choirmaster can be chilled but never frozen.
//   Shatter Strike or Lance a Frozen foe: the hit lands twice and the ice breaks.
//   Bleed   A critical melee hit opens a wound: 1 damage a turn for 3 turns.
//   Burn    Standing in fire leaves a foe burning: 2 damage a turn for 2 turns.
//   Stun    (Mind Static) unchanged, but now shown on the foe.
//
// Foes that will lose their turn never show a red tile. Loads after sim.js,
// before guide.js; wraps, edits nothing.

function stOf(e){ return e.st || (e.st = {}); }

// ---- who loses their turn (extends combat.js) ----
willSkip = function(e){
  var s = stOf(e);
  return e.skip>0 || s.frozen>0 || s.chill===2;
};
consumeSkip = function(e){
  var s = stOf(e); e._skipped = true;
  if (e.skip>0){ e.skip--; log("The "+e.name+" is locked in static.","log-move"); return; }
  if (s.frozen>0){ s.frozen--; if (!s.frozen) s.thaw=2; log("The "+e.name+" is frozen solid.","log-move"); return; }
  if (s.chill===2){ s.chill=1; if (e.isBoss) s.thaw=2; log("The "+e.name+" shudders, slowed by the chill.","log-move"); }
};

// ---- damage over time, at the start of the enemies' turn ----
function stTick(e){
  if (e.hp<=0) return;
  var s = stOf(e), dmg = 0;
  if (s.burn>0){ dmg+=2; s.burn--; floatDmg(e.x,e.y,2,"#ff7a2a"); }
  if (s.bleed>0){ dmg+=1; s.bleed--; floatDmg(e.x,e.y,1,"#ff3b5c"); }
  if (!dmg) return;
  e.hp = Math.max(0, e.hp-dmg);
  if (e.hp<=0) onKill(e);
}
var _stCET = combatEnemyTurn;
combatEnemyTurn = function(){
  for (var i=0;i<enemies.length;i++){ enemies[i]._skipped=false; stTick(enemies[i]); if (gameOver) return; }
  _stCET();
  for (var j=0;j<enemies.length;j++){ var s=stOf(enemies[j]); if (enemies[j]._skipped) continue; if (s.chill===1) s.chill=0; if (s.thaw>0) s.thaw--; }
};

// ---- sources ----
function stChillOrFreeze(e){
  var s = stOf(e);
  if (s.frozen>0) return;                                   // never extends a freeze
  if (s.thaw>0){ floatDmg(e.x,e.y,"resists","#7aa"); return; }
  if (s.chill>0){
    if (e.isBoss){ floatDmg(e.x,e.y,"resists","#7aa"); return; }   // the Choirmaster won't freeze
    s.chill=0; s.frozen=2; floatDmg(e.x,e.y,"FROZEN","#bfefff");
  }
  else { s.chill=2; floatDmg(e.x,e.y,"chill","#8fd8ff"); }
  e.intent = null;
}
var _stNova = castNova;
castNova = function(){
  var targets = enemies.filter(function(e){ return e.hp>0 && visible.has(e.x+","+e.y); });
  _stNova();
  var n = 0;
  targets.forEach(function(e){ if (e.hp>0){ stChillOrFreeze(e); n++; } });
  if (n && !gameOver) render();
};

function stShatter(e, hpBefore){
  var s = stOf(e);
  if (!(s.frozen>0) || e.hp<=0) return;
  var extra = Math.max(1, hpBefore - e.hp);
  e.hp = Math.max(0, e.hp - extra); s.frozen = 0;
  floatDmg(e.x,e.y,"SHATTER "+extra,"#e6fbff"); stHitStop(); shake();
  log("The ice in the "+e.name+" shatters (+"+extra+").","log-damage");
  if (e.hp<=0) onKill(e);
}
var _stAttack = attack;
attack = function(e){
  var hpBefore = e.hp, frozen = stOf(e).frozen>0;
  _stAttack(e);
  if (frozen) stShatter(e, hpBefore);
  if (e.lastCrit){ stHitStop(); if (e.hp>0){ stOf(e).bleed = 3; log("The "+e.name+" is bleeding.","log-damage"); } }
};
var _stLance = castLance;
castLance = function(){
  var t = nearestVisibleEnemy(), hpBefore = t ? t.hp : 0, frozen = t && stOf(t).frozen>0;
  _stLance();
  if (t && frozen) stShatter(t, hpBefore);
};
var _stFire = fireTick;
fireTick = function(){
  _stFire();
  Object.keys(fires).forEach(function(k){
    var xy=k.split(","), e=enemyAt(+xy[0],+xy[1]);
    if (e && e.hp>0) stOf(e).burn = 2;
  });
};

// ---- juice ----
function stHitStop(){
  var m = document.getElementById("map"); if (!m) return;
  m.classList.remove("hitstop"); void m.offsetWidth; m.classList.add("hitstop");
  setTimeout(function(){ m.classList.remove("hitstop"); }, 110);
}
var _stFloat = floatDmg;
floatDmg = function(gx,gy,txt,color){
  var e = enemyAt(gx,gy); if (e) e.flashAt = Date.now();
  _stFloat(gx,gy,txt,color);
};
var _stKill = onKill;
onKill = function(e){
  stBurst(e.x, e.y, e.isBoss ? 26 : 12, e.elite ? "#ffb347" : (e.color || "#f66"));
  stHitStop();
  _stKill(e);
};
function stBurst(gx,gy,n,color){
  var fx=document.getElementById("fx"), mp=document.getElementById("map"); if(!fx||!mp) return;
  var t=mp.children[gy*N+gx]; if(!t) return;
  var r=t.getBoundingClientRect(), fr=fx.getBoundingClientRect();
  var cx=r.left-fr.left+r.width/2, cy=r.top-fr.top+r.height/2;
  for (var i=0;i<n;i++){
    var p=document.createElement("div"); p.className="shard";
    var a=Math.random()*Math.PI*2, d=14+Math.random()*26;
    p.style.left=cx+"px"; p.style.top=cy+"px"; p.style.background=color;
    p.style.setProperty("--dx",(Math.cos(a)*d).toFixed(1)+"px");
    p.style.setProperty("--dy",(Math.sin(a)*d).toFixed(1)+"px");
    fx.appendChild(p);
    (function(el){ setTimeout(function(){ if(el.parentNode) el.parentNode.removeChild(el); },520); })(p);
  }
}

// each foe sounds like itself; enemy attacks get their own cues
var _stLastStruck = null;
var _stAttackSnd = attack;
attack = function(e){ _stLastStruck = e; _stAttackSnd(e); };
var PITCH = { g:300, s:200, w:420, r:520, h:130, d:260, i:380, t:240, C:90 };
sfxEnemyHit = function(){
  var f = (_stLastStruck && PITCH[_stLastStruck.symbol]) || 240;
  blip(f, f*0.6, 0.07, "square", 0.22); noiseBurst(0.05, 0.12, 1400);
};
var _stExec = executeIntent;
executeIntent = function(e){
  var it = e.intent;
  if (it){
    if (it.type==="shoot")   blip(1400,300,0.12,"sawtooth",0.12);
    if (it.type==="charge")  { blip(70,40,0.3,"sawtooth",0.22); noiseBurst(0.25,0.15,300); }
    if (it.type==="explode") { noiseBurst(0.35,0.3,180); blip(110,30,0.35,"square",0.25); }
  }
  _stExec(e);
};

// ---- board: badges, aim lines, frozen tint, hit flash ----
function stPaint(){
  var m = document.getElementById("map"); if (!m) return;
  var now = Date.now();
  for (var i=0;i<enemies.length;i++){
    var e = enemies[i]; if (e.hp<=0 || !vis(e.x,e.y)) continue;
    var t = m.children[e.y*N+e.x]; if (!t) continue;
    var s = stOf(e), b = "", names = [];
    if (e.skip>0)   { b+="<b class='b-stun'>ϟ</b>"; names.push("stunned"); }
    if (s.frozen>0) { b+="<b class='b-frz'>❄</b>"; names.push("FROZEN — strike to shatter"); t.classList.add("frozen"); }
    else if (s.chill>0){ b+="<b class='b-chl'>❄</b>"; names.push("chilled"); }
    if (s.burn>0)   { b+="<b class='b-brn'>▲</b>"; names.push("burning"); }
    if (s.bleed>0)  { b+="<b class='b-bld'>●</b>"; names.push("bleeding"); }
    if (e.intent && e.intent.type==="reload"){ b+="<b class='b-rld'>…</b>"; names.push("reloading"); }
    if (b){ var d=document.createElement("div"); d.className="st-badges"; d.innerHTML=b; t.appendChild(d); }
    if (names.length) t.title = (t.title||e.name) + " — " + names.join(", ");
    if (e.flashAt && now-e.flashAt<260) t.classList.add("hitflash");
    // aim line: show which shooter is targeting you
    if (e.intent && e.intent.type==="shoot"){
      var sx=Math.sign(e.intent.tx-e.x), sy=Math.sign(e.intent.ty-e.y), x=e.x+sx, y=e.y+sy;
      while (!(x===e.intent.tx && y===e.intent.ty)){ var a=m.children[y*N+x]; if(a) a.classList.add("aim"); x+=sx; y+=sy; }
    }
  }
}
var _stRender = render;
render = function(){ _stRender(); stPaint(); };

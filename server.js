import express from "express";

const app = express();
app.use(express.json({ limit: "200kb" }));

const PORT = process.env.PORT || 3000;
const ADMIN_KEY = process.env.ADMIN_KEY || "";
const SOURCE_URL = process.env.MD5_SOURCE_URL || "";
const SOURCE_TOKEN = process.env.MD5_SOURCE_TOKEN || "";

function auth(req, res, next) {
  if (!ADMIN_KEY) return res.status(503).json({ error: "Set ADMIN_KEY in Render Environment first." });
  const supplied = req.get("x-api-key") || "";
  if (supplied !== ADMIN_KEY) return res.status(401).json({ error: "Unauthorized" });
  next();
}

function getPath(obj, path) {
  return path.split(".").reduce((v, k) => v && typeof v === "object" ? v[k] : null, obj);
}
function first(item, fields) {
  for (const f of fields) {
    const v = getPath(item, f);
    if (v !== undefined && v !== null && String(v).trim() !== "") return v;
  }
  return null;
}
function clean(v) {
  return String(v ?? "").trim().toUpperCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}
function resultCode(v) {
  const s = clean(v);
  if (["T", "TAI", "BIG"].includes(s)) return "T";
  if (["X", "XIU", "SMALL"].includes(s)) return "X";
  return null;
}
function integer(v) {
  if (v === null || v === undefined || typeof v === "boolean") return null;
  const n = Number(v);
  return Number.isInteger(n) ? n : null;
}
function normalize(payload) {
  let raw = Array.isArray(payload) ? payload : null;
  if (!raw && payload && typeof payload === "object") {
    for (const key of ["list", "data", "history", "records", "items"]) {
      const value = payload[key];
      if (Array.isArray(value)) { raw = value; break; }
      if (value && typeof value === "object") {
        const nested = ["list", "history", "records", "items"].find(k => Array.isArray(value[k]));
        if (nested) { raw = value[nested]; break; }
      }
    }
  }
  if (!raw) return [];
  const parsed = [];
  raw.forEach((item, idx) => {
    if (!item || typeof item !== "object") return;
    const id = String(first(item, ["sessionId","issue","round","period","id"]) ?? idx + 1).trim();
    let side = resultCode(first(item, ["resultTruyenThong","result","tx","outcome","openResult"]));
    let dice = first(item, ["dice","dices","xucxac"]);
    if (typeof dice === "string") dice = dice.split(/[,\s|;:/-]+/).filter(Boolean).map(Number);
    if (!Array.isArray(dice) || dice.length !== 3 || dice.some(x => !Number.isInteger(Number(x)) || Number(x) < 1 || Number(x) > 6)) dice = null;
    let point = integer(first(item, ["point","total","sum","totalPoint"]));
    if (point === null && dice) point = dice.reduce((a,b)=>a+Number(b),0);
    if (!side && point !== null) {
      if (point >= 4 && point <= 10) side = "X";
      else if (point >= 11 && point <= 17) side = "T";
    }
    if (side) parsed.push({ id, result: side, point, dice, idx });
  });
  const unique = new Map();
  for (const row of parsed) if (!unique.has(row.id)) unique.set(row.id, row);
  const rows = [...unique.values()];
  if (rows.length && rows.every(r => /^\d+$/.test(r.id))) rows.sort((a,b)=>Number(a.id)-Number(b.id));
  else rows.sort((a,b)=>a.idx-b.idx);
  return rows;
}
const opposite = c => c === "T" ? "X" : "T";
const sideName = c => c === "T" ? "TÀI" : "XỈU";

function predict(payload) {
  const list = normalize(payload);
  if (!list.length) throw new Error("Không đọc được lịch sử. API cần list/data/history/records/items và kết quả Tài/Xỉu hoặc tổng điểm.");
  const codes = list.map(x=>x.result);
  const runs = [];
  let start=0, cur=codes[0];
  for(let i=1;i<codes.length;i++) if(codes[i]!==cur){runs.push({code:cur,len:i-start});cur=codes[i];start=i;}
  runs.push({code:cur,len:codes.length-start});
  let alt=1;
  for(let i=codes.length-1;i>0;i--){if(codes[i]!==codes[i-1])alt++;else break;}
  const lastRun=runs.at(-1), maxRun=Math.max(...runs.map(r=>r.len));
  let regime="chaos", label="Loạn", decision=null;
  if(codes.length<5){label="Chưa đủ dữ liệu";}
  else if(lastRun.len>=4 || maxRun>=5){regime="bet";label=`Bệt ${lastRun.len>=4?lastRun.len:maxRun}`;}
  else if(alt>=4){regime="alt";label=`1-1 (${alt})`;}
  else {
    const lens=runs.slice(-4).map(r=>r.len);
    if(lens.length>=4 && ((lens[0]===2&&lens[1]===2&&lens[2]===2)||(lens[0]===3&&lens[1]===3&&lens[2]===3)||(lens[0]===3&&lens[1]===2&&lens[2]===3)||(lens[0]===2&&lens[1]===3&&lens[2]===2))){
      regime="block";label="Khối";
    } else if(lastRun.len>=2&&lastRun.len<=3 || alt>=2&&alt<=3){regime="mix";label=`Hỗn hợp (bệt ${lastRun.len}, 1-1 ${alt})`;}
  }
  if(regime==="bet"){
    if(lastRun.len>=5) decision={code:opposite(lastRun.code),reason:"phá bệt"};
    else if(lastRun.len>=2) decision={code:lastRun.code,reason:`bám bệt ${lastRun.len}`};
  } else if(regime==="alt"){
    decision={code:alt>=7?codes.at(-1):opposite(codes.at(-1)),reason:`theo 1-1 (${alt})`};
  } else if(regime==="block"){
    const a=runs.at(-3),b=runs.at(-2),c=runs.at(-1);
    if(a&&b&&c&&(a.len===2&&b.len===2||a.len===3&&b.len===3||a.len===3&&b.len===2)){
      const target=a.len===3&&b.len===2?3:a.len;
      decision={code:c.len<target?c.code:opposite(c.code),reason:"theo khối"};
    }
  }
  if(!decision){
    decision={code:codes.at(-1),reason:"theo kết quả gần nhất; không có lợi thế xác suất được đảm bảo"};
  }
  const history=list.map(r=>({id:r.id,result:sideName(r.result),dicesText:r.dice?`${r.dice.join(" - ")} (${r.dice.reduce((a,b)=>a+Number(b),0)})`:r.point!==null?`Tổng ${r.point}`:"---"}));
  return {prediction:sideName(decision.code),regime,label,reason:decision.reason,latestSession:list.at(-1).id,nextSession:/^\d+$/.test(list.at(-1).id)?String(Number(list.at(-1).id)+1):null,sampleSize:list.length,history:history.slice(-20),warning:"Đây là tín hiệu thống kê từ lịch sử, không dự đoán chắc chắn kết quả ngẫu nhiên. API này không đặt cược."};
}

app.get("/", (_req,res)=>res.json({name:"BetVip MD5 Signal API",status:"online",routes:["GET /health","GET /api/md5/predict","POST /api/md5/predict"],note:"Signal only; no real-money betting."}));
app.get("/health",(_req,res)=>res.json({ok:true}));
app.get("/api/md5/predict",auth,async(_req,res)=>{
  try {
    if(!SOURCE_URL) return res.status(503).json({error:"Set MD5_SOURCE_URL in Render Environment."});
    const headers={"accept":"application/json"};
    if(SOURCE_TOKEN) headers.authorization=SOURCE_TOKEN.startsWith("Bearer ")?SOURCE_TOKEN:`Bearer ${SOURCE_TOKEN}`;
    const upstream=await fetch(SOURCE_URL,{headers,signal:AbortSignal.timeout(12000)});
    if(!upstream.ok) return res.status(502).json({error:`Source API returned HTTP ${upstream.status}`});
    const payload=await upstream.json();
    res.json(predict(payload));
  } catch(e){res.status(502).json({error:e.message});}
});
app.post("/api/md5/predict",auth,(req,res)=>{
  try { res.json(predict(req.body)); }
  catch(e){res.status(400).json({error:e.message});}
});
app.listen(PORT,()=>console.log(`MD5 Signal API listening on ${PORT}`));

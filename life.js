// 캐릭터의 생활 계산. 서버 없이 날짜와 고유값만으로 그날 한 일을 정한다.
// 화면을 건드리지 않는 순수 함수만 둔다 (data.js 다음에 불러옴). 확인: node check.js

const iso = d => d.toLocaleDateString('sv-SE');   // YYYY-MM-DD (현지 날짜)
const dayMs = 86400000;
const toUtc = key => { const [y, m, d] = key.split('-').map(Number); return Date.UTC(y, m - 1, d); };
const daysBetween = (a, b) => Math.round((toUtc(b) - toUtc(a)) / dayMs);
const addDays = (key, n) => new Date(toUtc(key) + n * dayMs).toISOString().slice(0, 10);

function hash(s){   // FNV-1a
  let h = 2166136261;
  for (const c of String(s)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

// spot = 방 안 자리. null 이면 잠깐 나가 있음 (방에 쪽지만 남음, 공원에서 만날 수 있음)
const ACTIVITIES = {
  window:  {spot:'window', held:null},
  wander:  {spot:'wander', held:null},
  nap:     {spot:'bed',    held:null},
  read:    {spot:'desk',   held:'book'},
  draw:    {spot:'desk',   held:'pencil'},
  plant:   {spot:'plant',  held:'can'},
  music:   {spot:'center', held:null},   // 손에 든 음표가 아이콘처럼 보여 뭔지 몰라서 뺌 (2026-11-11 피드백)
  collect: {spot:'center', held:'star'},
  stretch: {spot:'center', held:null},
  walk:    {spot:null,     held:null},
};
const BASE_ACTS = ['window', 'wander'];
const INTERESTS = {
  read:    {label:'책 읽기',   acts:['read']},
  plant:   {label:'식물 돌보기', acts:['plant']},
  walk:    {label:'산책',     acts:['walk', 'stretch']},
  music:   {label:'음악 듣기', acts:['music']},
  collect: {label:'모으기',    acts:['collect']},
  draw:    {label:'그림 그리기', acts:['draw']},
};
// 성격은 경향만 준다. 어떤 성격이든 어떤 관심사든 가질 수 있다 (성격과 성장 방향 분리)
const LEAN = {
  active:  {walk:12, collect:6},
  calm:    {read:12, music:6},
  playful: {collect:12, draw:6},
  curious: {plant:12, read:6},
};
const DAYS_PER_INTEREST = 3, MAX_INTERESTS = 4;

// 사용자의 기록은 계기만 된다: 순서가 조금 앞당겨질 뿐 정해지지는 않는다
function recordHints(days){
  const list = Object.values(days ?? {});
  return {
    walk:  list.filter(d => d.moves.length).length * 8,
    plant: list.filter(d => d.meals.length).length * 3,
    read:  list.filter(d => d.rest).length * 8,
    music: list.filter(d => d.sleep != null).length * 2,
  };
}
function rankInterests(c){
  const hints = recordHints(c.days), lean = LEAN[c.personality] ?? {};
  const rank = id => hash(`${c.seed}|${id}`) % 40 - (hints[id] ?? 0) - (lean[id] ?? 0);
  return Object.keys(INTERESTS).sort((a, b) => rank(a) - rank(b));
}
const interestCount = (c, today) => Math.min(MAX_INTERESTS, Math.floor(daysBetween(c.born, today) / DAYS_PER_INTEREST) + 1);

// 관심사는 생긴 날에 저장한다. 이미 생긴 건 기록이 늘어도 바뀌지 않는다
function growInterests(c, today){
  const have = Array.isArray(c.interests) ? c.interests : [];
  const target = interestCount(c, today);
  if (have.length >= target) return have;
  const next = rankInterests(c).filter(id => !have.some(x => x.id === id));
  const added = next.slice(0, target - have.length).map((id, i) => {
    const on = addDays(c.born, (have.length + i) * DAYS_PER_INTEREST);
    return {id, on: on > today ? today : on};
  });
  return [...have, ...added];
}
// 그날 가지고 있던 관심사. 저장된 게 없으면(예전 형식) 계산
const interestsOn = (c, date) => Array.isArray(c.interests)
  ? c.interests.filter(x => x.on <= date).map(x => x.id)
  : rankInterests(c).slice(0, interestCount(c, date));

const timeOf = h => h >= 6 && h < 11 ? 'morning' : h >= 11 && h < 17 ? 'noon' : h >= 17 && h < 22 ? 'evening' : 'night';

function activityFor(c, date, hour, tick = 0){
  const slot = timeOf(hour);
  if (slot === 'night') return 'nap';
  const pool = [...BASE_ACTS, ...interestsOn(c, date).flatMap(i => [...INTERESTS[i].acts, ...INTERESTS[i].acts])];
  if (slot === 'noon' && c.personality !== 'active') pool.push('nap');
  return pool[hash(`${c.seed}|${date}|${slot}|${tick}`) % pool.length];
}

// 안 온 동안 캐릭터가 한 일. 가까운 날 3개까지, 같은 일이 이어지지 않게
function awayLog(c, lastVisit, today, limit = 3){
  const gap = daysBetween(lastVisit, today);
  const log = [];
  for (let n = Math.min(gap - 1, limit); n >= 1; n--){
    const date = addDays(today, -n);
    let tick = 0, id = activityFor(c, date, 14, tick);
    while (id === 'nap' || id === log.at(-1)?.id) id = activityFor(c, date, 14, ++tick);
    log.push({date, id});
  }
  return log;
}

// ── 소품 ──
// 함께한 정도: 시간이 지나도, 들어와도, 기록해도 늘어난다 (기록만이 방법이 아님)
const together = (c, today) => daysBetween(c.born, today) + c.visitDays + Object.keys(c.days).length;
const ITEM_STEP = 3;   // 함께한 정도 3마다 하나 (매일 오고 남기면 하루 하나)
const ALL_ITEMS = PROPS.flatMap(p => p.kinds.map((_, k) => `${p.id}:${k}`));
const ownedItems = (c, today) => new Set([...ITEM_ORDER.slice(0, Math.floor(together(c, today) / ITEM_STEP) + 1), ...(c.got ?? [])]);
// 가게의 오늘의 물건: 아직 없는 것 중 날짜로 하나. 다 있으면 null
function shopItem(c, today){
  const owned = ownedItems(c, today), left = ALL_ITEMS.filter(k => !owned.has(k));
  return left.length ? left[hash(`${c.seed}|shop|${today}`) % left.length] : null;
}
const BARE_PROPS = ['books', 'desktop'];   // 「책 소품」「어항 책상 위」처럼 어색해서 종류 이름만
const itemLabel = (p, name) => (BARE_PROPS.includes(p.id) || name.includes(p.name) || /램프$/.test(name) ? name : `${name} ${p.name}`);
const itemOf = key => { const [id, k] = key.split(':'); const p = PROPS.find(x => x.id === id); return {p, k:+k, name:p.kinds[+k], label:itemLabel(p, p.kinds[+k])}; };

// ── 공원에서 줍는 것: 계절마다 둘, 날짜로 하나 (미연시처럼 「주워 간다/그냥 둔다」) ──
const PICKS = {
  spring:[{id:'petal', name:'벚꽃잎', c:'#FFB3C7', see:'벤치 위에 벚꽃잎이 내려앉아 있다.'}, {id:'dandelion', name:'민들레', c:'#FFD23F', see:'길가에 민들레가 피어 있다.'}],
  summer:[{id:'clover', name:'네잎클로버', c:'#5FC79F', see:'잔디 사이에 잎이 네 개인 클로버가 보인다.'}, {id:'pebble', name:'조약돌', c:'#C9C2B8', see:'연못가에 매끈한 조약돌이 있다.'}],
  autumn:[{id:'maple', name:'단풍잎', c:'#F2945C', see:'발밑에 빨간 단풍잎이 떨어져 있다.'}, {id:'acorn', name:'도토리', c:'#A0663A', see:'나무 아래 도토리가 굴러다닌다.'}],
  winter:[{id:'pinecone', name:'솔방울', c:'#8A5A3A', see:'눈 위에 솔방울이 하나 떨어져 있다.'}, {id:'snowstone', name:'하얀 조약돌', c:'#F4F7FB', see:'눈 사이로 하얀 조약돌이 보인다.'}],
};
const PICK_BY_ID = Object.fromEntries(Object.values(PICKS).flat().map(p => [p.id, p]));
const pickOn = (c, date) => { const list = PICKS[seasonOf(date)]; return list[hash(`${c.seed}|pick|${date}`) % list.length]; };
const seasonOf = key => { const m = +key.slice(5, 7); return m >= 3 && m <= 5 ? 'spring' : m >= 6 && m <= 8 ? 'summer' : m >= 9 && m <= 11 ? 'autumn' : 'winter'; };

// ── 음식 이름 → 아는 음식 ──
// 한 글자 음식(밥·국·면·떡·탕…)은 조사를 뗀 단어의 끝에 올 때만: 「밥을」「김치국」은 O, 「어떡해」「면접」은 X
const JOSA = /(이랑|하고|으로|을|를|랑|은|는|도|만|이|가|로)$/;
const hits = name => name.split(/\s+/).flatMap(w => {
  const found = [];
  for (const k of FOOD_KEYS){
    if (k.length > 1){ while (w.includes(k)) { found.push(k); w = w.replace(k, ' '); } continue; }
    if (w.trim().replace(JOSA, '').endsWith(k)){ found.push(k); w = ' '; }
  }
  return found;
});

// ── 한 줄 입력 → 기록 ──
// 「점심에 김밥하고 라면, 7시간 자고 30분 걸었어」 → 식사·잠·운동. 모르는 건 그냥 넘긴다
const WHEN_WORDS = [[/아침/, '아침'], [/점심|브런치/, '점심'], [/저녁/, '저녁'], [/간식|야식|디저트/, '간식']];
const MOOD_WORDS = [[/힘들|피곤|지쳤|지친|우울|별로|짜증|속상|안\s*좋|최악|슬퍼|슬프|화나|화가|외로|불안|아파|아프/, 'hard'], [/좋았|좋아|행복|신났|신나|최고|즐거|재밌|재미있|기뻐|기쁘|설레|뿌듯/, 'good'], [/보통|그냥|그저 그래|무난|그럭저럭|쏘쏘/, 'soso']];
const HOURS_RE = /(\d+(?:\.\d+)?)\s*시간(\s*반)?/;
const FILLER = /^(오늘|그리고|좀|많이|조금|맛있게|든든하게|간단히|대충|했어|했다|함)$/;
function mealName(s){
  const words = s.replace(/(아침|점심|저녁|간식|야식|브런치|디저트)(으로|으론|에는|에|은|는|엔|로)?/g, ' ')
    .replace(/(을|를)?\s*(먹|마셨|마시|마심)\S*/g, ' ')
    .split(/\s+/).map(w => w.replace(/(이랑|랑|하고|으로|에|은|는|을|를)$/, m => w.length > m.length ? '' : m))
    .filter(w => w && !FILLER.test(w));
  return words.join(' ').slice(0, 40);
}
const REST_RE = /^((오늘은?|그냥|집에서|푹|하루\s*종일)\s*)*쉬었(어|어요|음|다)?$/;   // 「그냥 쉬었어」 = 쉰 날 (「그냥」이 기분 보통이 되지 않게). 「쉬었다가 걸었어」는 X
function parseRecord(text, fallbackWhen = '간식'){
  let sleep = null, mood = null, rest = false, when = null;
  const moves = [], meals = [];   // 이 함수 안에서만 쌓는 목록
  // 「12시에 자서 8시에 일어났어」 = 8시간. 「자고」 뒤에서 문장이 나뉘기 전에 전체에서 찾음
  const span = String(text).match(/(\d+)\s*시[^\d]*?(?:자|잠)[^\d]*?(\d+)\s*시[^\d]*?(?:일어|깼|기상)/);
  if (span) sleep = ((+span[2] - +span[1]) % 12 + 12) % 12 || 12;
  for (const raw of String(text).slice(0, 200).split(/[,.\n!?~]+|\s*그리고\s*|(?<=고)\s+/)){
    const s = raw.trim(); if (!s) continue;
    if (/아무것도\s*안/.test(s) || REST_RE.test(s)){ rest = true; continue; }
    when = WHEN_WORDS.find(([re]) => re.test(s))?.[1] ?? when;
    mood = MOOD_WORDS.find(([re]) => re.test(s))?.[1] ?? mood;
    const h = s.match(HOURS_RE), hours = h ? +h[1] + (h[2] ? .5 : 0) : null;
    // 「6시간」만 쓰면 잠 (캐릭터가 「몇 시간 잤어요?」 하고 묻기 때문)
    if ((/잤|자고|수면|잠(?!깐)/.test(s) && !/낮잠/.test(s)) || /^\d+\s*시간\s*반?\s*(정도|쯤)?$/.test(s)){
      sleep = Math.min(14, hours ?? (span ? sleep : /푹|꿀잠|늦잠|많이/.test(s) ? 9 : /못|조금|적게|설쳤|뒤척/.test(s) ? 5 : 7));
      continue;
    }
    const move = MOVE_WORDS.find(([re]) => re.test(s));
    if (move){
      const min = +(s.match(/(\d+)\s*분/)?.[1] ?? 0) || (hours ? hours * 60 : 30);
      moves.push({type:move[1], min:Math.max(5, Math.min(300, Math.round(min)))});
      continue;
    }
    const found = hits(s);
    if (!found.length && !/먹|마셨|마시|마심/.test(s)) continue;
    const name = mealName(s) || found.join(' ');
    if (!name) continue;
    const at = when ?? fallbackWhen, prev = meals.at(-1);
    if (prev && prev.when === at) meals[meals.length - 1] = {when:at, name:`${prev.name} ${name}`.slice(0, 40)};   // 「김밥하고 라면」 = 한 끼
    else meals.push({when:at, name});
    when = at;
  }
  return {sleep, moves, meals, mood, rest};
}
// 캐릭터가 물어본 것(kind)에 대한 대답. 못 알아들으면 질문 종류로 받는다
// 「6」→ 잠 6시간 / 식사 질문에 처음 보는 말 → 그 이름으로 식사 / 운동 질문에 「클라이밍」→ 운동 30분
// 「아니」「안 먹었어」 같은 대답은 skip (그 질문은 오늘 다시 안 물음)
const NO_ANSWER = /^(아니|아뇨|못|없어|글쎄|몰라|아직|나중|이따)|안\s*(먹|했|움직|잤)|굶/;   // 「안 좋아」는 기분이라 넣지 않음
function parseAnswer(text, kind, when){
  const r = parseRecord(text, when), s = String(text).trim().slice(0, 40);
  if (kind && NO_ANSWER.test(s)) return {...r, meals:[], skip:true};   // 「안 먹었어」가 식사로 남지 않게 먼저
  if (!isEmptyParse(r) || !kind) return {...r, skip:false};
  const n = s.match(/^(\d+(?:\.\d+)?)/), yes = /^(응|어|그래|ㅇㅇ|웅|넹|네|예|당연|잘\s*잤)/.test(s);   // 「응」은 질문에 따라: 잘 잤어? → 7시간, 움직였어? → 운동
  if (kind === 'sleep' && yes) return {...r, sleep:7, skip:false};
  if (kind === 'move' && yes) return {...r, moves:[{type:'운동', min:30}], skip:false};
  if (kind === 'sleep' && n) return {...r, sleep:Math.min(14, +n[1]), skip:false};
  // 식사 질문에 처음 보는 말: 한 단어(「오코노미야키」)나 「먹었어」가 들어간 말만 음식으로 (「오늘 시험 망쳤어」는 X — AI가 있으면 거기서 판단)
  if (kind === 'meal' && !yes && (!/\s/.test(s) || /먹|마셨|마시|마심/.test(s))) return {...r, meals:[{when, name:mealName(s) || s}], skip:false};
  if (kind === 'move') return {...r, moves:[{type:'운동', min:Math.max(5, Math.min(300, +(s.match(/(\d+)\s*분/)?.[1] ?? 30)))}], skip:false};
  return {...r, skip:false};
}
const isEmptyParse = r => r.sleep == null && !r.moves.length && !r.meals.length && !r.mood && !r.rest;

// ── 형식 검사 (저장값·불러온 파일·친구 코드) ──
const inRange = (v, n) => Number.isInteger(v) && v >= 0 && v < n;
const partSize = p => p.colors ? p.colors.length : p.n;
const cleanLook = raw => Object.fromEntries(PARTS.map(p => [p.k, inRange(raw?.[p.k], partSize(p)) ? raw[p.k] : DEFAULT_LOOK[p.k]]));
const isDateKey = k => typeof k === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(k) && !isNaN(Date.parse(k));
const cleanName = (s, fallback) => typeof s === 'string' && s.trim() ? s.trim().slice(0, 12) : fallback;
const cleanKinds = raw => Object.fromEntries(PROPS.filter(p => inRange(raw?.[p.id], p.kinds.length)).map(p => [p.id, raw[p.id]]));

// ── 친구 코드: 서버 없이 방을 글자로 주고받는다. 기록(잠·식사 등)은 넣지 않는다 ──
const b64 = s => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));
const CODE_RE = /([HG])2\.([A-Za-z0-9_-]{8,3000})/;
const toCode = (type, data) => `${type === 'room' ? 'H' : 'G'}2.${b64(JSON.stringify(data))}`;
const roomData = (c, kinds) => ({n:c.name, p:c.personality, l:PARTS.map(p => c.look[p.k]), s:c.seed, b:c.born, i:(c.interests ?? []).map(x => x.id), k:kinds});
function cleanRoom(raw){
  if (!Number.isInteger(raw?.s) || !Array.isArray(raw.l)) return null;
  const born = isDateKey(raw.b) ? raw.b : '2026-01-01';
  const ids = [...new Set(Array.isArray(raw.i) ? raw.i : [])].filter(id => INTERESTS[id]).slice(0, MAX_INTERESTS);
  return {seed:raw.s, name:cleanName(raw.n, '친구'), personality:PERSONALITIES[raw.p] ? raw.p : 'calm',
    look:cleanLook(Object.fromEntries(PARTS.map((p, i) => [p.k, raw.l[i]]))), born,
    interests:ids.map(id => ({id, on:born})), kinds:{window:0, ...cleanKinds(raw.k)}};
}
function cleanGift(raw){
  if (!Number.isInteger(raw?.s) || !Number.isInteger(raw.t) || !inRange(raw.g, GREETS.length) || !isDateKey(raw.d)) return null;
  return {from:cleanName(raw.f, '친구'), fromSeed:raw.s, to:raw.t, greet:raw.g, item:ALL_ITEMS.includes(raw.it) ? raw.it : null, date:raw.d};
}
function readCode(text){
  const m = String(text ?? '').match(CODE_RE);
  if (!m) return null;
  try {
    const raw = JSON.parse(unb64(m[2]));
    const data = m[1] === 'H' ? cleanRoom(raw) : cleanGift(raw);
    return data ? {type:m[1] === 'H' ? 'room' : 'gift', data, id:hash(m[0])} : null;
  } catch (err){ return null; }   // 잘못된 코드는 「못 읽음」으로만 처리 (호출한 쪽이 안내)
}

// ── 캐릭터끼리 만남: 두 고유값과 날짜로만 정한다 → 서로 코드를 가진 두 기기에서 같은 결과 ──
const MEET_PERCENT = 40;   // 친구 한 명과 어떤 날 만날 확률
function meetingOn(a, b, date){
  if (date < a.born || date < b.born || a.seed === b.seed) return null;
  const h = hash(`${Math.min(a.seed, b.seed)}|${Math.max(a.seed, b.seed)}|meet|${date}`);
  return h % 100 < MEET_PERCENT ? MEET_EVENTS[Math.floor(h / 100) % MEET_EVENTS.length] : null;
}
const meetsNow = hour => ['noon', 'evening'].includes(timeOf(hour));   // 오늘 만남은 낮부터
const withRang = n => { const c = n.charCodeAt(n.length - 1) - 0xAC00; return n + (c >= 0 && c % 28 ? '이랑' : '랑'); };

// ── 꾸준함 보상 계산 ──
const levelOf = c => LEVELS.reduce((lv, L, i) => (c.visits.length >= L.at ? i : lv), 0);   // 들른 날 누적이라 끊겨도 안 내려감
const lookOwned = (c, k, i) => !LOOK_LOCKED[k]?.includes(i) || c.looks.includes(`${k}:${i}`);
// 같은 일은 하루 한 번, 하루 상한까지만. cap=false 는 상한 밖(돌아온 날·레벨업)
function earnCoins(c, kind, amount, today, cap = true){
  const s = c.earnDay === today ? c : {...c, earnDay:today, earned:0, gotKinds:[]};
  if (s.gotKinds.includes(kind)) return {state:s, got:0};
  const got = cap ? Math.max(0, Math.min(amount, COIN.daily - s.earned)) : amount;
  return {state:{...s, coins:s.coins + got, earned:s.earned + (cap ? got : 0), gotKinds:[...s.gotKinds, kind]}, got};
}

// ── 다시 오면 달라져 있는 것 (letter.js 가 화면, 여기는 계산만) ──
const RECALL_DAYS = 7;   // 이보다 오래된 기록은 꺼내지 않음
const hoursText = h => `${Math.floor(h)}시간${h % 1 ? ' 반' : ''}`;
// 가장 가까운 지난 기록에서 꺼낼 말 하나. 같은 날이면 날짜로 골라 매번 같은 것만 나오지 않게
function recallLine(c, today, reg){
  const date = Object.keys(c.days).filter(k => k < today && daysBetween(k, today) <= RECALL_DAYS).sort().at(-1);
  if (!date) return null;
  const d = c.days[date], R = RECALL[reg], w = daysBetween(date, today) === 1 ? '어제' : '저번에';
  const opts = [
    ...(d.meals.length ? [R.meal.replace('{n}', d.meals.at(-1).name)] : []),
    ...(d.moves.length ? [R.move.replace('{t}', d.moves[0].type)] : []),
    ...(d.sleep != null && d.sleep < 6 ? [R.sleep.replace('{h}', hoursText(d.sleep))] : []),
    ...(d.mood === 'good' || d.mood === 'hard' ? [R[d.mood]] : []),
  ];
  return opts.length ? opts[hash(`${c.seed}|recall|${today}`) % opts.length].replace('{w}', w) : null;
}
// 편지: 태어난 날부터 7일마다 하나. k번째 편지는 그 전 7일 이야기
const LETTER_DAYS = 7;
const letterCount = (c, today) => Math.floor(daysBetween(c.born, today) / LETTER_DAYS);
function letterOf(c, k, reg, friends = []){
  const L = LETTER[reg], from = addDays(c.born, (k - 1) * LETTER_DAYS), to = addDays(from, LETTER_DAYS - 1);
  const dates = Array.from({length:LETTER_DAYS}, (_, i) => addDays(from, i));
  const inWeek = k_ => k_ >= from && k_ <= to;
  const acts = [...new Set(dates.map(d => activityFor(c, d, 14)).filter(a => a !== 'nap'))];
  const past = PAST[reg];
  const lines = [L.hi(c.name)];
  if (acts.length >= 2) lines.push(L.week.replace('{a}', past[acts[0]]).replace('{b}', past[acts[1]]));
  else if (acts.length) lines.push(`${past[acts[0]]}.`);
  const like = (c.interests ?? []).find(x => inWeek(x.on) && x.on !== c.born);
  if (like) lines.push(L.like.replace('{l}', josaOf(INTERESTS[like.id].label, '이', '가')));
  const picks = [...new Set((c.picks ?? []).filter(p => inWeek(p.date)).map(p => PICK_BY_ID[p.id].name))];
  if (picks.length) lines.push(L.pick.replace('{p}', josaOf(picks.join(', '), '을', '를')));
  // 내가 나눈 것: 두 줄까지 (음식 → 기분 → 운동). 안 남긴 주엔 아무 말 안 함
  const days = dates.map(d => c.days[d]).filter(Boolean);
  const foods = days.flatMap(d => d.meals.map(m => m.name)).reduce((m, n) => ({...m, [n]:(m[n] ?? 0) + 1}), {});
  const top = Object.keys(foods).sort((a, b) => foods[b] - foods[a])[0];
  const mine = [
    ...(top ? [(foods[top] > 1 ? L.food2 : L.food1).replace('{n}', top)] : []),
    ...(days.some(d => d.mood === 'good') ? [L.good] : days.some(d => d.mood === 'hard') ? [L.hard] : []),
    ...(days.find(d => d.moves.length) ? [L.move.replace('{t}', days.find(d => d.moves.length).moves[0].type)] : []),
  ].slice(0, 2);
  lines.push(...mine);
  const met = friends.flatMap(f => dates.filter(d => d >= f.at).map(d => ({f, ev:meetingOn(c, f.room, d)}))).find(x => x.ev);
  if (met) lines.push(`${met.ev.past[reg].replace('{r}', withRang(met.f.room.name))}.`);
  lines.push(L.bye);
  return {from, to, lines};
}
// 친구 캐릭터가 내 방에 놀러 오는 날: 친구가 된 다음 날부터, 마을에서 만나는 날은 빼고. 방향이 있는 값이라 서로 같은 날 오지는 않음
const GUEST_PERCENT = 25;
function guestOn(c, friends, date){
  return friends.find(f => f.at < date && !meetingOn(c, f.room, date) && hash(`${f.room.seed}|guest|${c.seed}|${date}`) % 100 < GUEST_PERCENT) ?? null;
}

// 가게 코인 목록: 아직 없는 것 중 날짜로 몇 개만 (매일 바뀜). 오늘 공짜 물건은 뺌
// ponytail: 통상 목록만. 시즌 한정은 겨울 소품 그림이 생기면 SEASON_ITEMS 로 따로 섞기
const SHOP_STOCK = 4;
function shopStock(c, today, free = null){
  const left = ALL_ITEMS.filter(k => !ownedItems(c, today).has(k) && k !== free);
  return left.map(k => [hash(`${c.seed}|stock|${today}|${k}`), k]).sort((a, b) => a[0] - b[0]).slice(0, SHOP_STOCK).map(([, k]) => k);
}

// 계산 확인: node check.js  (브라우저처럼 data.js → life.js 를 같은 공간에 불러온 뒤 검사)
const vm = require('vm'), fs = require('fs'), assert = require('assert');
const ctx = vm.createContext({btoa, atob, TextEncoder, TextDecoder, console});
for (const f of ['food.js', 'data.js', 'talk.js', 'life.js']) vm.runInContext(fs.readFileSync(`${__dirname}/${f}`, 'utf8'), ctx, {filename:f});
const run = code => vm.runInContext(code, ctx);
const L = run('({activityFor, interestsOn, growInterests, together, awayLog, daysBetween, addDays, ownedItems, shopItem, ITEM_ORDER, ALL_ITEMS, parseRecord, isEmptyParse, toCode, readCode, roomData, seasonOf, cleanLook, DEFAULT_LOOK, meetingOn, withRang})');
const eq = (a, b) => assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), b);

const c = {seed:12345, personality:'calm', born:'2026-10-01', visitDays:1, days:{}};
const today = '2026-11-04';
// 같은 날짜면 언제 다시 열어도 같은 일을 한다. 새벽에는 잔다
assert.strictEqual(L.activityFor(c, today, 14, 3), L.activityFor(c, today, 14, 3));
assert.strictEqual(L.activityFor(c, today, 2), 'nap');
// 기록이 없어도 시간이 지나면 관심사가 생긴다. 첫날엔 하나
assert.ok(L.interestsOn(c, today).length >= 2);
assert.strictEqual(L.interestsOn({...c, born:today}, today).length, 1);
// 운동을 많이 기록하면 산책이 앞당겨지지만, 그 외 관심사도 남는다
const moved = {...c, personality:'curious', days:Object.fromEntries(Array.from({length:6}, (_, i) =>
  [L.addDays(today, -i), {moves:[{type:'걷기', min:20}], meals:[], sleep:null, rest:false}]))};
assert.ok(L.interestsOn(moved, today).includes('walk'));
// 관심사 저장: 한 번 생긴 건 기록이 바뀌어도 그대로, 날짜는 3일 간격
const grown = L.growInterests(c, today);
assert.strictEqual(grown.length, 4);
eq(grown.map(x => x.on), ['2026-10-01', '2026-10-04', '2026-10-07', '2026-10-10']);
eq(L.growInterests({...moved, interests:grown}, today), JSON.parse(JSON.stringify(grown)));
assert.strictEqual(L.growInterests({...c, born:today, interests:[]}, today).length, 1);
// 저장된 관심사로 과거 날짜를 보면 그날까지 생긴 것만
assert.strictEqual(L.interestsOn({...c, interests:grown}, '2026-10-05').length, 2);
// 복귀 기록: 낮잠 없음, 연속 중복 없음, 3개까지. 어제까지 왔으면 비어 있음
const log = L.awayLog(c, '2026-10-20', today);
assert.strictEqual(log.length, 3);
assert.ok(log.every((x, i) => x.id !== 'nap' && x.id !== log[i - 1]?.id));
assert.strictEqual(L.awayLog(c, L.addDays(today, -1), today).length, 0);
assert.strictEqual(L.daysBetween('2026-10-31', '2026-11-02'), 2);

// 소품: 첫날엔 창문 + 고른 화분, 매일 오고 남기면 하루에 하나씩, 가게는 없는 것만
const day0 = {...c, born:today, visitDays:1, days:{}, got:['plant:2']};
eq([...L.ownedItems(day0, today)], ['window:0', 'plant:2']);
const day3 = {...day0, visitDays:4, days:{a:1, b:1, c:1}};
assert.strictEqual(L.ownedItems(day3, L.addDays(today, 3)).size, 5);
assert.ok(!L.ownedItems(day0, today).has(L.shopItem(day0, today)));
assert.strictEqual(L.shopItem({...day0, got:L.ALL_ITEMS}, today), null);
assert.strictEqual(new Set(L.ITEM_ORDER).size, L.ALL_ITEMS.length - 1);   // 화분 첫 종류만 첫 시작에서

// 한 줄 입력
const P = t => L.parseRecord(t, '간식');
// 첫 대화 버튼 (chat.js FIRST_PICKS): 누르면 뜻대로 기록돼야 함
{
  const picks = JSON.parse(require('fs').readFileSync(__dirname + '/chat.js', 'utf8').match(/const FIRST_PICKS = (\[.*?\]);/)[1].replace(/'/g, '"'));
  const [ate, slept, rested] = picks.map(P);
  assert.strictEqual(ate.meals.length, 1); assert.strictEqual(slept.sleep, 7);
  assert.ok(rested.rest && !rested.mood);
  assert.ok(P('오늘은 집에서 쉬었어요').rest);
  assert.ok(!P('쉬었다가 30분 걸었어').rest && P('쉬었다가 30분 걸었어').moves.length === 1);
}
eq(P('점심에 김밥, 30분 걸었어'), {sleep:null, moves:[{type:'걷기', min:30}], meals:[{when:'점심', name:'김밥'}], mood:null, rest:false});
eq(P('7시간 자고 아침에 계란 토스트 먹었어').sleep, 7);
eq(P('7시간 자고 아침에 계란 토스트 먹었어').meals, [{when:'아침', name:'계란 토스트'}]);
eq(P('점심에 김밥하고 라면 먹었어').meals, [{when:'점심', name:'김밥 라면'}]);
eq(P('헬스 1시간 했어').moves, [{type:'근력', min:60}]);
eq(P('6시간 반 잤어').sleep, 6.5);
eq(P('푹 잤어').sleep, 9);
eq(P('저녁에 마라탕 먹음').meals, [{when:'저녁', name:'마라탕'}]);
eq(P('오늘 너무 힘들었어').mood, 'hard');
assert.ok(P('아무것도 안 했어').rest);
assert.ok(L.isEmptyParse(P('ㅋㅋㅋ')));
assert.ok(L.isEmptyParse(P('잠깐 낮잠')));   // 낮잠은 밤잠 기록이 아님
eq(P('자전거 타고 저녁은 닭가슴살 샐러드').moves, [{type:'자전거', min:30}]);
eq(P('자전거 타고 저녁은 닭가슴살 샐러드').meals, [{when:'저녁', name:'닭가슴살 샐러드'}]);

// 친구 코드: 주고받아도 같고, 기록은 안 들어가고, 망가진 코드는 null
const me = {...c, name:'콩이', look:{...L.DEFAULT_LOOK, hair:3}, interests:grown, days:{[today]:{meals:[{when:'점심', name:'비밀'}]}}};
const code = L.toCode('room', L.roomData(me, {window:1, rug:2, bogus:9}));
const back = L.readCode(`이 링크로 와: https://x.io/?code=${code}`);
assert.strictEqual(back.type, 'room');
assert.strictEqual(back.data.name, '콩이');
assert.strictEqual(back.data.look.hair, 3);
eq(back.data.kinds, {window:1, rug:2});
assert.ok(!code.includes('비밀') && !Buffer.from(code.slice(3), 'base64').toString().includes('비밀'));
assert.strictEqual(L.readCode('H2.abcdefghijk'), null);
assert.strictEqual(L.readCode('아무 글'), null);
const evil = L.readCode(L.toCode('room', {s:1, l:[99, -1], n:'<img src=x onerror=alert(1)>aaaaaaaaaa', p:'nope', k:{rug:7}}));
assert.strictEqual(evil.data.look.hair, L.DEFAULT_LOOK.hair);
assert.strictEqual(evil.data.personality, 'calm');
assert.strictEqual(evil.data.name.length, 12);   // 이름은 12자, 화면에서는 esc로 그림
eq(evil.data.kinds, {window:0});
const gift = L.readCode(L.toCode('gift', {f:'콩이', s:1, t:2, g:1, it:'rug:1', d:today, r:5}));
eq(gift.data, {from:'콩이', fromSeed:1, to:2, greet:1, item:'rug:1', date:today});
assert.strictEqual(L.readCode(L.toCode('gift', {f:'a', s:1, t:2, g:99, d:today})), null);

assert.strictEqual(L.seasonOf('2026-11-08'), 'autumn');
assert.strictEqual(L.seasonOf('2027-01-02'), 'winter');
// 만남: 양쪽에서 같은 결과, 만나기 전 날짜엔 없음, 열흘이면 몇 번은 만남
const A = {seed:11, born:'2026-10-01'}, B = {seed:9999, born:'2026-10-20'};
const days10 = Array.from({length:10}, (_, i) => L.addDays('2026-11-01', i));
assert.ok(days10.every(d => L.meetingOn(A, B, d) === L.meetingOn(B, A, d)));
assert.strictEqual(L.meetingOn(A, B, '2026-10-10'), null);
const met = days10.filter(d => L.meetingOn(A, B, d)).length;
assert.ok(met >= 1 && met <= 8, `만난 날 ${met}`);
assert.strictEqual(L.withRang('콩이'), '콩이랑');
assert.strictEqual(L.withRang('하늘'), '하늘이랑');
// 질문에 대한 짧은 대답: 「6시간」만 쓰면 잠, 「2시간 걸었어」는 운동
assert.strictEqual(P('6시간').sleep, 6);
assert.strictEqual(P('7시간 반').sleep, 7.5);
assert.strictEqual(P('2시간 걸었어').sleep, null);
// 대사: 원래 대사는 남고 덧붙은 것이 뒤에. 모든 행동·시간대·날씨·계절·단계에 빈 칸이 없음
const T = run('({LINES, WORLD, DEEP, deepStage, ACTIVITIES})');
assert.strictEqual(T.LINES.calm.doing.plant[0], '잎이 조금 자란 것 같아요');
assert.strictEqual(T.LINES.calm.doing.plant.length, 5);
assert.strictEqual(T.LINES.calm.unknown, '이건 처음 보는 음식이에요');
for (const P of Object.values(T.LINES)){
  for (const a of Object.keys(T.ACTIVITIES)) assert.ok(P.doing[a].length >= 3, a);
  for (const t of ['morning','noon','evening','night']) assert.ok(P.hello[t].length >= 4, t);
}
for (const W of Object.values(T.WORLD)){
  for (const w of ['clear','cloud','rain','snow']) assert.ok(W.weather[w].length, w);
  for (const s of ['spring','summer','autumn','winter']) assert.ok(W.season[s].length, s);
}
eq([0, 6, 7, 20, 21, 59, 60, 400].map(T.deepStage), [0, 0, 1, 1, 2, 2, 3, 3]);
for (const D of Object.values(T.DEEP)) assert.strictEqual(D.length, 4);
// 대화창 예시 문구는 모두 알아듣는 말 (chat.js 의 HINT)
const HINT = vm.runInContext('(' + fs.readFileSync(`${__dirname}/chat.js`, 'utf8').match(/const HINT = (\{.*?\});/)[1] + ')', ctx);
for (const h of Object.values(HINT)) for (const t of h.replace('예: ', '').split(', ')) assert.ok(!L.isEmptyParse(P(t)), t);
// 질문 문맥으로 해석: 「6」= 잠, 처음 보는 말 = 식사, 「아니」= 넘김
const ANS = (t, k) => run(`parseAnswer(${JSON.stringify(t)}, ${JSON.stringify(k)}, '점심')`);
assert.strictEqual(ANS('6', 'sleep').sleep, 6);
eq(ANS('쌀국수집 신메뉴', 'meal').meals.length, 1);
eq(ANS('오코노미야키', 'meal').meals.length, 1); eq(ANS('오늘 시험 망쳤어', 'meal').meals.length, 0);
eq(ANS('클라이밍', 'move').moves, [{type:'운동', min:30}]);
assert.ok(ANS('안 먹었어', 'meal').skip); assert.strictEqual(ANS('안 좋아', 'mood').mood, 'hard'); assert.ok(!ANS('안 좋아', 'mood').skip); assert.ok(ANS('아니', 'move').skip);
assert.strictEqual(ANS('김밥', 'sleep').meals[0].name, '김밥');   // 다른 걸 말해도 알아들은 건 그대로
assert.ok(!ANS('ㅋㅋ', null).skip && L.isEmptyParse(ANS('ㅋㅋ', null)));
assert.strictEqual(P('푹 잤어').sleep, 9);
eq(['좋아', '보통', '힘들어', '안 좋아'].map(t => P(t).mood), ['good', 'soso', 'hard', 'hard']);
// 음식 단어: 처음 보는 이름도 끝말로 짐작, 한 글자는 끝에 올 때만
const H = t => run(`hits(${JSON.stringify(t)})`);
eq(H('마라탕'), ['마라탕']); eq(H('마라샹궈'), ['마라샹궈']); eq(H('소고기무국'), ['소고기', '국']);
eq(H('밥을'), ['밥']); eq(H('김치국'), ['김치', '국']);
eq(H('어떡해'), []); eq(H('면접'), []); eq(H('콩이랑'), []);
// 기록에 대한 대답은 묻는 말이 아님 (대답 뒤에 캐릭터가 다음 질문을 하므로 질문이 겹치면 안 됨)
for (const P_ of Object.values(T.LINES)) for (const t of [...Object.values(P_.mood).flat(), ...P_.ate]) assert.ok(!/\?\s*$/.test(t), t);
for (const A_ of Object.values(run('AFTER_RECORD'))) for (const t of Object.values(A_)) assert.ok(!/\?\s*$/.test(t), t);
// 공원 줍기: 같은 날짜면 같은 것, 계절 안에서
const PK = run('({pickOn, PICKS, PICK_BY_ID})');
assert.strictEqual(PK.pickOn(c, '2026-11-11'), PK.pickOn(c, '2026-11-11'));
assert.ok(PK.PICKS.autumn.includes(PK.pickOn(c, '2026-11-11')) && PK.PICKS.winter.includes(PK.pickOn(c, '2026-12-25')));
// 가상 대화에서 나온 것들 (2026-11-11)
assert.strictEqual(P('최악이야').mood, 'hard'); assert.strictEqual(P('기뻐').mood, 'good');
assert.strictEqual(P('12시에 자서 8시에 일어났어').sleep, 8); assert.strictEqual(P('11시에 자고 7시에 일어남').sleep, 8);
assert.ok(ANS('아직', 'meal').skip); assert.ok(ANS('몰라', 'mood').skip);
assert.strictEqual(ANS('응', 'sleep').sleep, 7); eq(ANS('응', 'move').moves, [{type:'운동', min:30}]); assert.strictEqual(ANS('응', 'meal').meals.length, 0);
const TK = run('({MOVE_TALK, OUTDOOR, SKIP_TALK, CHITCHAT, CHAT_ELSE, MOVE_TYPES})');
for (const reg of ['casual', 'polite']){
  for (const type of Object.keys(TK.MOVE_TYPES)) assert.ok(TK.MOVE_TALK[reg][type] && !/\?\s*$/.test(TK.MOVE_TALK[reg][type]), type);
  for (const k of ['mood', 'sleep', 'meal', 'move']) assert.ok(TK.SKIP_TALK[reg][k] && !/\?\s*$/.test(TK.SKIP_TALK[reg][k]), k);
  for (const [, t] of TK.CHITCHAT) assert.ok(!/\?\s*$/.test(t[reg]), t[reg]);   // 잡담 대답 뒤에 질문을 다시 하므로
}
for (const t of Object.values(run('ATE_TALK')).flat()) assert.ok(t.includes('{n}') && !/\?\s*$/.test(t), t);
assert.ok(!TK.OUTDOOR.includes('수영') && !TK.OUTDOOR.includes('근력'));
// 꾸준함 보상: 같은 일은 하루 한 번, 하루 상한 30, 돌아온 날·레벨업은 상한 밖, 레벨은 누적이라 안 내려감
const RW = run('({earnCoins, levelOf, lookOwned, COIN})');
let w = {coins:0, earnDay:null, earned:0, gotKinds:[], looks:[]};
const E = (k, n, cap) => { const r = RW.earnCoins(w, k, n, '2026-11-12', cap); w = r.state; return r.got; };
assert.strictEqual(E('visit', 10), 10); assert.strictEqual(E('visit', 10), 0);
['mood', 'sleep', 'meal', 'move', 'park'].forEach(k => E(k, 4));
assert.strictEqual(w.coins, 30);   // 10 + 4×5 = 30, 상한 딱
assert.strictEqual(E('back', 20, false), 20); assert.strictEqual(w.coins, 50);
w = RW.earnCoins(w, 'visit', 10, '2026-11-13').state; assert.strictEqual(w.coins, 60);   // 다음 날 다시
const V = n => ({visits:Array.from({length:n}, (_, i) => L.addDays('2026-01-01', i))});
eq([0, 4, 5, 14, 15, 40, 80, 200].map(n => RW.levelOf(V(n))), [0, 0, 1, 1, 2, 3, 4, 4]);
assert.ok(RW.lookOwned({looks:[]}, 'hair', 1) && !RW.lookOwned({looks:[]}, 'hair', 7) && RW.lookOwned({looks:['hair:7']}, 'hair', 7));
for (const t of Object.values(run('SLEEP_ACK')).flatMap(Object.values)) assert.ok(t.includes('{h}') && !/\?\s*$/.test(t), t);
for (const t of Object.values(run('PLAY_TALK')).flatMap(Object.values)) assert.ok(!/\?\s*$/.test(t), t);
for (const t of Object.values(run('FRIEND_THANKS')).flatMap(Object.values)) assert.ok(!/\?\s*$/.test(t), t);
console.log('check.js ok');

// ── 다시 오면 달라져 있는 것 ──
const N = run('({recallLine, letterOf, letterCount, guestOn, meetingOn})');
const rec = (o = {}) => ({mood:null, rest:false, sleep:null, moves:[], meals:[], ...o});
const me2 = {seed:777, name:'콩이', personality:'calm', born:'2026-11-01', interests:[{id:'read', on:'2026-11-01'}, {id:'plant', on:'2026-11-04'}], picks:[{id:'maple', date:'2026-11-03'}], days:{}};
// 지난 기록이 없거나 7일보다 오래되면 꺼내지 않음, 어제면 「어제」
assert.strictEqual(N.recallLine(me2, '2026-11-18', 'polite'), null);
assert.strictEqual(N.recallLine({...me2, days:{'2026-11-05':rec({meals:[{when:'점심', name:'김밥'}]})}}, '2026-11-18', 'polite'), null);
assert.strictEqual(N.recallLine({...me2, days:{'2026-11-17':rec({meals:[{when:'점심', name:'김밥'}]})}}, '2026-11-18', 'polite'), '어제 김밥 먹었다고 했죠. 그 얘기 듣고 배고팠어요');
assert.ok(N.recallLine({...me2, days:{'2026-11-14':rec({sleep:5.5})}}, '2026-11-18', 'casual').startsWith('저번에 5시간 반밖에'));
// 잠은 적게 잔 날만, 보통 기분은 꺼내지 않음 (평가 X)
assert.strictEqual(N.recallLine({...me2, days:{'2026-11-17':rec({sleep:7, mood:'soso'})}}, '2026-11-18', 'casual'), null);
// 편지: 7일마다, 그 주 이야기만. 안 남긴 주엔 내 기록 줄 없음
assert.strictEqual(N.letterCount(me2, '2026-11-07'), 0);
assert.strictEqual(N.letterCount(me2, '2026-11-15'), 2);
const l1 = N.letterOf({...me2, days:{'2026-11-02':rec({meals:[{when:'점심', name:'김밥'}], mood:'good'}), '2026-11-03':rec({meals:[{when:'저녁', name:'김밥'}]})}}, 1, 'polite');
eq([l1.from, l1.to], ['2026-11-01', '2026-11-07']);
assert.ok(l1.lines[0] === '콩이예요.' && l1.lines.at(-1) === '다음 주에도 여기 있을게요.');
assert.ok(l1.lines.includes('요즘은 식물 돌보기가 좋아졌어요.') && l1.lines.includes('공원에서 단풍잎을 주워서 병에 넣었어요.'));
assert.ok(l1.lines.includes('김밥 이야기를 자주 들었어요. 저도 먹어 보고 싶어요.') && l1.lines.includes('좋았다고 말해 준 날, 저도 같이 좋았어요.'));
const l2 = N.letterOf(me2, 2, 'casual');
assert.ok(!l2.lines.some(t => /얘기|이야기를|말해 준/.test(t)), '기록 없는 주에 내 기록 이야기를 하면 안 됨');
// 친구 방문: 친구가 된 날엔 안 옴, 만나는 날과 겹치지 않음, 같은 날짜면 늘 같은 결과
const fr = [{at:'2026-11-01', room:{seed:4242, born:'2026-10-01', name:'모모'}}];
const days30 = Array.from({length:60}, (_, i) => run(`addDays('2026-11-02', ${i})`));
const visits = days30.filter(d => N.guestOn(me2, fr, d));
assert.ok(visits.length > 3 && visits.length < 30, `방문 ${visits.length}일`);
assert.ok(visits.every(d => !N.meetingOn(me2, fr[0].room, d)));
assert.strictEqual(N.guestOn(me2, fr, '2026-11-01'), null);
console.log('다시 오기 검사 통과');

// ── 가게 목록: 하루 4개, 같은 날은 같게, 날이 바뀌면 달라짐, 오늘 공짜는 빠짐 ──
const SS = run('({shopStock, shopItem})');
const sc = {seed:99, born:'2026-11-20', visitDays:1, days:{}, got:[]};
const s1 = SS.shopStock(sc, '2026-11-22'), free = SS.shopItem(sc, '2026-11-22');
assert.strictEqual(s1.length, 4);
eq(SS.shopStock(sc, '2026-11-22'), JSON.parse(JSON.stringify(s1)));
assert.notDeepStrictEqual(JSON.parse(JSON.stringify(SS.shopStock(sc, '2026-11-23'))), JSON.parse(JSON.stringify(s1)));
assert.ok(!SS.shopStock(sc, '2026-11-22', free).includes(free));
console.log('가게 목록 검사 통과');

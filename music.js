// 배경 음악: Apple Cider (Zane Little Music, CC0 · opengameart.org/content/apple-cider), 96kbps로 줄임
// 브라우저가 자동 재생을 막아서 첫 터치에 작게 시작. 끄기·켜기는 캐릭터 페이지 「설정」, 이 브라우저에 기억
const bgm = new Audio('bgm.mp3');
bgm.loop = true; bgm.volume = .25; bgm.preload = 'none';   // 켤 때까지 2.5MB를 받지 않음
const MUSIC_KEY = 'haru2-music';
const musicOn = () => localStorage.getItem(MUSIC_KEY) !== 'off';
let musicStarted = false;
function playMusic(){ if (musicOn()) bgm.play().then(() => { musicStarted = true; }).catch(() => {}); }
addEventListener('pointerdown', playMusic, {once:true});
document.addEventListener('visibilitychange', () => { if (document.hidden) bgm.pause(); else if (musicStarted) playMusic(); });   // 다른 앱으로 가면 멈춤
document.addEventListener('click', e => {
  const b = e.target.closest('#musicBtn'); if (!b) return;
  localStorage.setItem(MUSIC_KEY, musicOn() ? 'off' : 'on');
  if (musicOn()) playMusic(); else bgm.pause();
  b.textContent = musicOn() ? '음악 끄기' : '음악 켜기';
});

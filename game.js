// TypeBlast Pro — all-in-one enhanced game
// Features: real-time settings, explosion particles, laser beam, start/gameover, avatars, levels, mobile input

(() => {
  // DOM
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');

  const uiScore = document.getElementById('ui-score');
  const uiScoreTop = document.getElementById('ui-score-top');
  const uiHigh = document.getElementById('ui-highscore');
  const uiLives = document.getElementById('ui-lives');
  const uiWpm = document.getElementById('ui-wpm');
  const uiAcc = document.getElementById('ui-acc');
  const uiLevel = document.getElementById('ui-level');

  const typedTxt = document.getElementById('typedTxt');
  const hiddenInput = document.getElementById('hiddenInput');
  const btnStart = document.getElementById('btn-start');
  const btnPause = document.getElementById('btn-pause');
  const btnReset = document.getElementById('btn-reset');

  const speedControl = document.getElementById('speedControl');
  const bgColorPicker = document.getElementById('bgColor');
  const textColorPicker = document.getElementById('textColor');
  const accentColorPicker = document.getElementById('accentColor');
  const difficultySelect = document.getElementById('difficulty');
  const soundToggle = document.getElementById('soundToggle');

  const startModal = document.getElementById('startModal');
  const overlay = document.getElementById('overlay');
  const startNow = document.getElementById('startNow');
  const closeStart = document.getElementById('closeStart');

  const gameOverModal = document.getElementById('gameOverModal');
  const gameOverText = document.getElementById('gameOverText');
  const playAgain = document.getElementById('playAgain');
  const goHome = document.getElementById('goHome');

  const avatarList = document.getElementById('avatarList');
  const leaderboardEl = document.getElementById('leaderboard');
  const clearLeaderboard = document.getElementById('clearLeaderboard');

  // Canvas size (center area 60% of window width)
  function resizeCanvas(){
    const cw = Math.floor(window.innerWidth * 0.60);
    canvas.width = Math.max(480, cw);
    canvas.height = Math.max(380, window.innerHeight - 180);
  }
  window.addEventListener('resize', resizeCanvas);
  resizeCanvas();

  // Settings state
  let settings = {
    fallSpeedBase: Number(speedControl.value),
    bgColor: bgColorPicker.value,
    textColor: textColorPicker.value,
    accent: accentColorPicker.value,
    difficulty: difficultySelect.value,
    sound: soundToggle.checked
  };

  // Game state
  let enemies = [];
  let particles = [];
  let lasers = []; // active laser beams (from player to target)
  let score = 0;
  let highScore = Number(localStorage.getItem('tb_high') || 0);
  let lives = 5;
  let typed = '';
  let typedChars = 0;
  let correctChars = 0;
  let startTime = null;
  let running = false;
  let paused = false;
  let spawnTimer = 0;
  let spawnInterval = 1500;
  let level = 1;
  let avatarSelected = 0;

  // Word lists (english + sample uz)
  const WORDS = [
    'alpha','rocket','galaxy','vector','system','module','laser','shield','orbit','engine',
    'pilot','boost','comet','asteroid','nova','signal','cipher','photon','quantum','matrix',
    'yulduz','raketa','sayyora','kod','tizim','modul','lazer','shild'
  ];

  // Avatars (simple colored squares + initials)
  const AVATARS = [
    {name:'A', color:'#00eaff'},
    {name:'B', color:'#ff7b7b'},
    {name:'C', color:'#7c5cff'},
    {name:'D', color:'#4dffb8'}
  ];

  // Audio (WebAudio simple effects)
  const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  function playBeep(freq=900, dur=0.05, type='sine', vol=0.04){
    if(!settings.sound) return;
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.value = vol;
    o.connect(g); g.connect(audioCtx.destination);
    o.start();
    g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + dur);
    o.stop(audioCtx.currentTime + dur + 0.02);
  }
  function playBoom(vol=0.12){
    if(!settings.sound) return;
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = 'sawtooth'; o.frequency.value = 80;
    g.gain.value = vol;
    o.connect(g); g.connect(audioCtx.destination);
    o.start();
    g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + 0.25);
    o.stop(audioCtx.currentTime + 0.3);
  }

  // Populate avatars DOM
  function renderAvatars(){
    avatarList.innerHTML = '';
    AVATARS.forEach((a, i) => {
      const div = document.createElement('div');
      div.className = 'avatar' + (i===avatarSelected ? ' selected':'');
      div.title = 'Avatar ' + a.name;
      div.style.background = a.color;
      div.textContent = a.name;
      div.addEventListener('click', ()=>{ avatarSelected = i; renderAvatars(); });
      avatarList.appendChild(div);
    });
  }
  renderAvatars();

  // Leaderboard functions (local)
  const LB_KEY = 'tb_leaderboard_v1';
  function loadLeaderboard(){
    leaderboardEl.innerHTML = '';
    const raw = localStorage.getItem(LB_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    arr.slice(0,10).forEach(it=>{
      const li = document.createElement('li');
      const d = new Date(it.date);
      li.innerHTML = `${it.score} — WPM:${it.wpm} — ${it.acc}% <span class="muted">(${d.toLocaleDateString()})</span>`;
      leaderboardEl.appendChild(li);
    });
  }
  function saveLeaderboard(entry){
    const raw = localStorage.getItem(LB_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    arr.push(entry);
    arr.sort((a,b)=>b.score-a.score);
    localStorage.setItem(LB_KEY, JSON.stringify(arr.slice(0,30)));
    loadLeaderboard();
  }
  clearLeaderboard.onclick = ()=>{ localStorage.removeItem(LB_KEY); loadLeaderboard(); };

  loadLeaderboard();
  uiHigh.innerText = highScore;

  // Helpers
  function rand(min,max){ return Math.random()*(max-min)+min; }
  function now(){ return performance.now(); }

  // Enemy class
  class Enemy {
    constructor(word){
      this.word = word;
      this.x = rand(60, canvas.width - 60);
      this.y = -40;
      // base speed depends on difficulty + level + base
      const diffFactor = settings.difficulty === 'easy' ? 0.8 : settings.difficulty === 'hard' ? 1.25 : 1.0;
      this.speed = (settings.fallSpeedBase / 10) * diffFactor + (level-1)*0.01 + rand(0,0.02);
      this.progress = 0;
      this.dead = false;
      this.type = enemyTypeFromLetter(word[0]);
    }
    update(dt){
      this.y += this.speed * dt;
    }
    draw(ctx){
      // ship shape
      ctx.save();
      ctx.translate(this.x, this.y);
      ctx.fillStyle = settings.accent;
      ctx.beginPath();
      ctx.moveTo(-22,-14); ctx.lineTo(22,-14); ctx.lineTo(0,16); ctx.closePath();
      ctx.fill();

      // word
      ctx.font = this.type === 'small' ? '18px monospace' : this.type === 'medium' ? '24px monospace' : '30px monospace';
      ctx.textAlign = 'center';
      // draw typed prefix in highlight
      const typedPart = this.word.slice(0, this.progress);
      const rest = this.word.slice(this.progress);
      ctx.fillStyle = settings.textColor;
      ctx.fillText(typedPart + rest, 0, 34);

      // highlight typed overlay
      if(this.progress>0){
        ctx.fillStyle = '#ffe600';
        ctx.fillText(typedPart, 0, 34);
      }

      ctx.restore();
    }
  }

  // determine enemy type by first letter
  function enemyTypeFromLetter(letter){
    letter = (letter||'').toLowerCase();
    if('abcde'.includes(letter)) return 'small';
    if('fghijklm'.includes(letter)) return 'medium';
    return 'big';
  }

  // Particle for explosion
  class Particle {
    constructor(x,y,vx,vy,life,color){
      this.x=x; this.y=y; this.vx=vx; this.vy=vy; this.life=life; this.age=0; this.color=color;
    }
    update(dt){ this.age+=dt; this.x+=this.vx*dt; this.y+=this.vy*dt; this.vy+=0.0006*dt; }
    draw(ctx){
      const t = 1 - Math.min(1, this.age/this.life);
      ctx.globalAlpha = t;
      ctx.fillStyle = this.color;
      ctx.beginPath();
      ctx.arc(this.x,this.y,4*t,0,Math.PI*2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }

  // Laser beam
  class Laser {
    constructor(fromX,fromY,toX,toY,dur=200){
      this.fx=fromX; this.fy=fromY; this.tx=toX; this.ty=toY; this.t=0; this.dur=dur;
    }
    update(dt){ this.t += dt; }
    draw(ctx){
      const p = Math.min(1, this.t / this.dur);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineWidth = 4 + 6*(1-p);
      ctx.strokeStyle = settings.accent;
      ctx.beginPath();
      ctx.moveTo(this.fx, this.fy);
      // slight wobble using sin
      const midX = this.fx + (this.tx - this.fx)*p + Math.sin(p*10)*6;
      const midY = this.fy + (this.ty - this.fy)*p;
      ctx.quadraticCurveTo(midX, midY, this.tx, this.ty);
      ctx.stroke();
      ctx.restore();
    }
    isDone(){ return this.t >= this.dur; }
  }

  // spawn logic influenced by level, difficulty
  function spawnEnemy(){
    const w = WORDS[Math.floor(Math.random()*WORDS.length)];
    enemies.push(new Enemy(w));
  }

  // spawn loop
  function spawnLoop(ts){
    if(!running || paused) return;
    spawnTimer += 16;
    const targetInterval = Math.max(450, spawnInterval - (level-1)*60);
    if(spawnTimer > targetInterval){
      spawnEnemy();
      spawnTimer = 0;
    }
    // schedule next using RAF in gameLoop
  }

  // update/draw loop
  let last = now();
  function gameLoop(){
    if(!running) return;
    if(paused){ last = now(); requestAnimationFrame(gameLoop); return; }
    const cur = now();
    let dt = cur - last;
    if(dt > 60) dt = 60;
    last = cur;

    // background
    ctx.fillStyle = settings.bgColor;
    ctx.fillRect(0,0,canvas.width,canvas.height);

    // stars (decor)
    for(let i=0;i<40;i++){
      ctx.fillStyle = 'rgba(255,255,255,0.02)';
      ctx.fillRect((i*73)%canvas.width, (i*97)%canvas.height, 1,1);
    }

    // update enemies
    for(let i=enemies.length-1;i>=0;i--){
      const e = enemies[i];
      e.update(dt);
      // if off screen -> lose life
      if(e.y > canvas.height + 40){
        // miss
        enemies.splice(i,1);
        lives -= 1;
        uiLives.innerText = lives;
        playBoom(0.08);
        // reset combo etc in extended version
        if(lives <= 0){ endGame(); return; }
      }
    }

    // update particles
    for(let i=particles.length-1;i>=0;i--){
      particles[i].update(dt);
      if(particles[i].age > particles[i].life) particles.splice(i,1);
    }

    // update lasers
    for(let i=lasers.length-1;i>=0;i--){
      lasers[i].update(dt);
      if(lasers[i].isDone()) lasers.splice(i,1);
    }

    // draw enemies
    enemies.forEach(e=> e.draw(ctx));

    // draw particles
    particles.forEach(p => p.draw(ctx));

    // draw lasers on top
    lasers.forEach(l => l.draw(ctx));

    // HUD typed
    ctx.save();
    ctx.shadowBlur = 0;
    ctx.fillStyle = settings.textColor;
    ctx.font = '20px Inter, monospace';
    // typed shown via DOM too
    ctx.restore();

    // update stats displays
    updateUI();

    // spawn control
    spawnLoop();

    requestAnimationFrame(gameLoop);
  }

  // UI update
  function updateUI(){
    document.getElementById('ui-score').innerText = score;
    uiScoreTop.innerText = score;
    uiScore.innerText = score;
    uiHigh.innerText = highScore;
    uiLives.innerText = lives;
    uiLevel.innerText = level;

    const minutes = Math.max(0.001, (now() - (startTime||now()))/60000);
    const wpm = Math.round((typedChars/5)/minutes);
    uiWpm.innerText = isFinite(wpm)?wpm:0;

    const acc = typedChars===0?100:Math.round((correctChars/typedChars)*100);
    uiAcc.innerText = acc + '%';
    typedTxt.innerText = typed;
  }

  // handle typing input
  function handleKey(ch){
    if(!running || paused) return;
    if(ch.length !== 1) return;
    typedChars++;
    typed += ch.toLowerCase();
    typedTxt.innerText = typed;

    // choose best candidate enemy which starts with typed and is nearest to bottom (highest y)
    let candidates = enemies.filter(en => en.word.startsWith(typed));
    if(candidates.length === 0){
      // wrong prefix — small feedback
      playBeep(220,0.03,'square',0.02);
      return;
    }
    // choose enemy with largest y (closest)
    candidates.sort((a,b)=>b.y - a.y);
    const target = candidates[0];
    target.progress = typed.length;
    playBeep(900,0.03,'sine',0.02);

    // if full word typed
    if(typed === target.word){
      correctChars += target.word.length;
      score += Math.round(target.word.length * 10 * (1 + (level-1)*0.1));
      // laser from bottom center to target
      const fx = canvas.width/2;
      const fy = canvas.height - 10;
      lasers.push(new Laser(fx, fy, target.x, target.y, 200));

      // explosion particles
      for(let i=0;i<18;i++){
        particles.push(new Particle(target.x + rand(-8,8), target.y + rand(-6,6), rand(-0.25,0.25), rand(-0.5,-0.1), 700 + rand(0,500), `hsl(${rand(30,60)},100%,60%)`));
      }
      playBoom(0.15);
      // remove target
      const idx = enemies.indexOf(target);
      if(idx !== -1) enemies.splice(idx,1);

      // clear typed
      typed = '';
      typedTxt.innerText = '';

      // level progression by score
      if(score >= level * 200){
        levelUp();
      }

      // save highscore
      if(score > highScore){ highScore = score; localStorage.setItem('tb_high', highScore); }
      // save to leaderboard short-term (added on game end)
    }
  }

  // Level up
  function levelUp(){
    level += 1;
    // slight spawn and speed increase
    spawnInterval = Math.max(600, spawnInterval - 80);
    // visual feedback: burst particles at center
    for(let i=0;i<30;i++) particles.push(new Particle(canvas.width/2 + rand(-60,60), canvas.height/2 + rand(-40,40), rand(-0.5,0.5), rand(-0.5,0.5), 900 + rand(0,800), `hsl(${rand(0,360)},80%,60%)`));
    playBeep(1200,0.12,'triangle',0.06);
  }

  // End game
  function endGame(){
    running = false;
    paused = false;
    // save leaderboard
    const minutes = Math.max(0.001, (now() - (startTime||now()))/60000);
    const wpm = Math.round((typedChars/5)/minutes);
    const acc = typedChars===0?100:Math.round((correctChars/typedChars)*100);
    saveLeaderboard({score, wpm, acc, date: (new Date()).toISOString()});

    // show modal
    gameOverText.innerHTML = `Ball: <b>${score}</b><br>WPM: <b>${wpm}</b> — Aniqlik: <b>${acc}%</b>`;
    document.getElementById('gameOverModal').classList.remove('hidden');
    overlay.classList.remove('hidden');

    playBoom(0.28);
  }

  // Reset game
  function resetGame(){
    enemies = [];
    particles = [];
    lasers = [];
    score = 0;
    lives = 5;
    typed = '';
    typedChars = 0;
    correctChars = 0;
    level = 1;
    spawnInterval = 1500;
    startTime = null;
    running = false;
    paused = false;
    uiHigh.innerText = highScore;
    updateUI();
  }

  // Input bindings
  // Keyboard
  window.addEventListener('keydown', (e)=>{
    if(e.key === 'Escape'){ paused = !paused; btnPause.textContent = paused?'Resume':'Pause'; }
    if(!running) return;
    if(e.key.length === 1){
      handleKey(e.key);
    } else if(e.key === 'Backspace'){
      // remove last char typed (allow correction)
      typed = typed.slice(0,-1);
      typedTxt.innerText = typed;
    }
  });

  // Hidden input for mobile soft keyboard
  canvas.addEventListener('touchstart', (e)=>{ hiddenInput.focus(); }, {passive:true});
  canvas.addEventListener('mousedown', ()=>{ hiddenInput.focus(); });

  hiddenInput.addEventListener('input', (e)=>{
    const val = e.target.value;
    if(!val) return;
    // take only last char
    const ch = val[val.length-1];
    e.target.value = '';
    handleKey(ch);
  });

  // Buttons
  btnStart.addEventListener('click', ()=>{ openStartModal(); });
  startNow.addEventListener('click', ()=>{ startGame(); closeStartModal(); });
  closeStart.addEventListener('click', closeStartModal);

  btnPause.addEventListener('click', ()=>{ paused = !paused; btnPause.textContent = paused?'Resume':'Pause'; });
  btnReset.addEventListener('click', ()=>{ resetGame(); });

  playAgain.addEventListener('click', ()=>{
    document.getElementById('gameOverModal').classList.add('hidden');
    overlay.classList.add('hidden');
    resetGame();
    startGame();
  });
  goHome.addEventListener('click', ()=>{ document.getElementById('gameOverModal').classList.add('hidden'); overlay.classList.add('hidden'); });

  // Settings real-time bindings
  speedControl.oninput = (e) => { settings.fallSpeedBase = Number(e.target.value); enemies.forEach(en=>en.speed = (settings.fallSpeedBase/10) + (level-1)*0.01); };
  bgColorPicker.oninput = (e) => { settings.bgColor = e.target.value; document.documentElement.style.setProperty('--bg', settings.bgColor); settings.bgColor = e.target.value; updateColors(); };
  textColorPicker.oninput = (e) => { settings.textColor = e.target.value; updateColors(); };
  accentColorPicker.oninput = (e) => { settings.accent = e.target.value; updateColors(); };
  difficultySelect.onchange = (e) => { settings.difficulty = e.target.value; };
  soundToggle.onchange = (e) => { settings.sound = e.target.checked; };

  function updateColors(){
    // apply variables to CSS for visual cues
    document.documentElement.style.setProperty('--text', settings.textColor);
    document.documentElement.style.setProperty('--accent', settings.accent);
    // propagate to existing elements if needed
  }

  // Start / modal handlers
  function openStartModal(){
    overlay.classList.remove('hidden');
    startModal.classList.remove('hidden');
  }
  function closeStartModal(){ overlay.classList.add('hidden'); startModal.classList.add('hidden'); }

  // Start game
  function startGame(){
    resetGame();
    running = true;
    paused = false;
    startTime = now();
    last = now();
    // populate initial enemies a bit for immediate activity
    for(let i=0;i<3;i++) spawnEnemy();
    requestAnimationFrame(gameLoop);
  }

  // Utility: spawn immediate
  function spawnEnemy(){
    enemies.push(new Enemy(WORDS[Math.floor(Math.random()*WORDS.length)]));
  }

  // save leaderboard wrapper (uses functions defined earlier)
  function saveLeaderboard(entry){
    const raw = localStorage.getItem('tb_leaderboard_v1');
    const arr = raw ? JSON.parse(raw) : [];
    arr.push(entry);
    arr.sort((a,b)=>b.score-a.score);
    localStorage.setItem('tb_leaderboard_v1', JSON.stringify(arr.slice(0,30)));
    loadLeaderboard();
  }

  // expose for debugging
  window.TypeBlast = { startGame, resetGame, endGame };

  // initial UI updates
  updateUI();
  loadLeaderboard();
  renderAvatars();
  updateColors();

})();

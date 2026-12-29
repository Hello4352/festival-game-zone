
(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);

  const balls = Array.from(document.querySelectorAll(".ball"));
  const startButton = $("startButton");
  const statusText = $("status");
  const countdownText = $("countdown");

  const fireworksCanvas = $("fireworks");
  const fireworksCtx = fireworksCanvas
    ? fireworksCanvas.getContext("2d")
    : null;

  let isDrawing = false;

  // 오디오 변수
  let audioContext = null;
  let drumBuffer = null;
  let drumSource = null;

  // 공 회전 변수
  let ballIntervals = [];
  let bonusBallInterval = null;

  // 보너스 공
  let bonusBall = null;

  // 폭죽 변수
  let fireworksParticles = [];
  let fireworksAnimation = null;
  let fireworksTimers = [];
  let fireworksRunning = false;
  let fireworksEndTimer = null;

  const LOTTO_CONFIG = {
    countdownSeconds: 3,
    spinInterval: 110,

    minNumber: 1,
    maxNumber: 45,

    // 공 공개 간격
    normalRevealTime: 2000,
    sixthRevealTime: 3100,
    bonusRevealTime: 2000,

    // 폭죽 지속 시간
    fireworksDuration: 4500
  };

  // =====================================
  // 전체 추첨 시간 계산
  // =====================================

  const DRAW_TIMING = {
    firstFive: LOTTO_CONFIG.normalRevealTime,
    sixth: LOTTO_CONFIG.sixthRevealTime,
    seventh: LOTTO_CONFIG.bonusRevealTime
  };

  DRAW_TIMING.revealTimes = [
    DRAW_TIMING.firstFive,
    DRAW_TIMING.firstFive * 2,
    DRAW_TIMING.firstFive * 3,
    DRAW_TIMING.firstFive * 4,
    DRAW_TIMING.firstFive * 5,
    DRAW_TIMING.firstFive * 5 + DRAW_TIMING.sixth,
    DRAW_TIMING.firstFive * 5 +
      DRAW_TIMING.sixth +
      DRAW_TIMING.seventh
  ];

  DRAW_TIMING.total =
    DRAW_TIMING.revealTimes[6];

  // =====================================
  // 보너스볼 생성
  // =====================================

  function createBonusBall() {
    if (!balls.length) return;

    const section = document.createElement("div");

    section.className = "bonus-ball-section";

    section.style.display = "flex";
    section.style.flexDirection = "column";
    section.style.alignItems = "center";
    section.style.justifyContent = "center";
    section.style.gap = "12px";
    section.style.margin = "25px auto";
    section.style.width = "fit-content";

    const label = document.createElement("div");

    label.textContent = "BONUS BALL";

    label.style.fontSize = "18px";
    label.style.fontWeight = "bold";
    label.style.textAlign = "center";
    label.style.color = "#ffdf70";

    bonusBall = document.createElement("div");

    bonusBall.className = "ball bonus-ball";
    bonusBall.textContent = "?";

    section.appendChild(label);
    section.appendChild(bonusBall);

    balls[0].parentElement.insertAdjacentElement(
      "afterend",
      section
    );
  }

  createBonusBall();

  // =====================================
  // 기본 문구
  // =====================================

  if ($("lottoEyebrow")) {
    $("lottoEyebrow").textContent = "LOTTO DRAW";
  }

  if ($("lottoTitle")) {
    $("lottoTitle").textContent = "LOTTO";
  }

  if ($("lottoSubtitle")) {
    $("lottoSubtitle").textContent =
      "행운의 번호를 추첨합니다.";
  }

  if ($("lottoFooter")) {
    $("lottoFooter").textContent = "GOOD LUCK!";
  }

  // =====================================
  // 오디오 준비
  // =====================================

  async function prepareAudio() {
    if (!audioContext) {
      const AudioContextClass =
        window.AudioContext || window.webkitAudioContext;

      if (!AudioContextClass) {
        throw new Error(
          "이 브라우저는 오디오를 지원하지 않습니다."
        );
      }

      audioContext = new AudioContextClass();
    }

    if (audioContext.state === "suspended") {
      await audioContext.resume();
    }

    if (!drumBuffer) {
      const response = await fetch(
        "sounds/drum-roll.mp3"
      );

      if (!response.ok) {
        throw new Error(
          "드럼롤 MP3 파일을 불러오지 못했습니다."
        );
      }

      const arrayBuffer = await response.arrayBuffer();

      drumBuffer =
        await audioContext.decodeAudioData(arrayBuffer);
    }
  }

  // =====================================
  // 드럼롤 재생
  // =====================================

  function playDrumRoll() {
    stopDrumRoll();

    if (!drumBuffer || !audioContext) return;

    const source = audioContext.createBufferSource();

    source.buffer = drumBuffer;
    source.connect(audioContext.destination);

    drumSource = source;

    source.onended = () => {
      if (drumSource === source) {
        drumSource = null;
      }
    };

    source.start();
  }

  // =====================================
  // 드럼롤 정지
  // =====================================

  function stopDrumRoll() {
    if (!drumSource) return;

    const source = drumSource;
    drumSource = null;

    try {
      source.stop();
    } catch (error) {}
  }

  // =====================================
  // 마지막 공 쾅 효과음
  // =====================================

  function playBoom() {
    if (!audioContext) return;

    const ctx = audioContext;

    if (ctx.state === "suspended") {
      ctx.resume();
    }

    const now = ctx.currentTime;

    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();

    oscillator.type = "sine";

    oscillator.frequency.setValueAtTime(100, now);

    oscillator.frequency.exponentialRampToValueAtTime(
      25,
      now + 0.65
    );

    gain.gain.setValueAtTime(1, now);

    gain.gain.exponentialRampToValueAtTime(
      0.001,
      now + 0.75
    );

    oscillator.connect(gain);
    gain.connect(ctx.destination);

    oscillator.start(now);
    oscillator.stop(now + 0.8);

    // 충격 노이즈

    const bufferSize = ctx.sampleRate * 0.45;

    const buffer = ctx.createBuffer(
      1,
      bufferSize,
      ctx.sampleRate
    );

    const data = buffer.getChannelData(0);

    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = ctx.createBufferSource();
    const noiseGain = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    noise.buffer = buffer;

    filter.type = "lowpass";
    filter.frequency.value = 180;

    noiseGain.gain.setValueAtTime(0.7, now);

    noiseGain.gain.exponentialRampToValueAtTime(
      0.001,
      now + 0.4
    );

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(ctx.destination);

    noise.start(now);
    noise.stop(now + 0.45);
  }

  // =====================================
  // 폭죽 캔버스 크기 설정
  // =====================================

  function resizeFireworksCanvas() {
    if (!fireworksCanvas || !fireworksCtx) return;

    const ratio = Math.min(
      window.devicePixelRatio || 1,
      2
    );

    fireworksCanvas.width =
      window.innerWidth * ratio;

    fireworksCanvas.height =
      window.innerHeight * ratio;

    fireworksCtx.setTransform(
      ratio,
      0,
      0,
      ratio,
      0,
      0
    );
  }

  window.addEventListener(
    "resize",
    resizeFireworksCanvas
  );

  resizeFireworksCanvas();

  // =====================================
  // 폭죽 하나 생성
  // =====================================

  function createFirework(x, y) {
    const colors = [
      "#ffdf70",
      "#ff526b",
      "#52e5ff",
      "#a77bff",
      "#ffffff",
      "#5cff9d",
      "#ff9d42"
    ];

    const color = colors[
      Math.floor(Math.random() * colors.length)
    ];

    const particleCount = 65;

    for (let i = 0; i < particleCount; i++) {
      const angle =
        (Math.PI * 2 * i) / particleCount +
        (Math.random() - 0.5) * 0.12;

      const speed = 2 + Math.random() * 5;

      fireworksParticles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        alpha: 1,
        decay: 0.008 + Math.random() * 0.012,
        radius: 1.5 + Math.random() * 2.5,
        color
      });
    }
  }

  // =====================================
  // 폭죽 애니메이션
  // =====================================

  function animateFireworks() {
    if (!fireworksCtx || !fireworksCanvas) return;

    const ctx = fireworksCtx;
    const width = window.innerWidth;
    const height = window.innerHeight;

    ctx.clearRect(0, 0, width, height);

    for (
      let i = fireworksParticles.length - 1;
      i >= 0;
      i--
    ) {
      const p = fireworksParticles[i];

      p.x += p.vx;
      p.y += p.vy;

      p.vy += 0.045;
      p.vx *= 0.99;
      p.vy *= 0.99;

      p.alpha -= p.decay;

      if (p.alpha <= 0) {
        fireworksParticles.splice(i, 1);
        continue;
      }

      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.shadowBlur = 12;
      ctx.shadowColor = p.color;

      ctx.beginPath();

      ctx.arc(
        p.x,
        p.y,
        p.radius,
        0,
        Math.PI * 2
      );

      ctx.fill();
    }

    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;

    if (
      fireworksRunning ||
      fireworksParticles.length > 0
    ) {
      fireworksAnimation =
        requestAnimationFrame(animateFireworks);
    } else {
      ctx.clearRect(0, 0, width, height);
      fireworksAnimation = null;
    }
  }

  // =====================================
  // 폭죽 시작
  // =====================================

  function launchFireworks() {
    if (!fireworksCanvas || !fireworksCtx) return;

    stopFireworks();

    fireworksRunning = true;

    fireworksCanvas.classList.add("active");

    // 폭죽 4회 발사
    const launchTimes = [
      0,
      450,
      950,
      1500
    ];

    launchTimes.forEach((delay) => {
      const timer = setTimeout(() => {
        const x =
          window.innerWidth *
          (0.15 + Math.random() * 0.7);

        const y =
          window.innerHeight *
          (0.15 + Math.random() * 0.4);

        createFirework(x, y);

      }, delay);

      fireworksTimers.push(timer);
    });

    if (!fireworksAnimation) {
      animateFireworks();
    }

    // 4.5초 후 폭죽 종료
    fireworksEndTimer = setTimeout(() => {
      fireworksRunning = false;

      fireworksCanvas.classList.remove("active");

      fireworksEndTimer = null;

    }, LOTTO_CONFIG.fireworksDuration);
  }

  // =====================================
  // 폭죽 정지 및 초기화
  // =====================================

  function stopFireworks() {
    fireworksTimers.forEach((timer) => {
      clearTimeout(timer);
    });

    fireworksTimers = [];

    if (fireworksEndTimer) {
      clearTimeout(fireworksEndTimer);
      fireworksEndTimer = null;
    }

    fireworksRunning = false;
    fireworksParticles = [];

    if (fireworksAnimation) {
      cancelAnimationFrame(fireworksAnimation);
      fireworksAnimation = null;
    }

    if (fireworksCtx && fireworksCanvas) {
      fireworksCtx.clearRect(
        0,
        0,
        window.innerWidth,
        window.innerHeight
      );

      fireworksCanvas.classList.remove("active");
    }
  }

  // =====================================
  // 대기 함수
  // =====================================

  function wait(ms) {
    return new Promise((resolve) => {
      setTimeout(resolve, ms);
    });
  }

  // =====================================
  // 목표 시간까지 대기
  // 누적 오차 방지
  // =====================================

  function waitUntil(targetTime) {
    const remaining = targetTime - performance.now();

    if (remaining <= 0) {
      return Promise.resolve();
    }

    return wait(remaining);
  }

  // =====================================
  // 번호 생성
  // =====================================

  function generateNumbers() {
    const numbers = [];

    while (numbers.length < 6) {
      const number = Math.floor(
        Math.random() *
        (
          LOTTO_CONFIG.maxNumber -
          LOTTO_CONFIG.minNumber + 1
        )
      ) + LOTTO_CONFIG.minNumber;

      if (!numbers.includes(number)) {
        numbers.push(number);
      }
    }

    return numbers;
  }

  // =====================================
  // 보너스 번호 생성
  // =====================================

  function generateBonusNumber(numbers) {
    let number;

    do {
      number = Math.floor(
        Math.random() *
        (
          LOTTO_CONFIG.maxNumber -
          LOTTO_CONFIG.minNumber + 1
        )
      ) + LOTTO_CONFIG.minNumber;

    } while (numbers.includes(number));

    return number;
  }

  // =====================================
  // 공 초기화
  // =====================================

  function resetBalls() {
    stopAllBallSpinning();
    stopBonusBallSpinning();
    stopFireworks();

    balls.forEach((ball) => {
      ball.textContent = "?";

      ball.classList.remove(
        "revealed",
        "last",
        "spinning"
      );
    });

    if (bonusBall) {
      bonusBall.textContent = "?";

      bonusBall.classList.remove(
        "revealed",
        "last",
        "spinning"
      );
    }
  }

  // =====================================
  // 카운트다운
  // =====================================

  async function countdown() {
    for (
      let i = LOTTO_CONFIG.countdownSeconds;
      i >= 1;
      i--
    ) {
      countdownText.textContent = i;

      await wait(1000);
    }

    countdownText.textContent = "START!";

    await wait(300);

    countdownText.textContent = "";
  }

  // =====================================
  // 메인 공 6개 회전 시작
  // =====================================

  function startAllBallsSpinning() {
    stopAllBallSpinning();

    balls.forEach((ball, index) => {
      ball.classList.add("spinning");

      const interval = setInterval(() => {
        ball.textContent =
          Math.floor(
            Math.random() * LOTTO_CONFIG.maxNumber
          ) + 1;

      }, LOTTO_CONFIG.spinInterval);

      ballIntervals[index] = interval;
    });
  }

  // =====================================
  // 개별 메인 공 회전 정지
  // =====================================

  function stopBallSpinning(index) {
    if (ballIntervals[index]) {
      clearInterval(ballIntervals[index]);
      ballIntervals[index] = null;
    }

    if (balls[index]) {
      balls[index].classList.remove("spinning");
    }
  }

  // =====================================
  // 메인 공 전체 회전 정지
  // =====================================

  function stopAllBallSpinning() {
    ballIntervals.forEach((interval) => {
      if (interval) {
        clearInterval(interval);
      }
    });

    ballIntervals = [];

    balls.forEach((ball) => {
      ball.classList.remove("spinning");
    });
  }

  // =====================================
  // 보너스볼 회전 시작
  // =====================================

  function startBonusBallSpinning() {
    if (!bonusBall) return;

    stopBonusBallSpinning();

    bonusBall.classList.add("spinning");

    bonusBallInterval = setInterval(() => {
      bonusBall.textContent =
        Math.floor(
          Math.random() * LOTTO_CONFIG.maxNumber
        ) + 1;

    }, LOTTO_CONFIG.spinInterval);
  }

  // =====================================
  // 보너스볼 회전 정지
  // =====================================

  function stopBonusBallSpinning() {
    if (bonusBallInterval) {
      clearInterval(bonusBallInterval);
      bonusBallInterval = null;
    }

    if (bonusBall) {
      bonusBall.classList.remove("spinning");
    }
  }

  // =====================================
  // 메인 공 공개
  // =====================================

  function revealMainBall(index, number) {
    stopBallSpinning(index);

    const ball = balls[index];

    ball.textContent = number;

    ball.classList.add("revealed");

    // 여섯 번째 메인 공
    if (index === 5) {
      ball.classList.add("last");

      playBoom();
    }
  }

  // =====================================
  // 보너스볼 공개
  // =====================================

  function revealBonusBall(number) {
    stopBonusBallSpinning();

    if (!bonusBall) return;

    bonusBall.textContent = number;

    bonusBall.classList.add("revealed");

    // 마지막 공 공개
    bonusBall.classList.add("last");
  }

  // =====================================
  // 7개 공 순서대로 공개
  // 총 18.4초
  // =====================================

  async function revealAllBalls(numbers, bonusNumber) {

    // 7개 공 회전 시작 시간 기록
    const spinStartTime = performance.now();

    // 메인 공 6개 회전
    startAllBallsSpinning();

    // 보너스볼도 동시에 회전
    startBonusBallSpinning();

    // =================================
    // 1번 ~ 5번
    // 각각 2.5초
    // =================================

    for (let i = 0; i < 5; i++) {

      const targetTime =
        spinStartTime +
        DRAW_TIMING.revealTimes[i];

      await waitUntil(targetTime);

      revealMainBall(i, numbers[i]);
    }

    // =================================
    // 6번
    // 5번 공개 후 3.4초
    // =================================

    await waitUntil(
      spinStartTime + DRAW_TIMING.revealTimes[5]
    );

    revealMainBall(5, numbers[5]);

    // =================================
    // 7번 보너스볼
    // 6번 공개 후 2.5초
    // =================================

    await waitUntil(
      spinStartTime + DRAW_TIMING.revealTimes[6]
    );

    revealBonusBall(bonusNumber);

    // =================================
    // 총 18.4초 경과
    // 모든 공 공개 완료
    // =================================

    stopAllBallSpinning();
    stopBonusBallSpinning();

    // 실제 경과 시간 확인
    const actualDuration =
      performance.now() - spinStartTime;

    console.log(
      "공 회전 시작부터 7개 공개까지:",
      (actualDuration / 1000).toFixed(3),
      "초"
    );

    return actualDuration;
  }

  // =====================================
  // 추첨 시작
  // =====================================

  async function startDrawing() {
    if (isDrawing) return;

    isDrawing = true;

    startButton.disabled = true;

    stopDrumRoll();

    resetBalls();

    try {
      // 오디오 준비
      await prepareAudio();

      if (statusText) {
        statusText.textContent = "추첨 준비 중...";
      }

      // 3, 2, 1 카운트다운
      await countdown();

      if (statusText) {
        statusText.textContent = "행운의 번호 추첨 중...";
      }

      // 번호 생성
      const numbers = generateNumbers();

      const bonusNumber =
        generateBonusNumber(numbers);

      // 드럼롤 시작
      playDrumRoll();

      // =================================
      // 7개 공 순차 공개 시작
      // =================================

      await revealAllBalls(
        numbers,
        bonusNumber
      );

      // =================================
      // 7개 공이 모두 공개된 상태에서
      // 폭죽 시작
      // =================================

      stopDrumRoll();

      launchFireworks();

      if (statusText) {
        statusText.textContent = "추첨 완료!";
      }

    } catch (error) {
      console.error("추첨 오류:", error);

      stopDrumRoll();

      stopAllBallSpinning();
      stopBonusBallSpinning();

      stopFireworks();

      if (statusText) {
        statusText.textContent =
          "추첨 중 오류가 발생했습니다.";
      }

    } finally {
      isDrawing = false;

      startButton.disabled = false;
    }
  }

  // =====================================
  // 버튼 연결
  // =====================================

  startButton.addEventListener(
    "click",
    startDrawing
  );

})();

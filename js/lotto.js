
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

  // 추가 번호 공 회전
  let bonusBallInterval = null;

  // 폭죽 변수
  let fireworksParticles = [];
  let fireworksAnimation = null;
  let fireworksTimers = [];
  let fireworksRunning = false;
  let fireworksEndTimer = null;

  const LOTTO_CONFIG = {
    countdownSeconds: 3,
    spinInterval: 110,
    revealInterval: 2000,
    lastNumberPause: 3000,
    afterRevealDelay: 350,
    minNumber: 1,
    maxNumber: 45,
    audioOverlap: 0.1
  };

  // 폭죽 시간
  const FIREWORKS_DURATION = 4500;

  // =====================================
  // 추가 당첨 번호 공 자동 생성
  // =====================================

  function createBonusBall() {
    if (!balls.length) return null;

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

    label.textContent = "추가 당첨 번호";

    label.style.fontSize = "18px";
    label.style.fontWeight = "bold";
    label.style.textAlign = "center";
    label.style.color = "#ffdf70";

    const ball = document.createElement("div");

    ball.className = "ball bonus-ball";
    ball.textContent = "?";

    ball.style.margin = "0 auto";

    section.appendChild(label);
    section.appendChild(ball);

    // 기존 공 영역 바로 아래 추가
    balls[0].parentElement.insertAdjacentElement(
      "afterend",
      section
    );

    return ball;
  }

  const bonusBall = createBonusBall();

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
    $("lottoSubtitle").textContent = "행운의 번호를 추첨합니다.";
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
        throw new Error("이 브라우저는 오디오를 지원하지 않습니다.");
      }

      audioContext = new AudioContextClass();
    }

    if (audioContext.state === "suspended") {
      await audioContext.resume();
    }

    if (!drumBuffer) {
      const response = await fetch("sounds/drum-roll.mp3");

      if (!response.ok) {
        throw new Error("드럼롤 MP3 파일을 불러오지 못했습니다.");
      }

      const arrayBuffer = await response.arrayBuffer();

      drumBuffer =
        await audioContext.decodeAudioData(arrayBuffer);
    }
  }

  // =====================================
  // 드럼롤 1회 재생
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

    // 저음 충격음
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

    const ratio = Math.min(window.devicePixelRatio || 1, 2);

    fireworksCanvas.width = window.innerWidth * ratio;
    fireworksCanvas.height = window.innerHeight * ratio;

    fireworksCtx.setTransform(
      ratio,
      0,
      0,
      ratio,
      0,
      0
    );
  }

  window.addEventListener("resize", resizeFireworksCanvas);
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

    for (let i = fireworksParticles.length - 1; i >= 0; i--) {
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

    if (fireworksRunning || fireworksParticles.length > 0) {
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

    const launchTimes = [0, 450, 950, 1500];

    launchTimes.forEach((delay) => {
      const timer = setTimeout(() => {
        const x =
          window.innerWidth * (0.15 + Math.random() * 0.7);

        const y =
          window.innerHeight * (0.15 + Math.random() * 0.4);

        createFirework(x, y);

      }, delay);

      fireworksTimers.push(timer);
    });

    if (!fireworksAnimation) {
      animateFireworks();
    }

    fireworksEndTimer = setTimeout(() => {
      fireworksRunning = false;

      fireworksCanvas.classList.remove("active");

    }, FIREWORKS_DURATION);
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
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  // =====================================
  // 지정 시간까지 대기
  // =====================================

  async function waitUntil(targetTime) {
    const remaining = targetTime - performance.now();

    if (remaining > 0) {
      await wait(remaining);
    }
  }

  // =====================================
  // 메인 번호 생성
  // =====================================

  function generateNumbers() {
    const numbers = [];

    while (numbers.length < 6) {
      const number = Math.floor(
        Math.random() *
        (LOTTO_CONFIG.maxNumber - LOTTO_CONFIG.minNumber + 1)
      ) + LOTTO_CONFIG.minNumber;

      if (!numbers.includes(number)) {
        numbers.push(number);
      }
    }

    return numbers;
  }

  // =====================================
  // 추가 번호 생성
  // =====================================

  function generateAdditionalNumber(excludedNumbers) {
    const availableNumbers = [];

    for (
      let number = LOTTO_CONFIG.minNumber;
      number <= LOTTO_CONFIG.maxNumber;
      number++
    ) {
      if (!excludedNumbers.includes(number)) {
        availableNumbers.push(number);
      }
    }

    const randomIndex = Math.floor(
      Math.random() * availableNumbers.length
    );

    return availableNumbers[randomIndex];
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
  // 모든 공 동시에 회전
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
  // 개별 공 회전 정지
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
  // 전체 공 회전 정지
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
  // 추가 번호 공 회전 시작
  // =====================================

  function startBonusBallSpinning() {
    stopBonusBallSpinning();

    if (!bonusBall) return;

    bonusBall.classList.add("spinning");

    bonusBallInterval = setInterval(() => {
      bonusBall.textContent =
        Math.floor(
          Math.random() * LOTTO_CONFIG.maxNumber
        ) + 1;
    }, LOTTO_CONFIG.spinInterval);
  }

  // =====================================
  // 추가 번호 공 회전 정지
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
  // 공 하나씩 공개
  // =====================================

  async function revealBall(index, number, isLast) {
    const ball = balls[index];

    if (isLast) {
      await wait(LOTTO_CONFIG.lastNumberPause);
    } else {
      await wait(LOTTO_CONFIG.revealInterval);
    }

    stopBallSpinning(index);

    ball.textContent = number;
    ball.classList.add("revealed");

    if (isLast) {
      ball.classList.add("last");

      playBoom();
    }

    await wait(LOTTO_CONFIG.afterRevealDelay);
  }

  // =====================================
  // 추가 번호 추첨
  // 메인 추첨과 동일한 시간 적용
  // =====================================

  async function drawAdditionalNumber(mainDrawDuration, numbers) {
    if (!bonusBall) return;

    const bonusStartTime = performance.now();

    // 메인 추첨과 동일한 종료 시점 계산
    const bonusEndTime =
      bonusStartTime + mainDrawDuration;

    // 폭죽 시작 전 추가 번호 공개 시점
    const bonusRevealTime =
      bonusEndTime -
      FIREWORKS_DURATION -
      LOTTO_CONFIG.afterRevealDelay;

    // 추가 번호 회전 시작
    startBonusBallSpinning();

    if (statusText) {
      statusText.textContent = "추가 번호 추첨 중...";
    }

    // 메인 추첨과 동일한 전체 시간에 맞춰 대기
    await waitUntil(bonusRevealTime);

    // 추가 번호 공개
    stopBonusBallSpinning();

    const additionalNumber =
      generateAdditionalNumber(numbers);

    bonusBall.textContent = additionalNumber;

    bonusBall.classList.add(
      "revealed",
      "last"
    );

    // 공개 효과음
    playBoom();

    // 기존 공개 후 대기 시간 유지
    await waitUntil(
      bonusEndTime - FIREWORKS_DURATION
    );

    // 추가 번호 폭죽 실행
    launchFireworks();

    // 전체 추첨 시간과 동일하게 종료
    await waitUntil(bonusEndTime);

    stopBonusBallSpinning();
  }

  // =====================================
  // 추첨 시작
  // =====================================

  async function startDrawing() {
    if (isDrawing) return;

    isDrawing = true;
    startButton.disabled = true;

    // 첫 번째 추첨 시작 시간 기록
    // 오디오 준비 시간까지 포함
    const mainStartTime = performance.now();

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

      // 드럼롤 시작
      playDrumRoll();

      // 6개 공 모두 동시에 회전
      startAllBallsSpinning();

      // 최종 번호 생성
      const numbers = generateNumbers();

      // 공을 순서대로 하나씩 공개
      for (let i = 0; i < balls.length; i++) {
        const isLast = i === balls.length - 1;

        await revealBall(
          i,
          numbers[i],
          isLast
        );
      }

      // 남아 있는 회전 정리
      stopAllBallSpinning();

      // 메인 번호 폭죽 실행
      launchFireworks();

      if (statusText) {
        statusText.textContent = "메인 추첨 완료!";
      }

      // 폭죽이 종료될 때까지 대기
      await wait(FIREWORKS_DURATION);

      // =================================
      // 실제 메인 추첨 소요 시간 계산
      // =================================

      const mainDrawDuration =
        performance.now() - mainStartTime;

      // 드럼롤 정지
      stopDrumRoll();

      // =================================
      // 추가 번호 추첨 실행
      // =================================

      await drawAdditionalNumber(
        mainDrawDuration,
        numbers
      );

      // =================================
      // 전체 추첨 완료
      // =================================

      stopBonusBallSpinning();

      if (statusText) {
        statusText.textContent = "모든 추첨 완료!";
      }

    } catch (error) {
      console.error("추첨 오류:", error);

      stopDrumRoll();
      stopAllBallSpinning();
      stopBonusBallSpinning();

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

  startButton.addEventListener("click", startDrawing);

})();

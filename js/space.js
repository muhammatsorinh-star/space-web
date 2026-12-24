// พื้นหลังอวกาศ: ดาวลอยเข้าหาผู้ชม เนบิวลาขยับช้า ๆ และดาวตกเป็นระยะ
// ใช้งานผ่าน Space.start(), Space.setTint(), Space.setPlaying(), Space.hold()
const Space = (() => {
  const STAR_COLORS = ["#ffffff", "#dfe6ff", "#b9c8ff", "#ffe2b0"];
  const NEAR = 0.12; // ระยะที่ดาวผ่านหลังผู้ชม
  const DRIFT = 0.011; // ความเร็วเดินหน้าต่อวินาที
  const MAX_DPR = 1.5;

  let canvas, ctx, width, height, dpr;
  let stars = [];
  let sprites = [];
  let noise = [];
  let small, smallCtx, layer, layerCtx;

  let playing = true; // ผู้ใช้เปิดแอนิเมชันอยู่หรือไม่
  let held = false; // หยุดชั่วคราวขณะมีหน้าต่างเต็มจอทับอยู่
  let frame = 0;
  let last = 0;
  let time = 0;

  const camera = { x: 0, y: 0, targetX: 0, targetY: 0, scroll: 0 };
  let tint = [[124, 77, 255], [46, 92, 230], [180, 70, 190]];
  let targetTint = tint;
  let meteor = null;
  let nextMeteor = 3;

  const random = (min, max) => min + Math.random() * (max - min);
  const wrap = (value) => value - 2 * Math.floor((value + 1) / 2); // ให้อยู่ในช่วง -1..1

  // ---------- ดาว ----------

  function makeStar() {
    return {
      x: random(-1, 1),
      y: random(-1, 1),
      z: random(NEAR, 1),
      size: Math.random() ** 5 * 1.25 + 0.36,
      color: Math.floor(Math.random() * STAR_COLORS.length),
      phase: random(0, Math.PI * 2),
      speed: random(0.6, 2.2),
    };
  }

  function makeSprite(color) {
    const sprite = document.createElement("canvas");
    sprite.width = sprite.height = 64;
    const c = sprite.getContext("2d");
    const glow = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    glow.addColorStop(0, "#fff");
    glow.addColorStop(0.1, color);
    glow.addColorStop(0.28, color + "44");
    glow.addColorStop(1, color + "00");
    c.fillStyle = glow;
    c.fillRect(0, 0, 64, 64);
    return sprite;
  }

  function drawStars() {
    // z = 1 คือไกลสุดและคลุมเต็มจอพอดี ยิ่งใกล้ยิ่งขยับเร็ว
    const halfW = width / 2;
    const halfH = height / 2;
    for (const star of stars) {
      const x = halfW + (wrap(star.x - camera.x) * halfW) / star.z;
      const y = halfH + (wrap(star.y - camera.y - camera.scroll) * halfH) / star.z;
      if (x < -20 || x > width + 20 || y < -20 || y > height + 20) continue;

      const fadeIn = Math.min(1, (1 - star.z) / 0.15);
      const fadeOut = Math.min(1, (star.z - NEAR) / 0.08);
      const twinkle = 0.75 + 0.25 * Math.sin(time * star.speed + star.phase);
      const radius = star.size * (0.55 + 0.32 / star.z);
      ctx.globalAlpha = Math.max(0, fadeIn * fadeOut * twinkle);
      if (radius > 1.15) {
        const box = radius * 9;
        ctx.drawImage(sprites[star.color], x - box / 2, y - box / 2, box, box);
      } else {
        ctx.fillStyle = STAR_COLORS[star.color];
        ctx.fillRect(x - radius / 2, y - radius / 2, radius * 1.3, radius * 1.3);
      }
    }
    ctx.globalAlpha = 1;
  }

  function moveStars(dt) {
    for (const star of stars) {
      star.z -= DRIFT * dt;
      if (star.z < NEAR) {
        star.x = random(-1, 1);
        star.y = random(-1, 1);
        star.z = 1;
      }
    }
  }

  // ---------- เนบิวลา ----------

  // ลายเมฆแบบต่อขอบได้ เก็บเป็นความโปร่งใสเพื่อย้อมสีภายหลัง
  function makeNoise(seedShift) {
    const size = 256;
    const table = Array.from({ length: 4096 }, Math.random);
    const lattice = (x, y, period) =>
      table[((((x % period) + period) % period) * 53 + (((y % period) + period) % period) * 131 + seedShift) & 4095];
    const smooth = (t) => t * t * (3 - 2 * t);
    const value = (x, y, period) => {
      const xi = Math.floor(x);
      const yi = Math.floor(y);
      const u = smooth(x - xi);
      const v = smooth(y - yi);
      const top = lattice(xi, yi, period) * (1 - u) + lattice(xi + 1, yi, period) * u;
      const bottom = lattice(xi, yi + 1, period) * (1 - u) + lattice(xi + 1, yi + 1, period) * u;
      return top * (1 - v) + bottom * v;
    };
    const fbm = (x, y) => {
      let sum = 0;
      let weight = 0.5;
      let period = 4;
      for (let i = 0; i < 6; i++) {
        sum += weight * value(x * period, y * period, period);
        weight *= 0.54;
        period *= 2;
      }
      return sum;
    };

    const texture = document.createElement("canvas");
    texture.width = texture.height = size;
    const c = texture.getContext("2d");
    const image = c.createImageData(size, size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const v = y / size;
        const warpX = fbm(u + 0.37, v + 0.11) - 0.5;
        const warpY = fbm(u + 0.71, v + 0.53) - 0.5;
        const cloud = fbm(u + warpX * 0.7, v + warpY * 0.7);
        const i = (y * size + x) * 4;
        image.data[i] = image.data[i + 1] = image.data[i + 2] = 255;
        image.data[i + 3] = 255 * Math.min(1, Math.max(0, (cloud - 0.46) * 2.5)) ** 1.6;
      }
    }
    c.putImageData(image, 0, 0);
    return texture;
  }

  function drawNebula() {
    const w = small.width;
    const h = small.height;
    const tile = Math.max(w, h) * 1.1;
    smallCtx.globalCompositeOperation = "source-over";
    smallCtx.clearRect(0, 0, w, h);
    noise.forEach((texture, i) => {
      const depth = 0.25 + i * 0.16;
      const angle = i * 2.1;
      const move = (value) => ((value % tile) + tile) % tile;
      const x = move(tile * (0.31 * i + time * 0.0035 * Math.cos(angle) - camera.x * depth));
      const y = move(tile * (0.57 * i + time * 0.0035 * Math.sin(angle) - (camera.y + camera.scroll) * depth));

      layerCtx.globalCompositeOperation = "source-over";
      layerCtx.clearRect(0, 0, w, h);
      for (const dx of [x - tile, x]) {
        for (const dy of [y - tile, y]) layerCtx.drawImage(texture, dx, dy, tile, tile);
      }
      layerCtx.globalCompositeOperation = "source-in";
      layerCtx.fillStyle = `rgb(${tint[i].map(Math.round).join(",")})`;
      layerCtx.fillRect(0, 0, w, h);

      smallCtx.globalCompositeOperation = "lighter";
      smallCtx.globalAlpha = [0.4, 0.37, 0.27][i] + 0.04 * Math.sin(time * 0.11 + i * 2);
      smallCtx.drawImage(layer, 0, 0);
      smallCtx.globalAlpha = 1;
    });
  }

  // ---------- ดาวตก ----------

  function updateMeteor(dt) {
    if (!meteor) {
      nextMeteor -= dt;
      if (nextMeteor > 0) return;
      const toLeft = Math.random() < 0.5;
      const angle = random(0.3, 0.75);
      const speed = random(650, 1000);
      meteor = {
        x: toLeft ? random(0.5, 1.05) * width : random(-0.05, 0.5) * width,
        y: random(-0.05, 0.35) * height,
        vx: Math.cos(angle) * speed * (toLeft ? -1 : 1),
        vy: Math.sin(angle) * speed,
        age: 0,
        life: random(0.7, 1.2),
      };
      return;
    }
    meteor.age += dt;
    meteor.x += meteor.vx * dt;
    meteor.y += meteor.vy * dt;
    if (meteor.age > meteor.life) {
      meteor = null;
      nextMeteor = random(5, 13);
    }
  }

  function drawMeteor() {
    if (!meteor) return;
    const strength = Math.sin((Math.PI * meteor.age) / meteor.life);
    const tailX = meteor.x - meteor.vx * 0.2;
    const tailY = meteor.y - meteor.vy * 0.2;
    const trail = ctx.createLinearGradient(meteor.x, meteor.y, tailX, tailY);
    trail.addColorStop(0, `rgba(255,244,220,${strength})`);
    trail.addColorStop(0.25, `rgba(200,215,255,${strength * 0.5})`);
    trail.addColorStop(1, "rgba(160,180,255,0)");
    ctx.strokeStyle = trail;
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(meteor.x, meteor.y);
    ctx.lineTo(tailX, tailY);
    ctx.stroke();
  }

  // ---------- วาดและวนรอบ ----------

  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = "#05060f";
    ctx.fillRect(0, 0, width, height);
    drawNebula();
    ctx.drawImage(small, 0, 0, width, height);
    drawStars();
    drawMeteor();
  }

  function tick(now) {
    frame = requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    time += dt;

    const ease = 1 - Math.exp(-dt * 2.5);
    camera.x += (camera.targetX - camera.x) * ease;
    camera.y += (camera.targetY - camera.y) * ease;
    // ใช้ระยะเลื่อนจริง แต่ไล่ตามอย่างนุ่มนวล
    camera.scroll += (window.scrollY * 0.00022 - camera.scroll) * (1 - Math.exp(-dt * 7));
    tint = tint.map((color, i) => color.map((c, j) => c + (targetTint[i][j] - c) * ease * 0.6));

    moveStars(dt);
    updateMeteor(dt);
    draw();
  }

  function refresh() {
    cancelAnimationFrame(frame);
    if (playing && !held && !document.hidden) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    }
  }

  function resize() {
    const newWidth = window.innerWidth;
    const newHeight = window.innerHeight;
    // แถบที่อยู่บนมือถือทำให้ความสูงเปลี่ยนบ่อย จึงไม่สร้างดาวใหม่ถ้าความกว้างเท่าเดิม
    const widthChanged = newWidth !== width;
    width = newWidth;
    height = newHeight;
    dpr = Math.min(MAX_DPR, window.devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    small.width = layer.width = Math.max(1, Math.round(width / 4));
    small.height = layer.height = Math.max(1, Math.round(height / 4));
    if (widthChanged) {
      const count = Math.min(3200, Math.max(700, Math.round((width * height) / 420)));
      stars = Array.from({ length: count }, makeStar);
    }
    draw();
  }

  function start(element) {
    canvas = element;
    ctx = canvas.getContext("2d", { alpha: false });
    small = document.createElement("canvas");
    smallCtx = small.getContext("2d");
    layer = document.createElement("canvas");
    layerCtx = layer.getContext("2d");
    sprites = STAR_COLORS.map(makeSprite);
    noise = [0, 997, 2011].map(makeNoise);

    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", (event) => {
      if (event.pointerType !== "mouse") return;
      camera.targetX = (event.clientX / width - 0.5) * 0.07;
      camera.targetY = (event.clientY / height - 0.5) * 0.07;
    });
    document.addEventListener("visibilitychange", refresh);
    resize();
    refresh();
  }

  return {
    start,
    // colors: สาม [r, g, b] ของเมฆแต่ละชั้น
    setTint(colors) {
      targetTint = colors;
      if (!playing && canvas) {
        tint = colors;
        draw();
      }
    },
    setPlaying(value) {
      playing = value;
      if (canvas) refresh();
    },
    hold(value) {
      held = value;
      if (canvas) refresh();
    },
  };
})();

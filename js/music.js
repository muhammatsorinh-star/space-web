// เพลงบรรยากาศอวกาศ สร้างเสียงสดในเบราว์เซอร์ด้วย Web Audio จึงไม่มีไฟล์เพลงและไม่วนซ้ำเดิม
// ใช้งานผ่าน Music.setOn(), Music.hold(), Music.unlock(), Music.hasStarted(), Music.allowed()
const Music = (() => {
  // เสียงเงียบสั้น ๆ ไว้ลองว่าเบราว์เซอร์ให้เล่นเสียงเองหรือไม่
  const SILENCE = "data:audio/wav;base64,UklGRkIAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YR4AAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgIA=";
  const VOLUME = 0.6; // ความดังรวม 0–1
  const CHORD_SECONDS = 16;
  const LOOKAHEAD = 4; // จัดคิวโน้ตล่วงหน้ากี่วินาที

  // เลขโน้ตแบบ MIDI (60 = โดกลาง)  ตัวแรกของแต่ละคอร์ดคือเสียงเบส
  const CHORDS = [
    [38, 57, 60, 64, 65], // Dm9
    [34, 53, 57, 62, 65], // Bbmaj7
    [41, 55, 57, 60, 64], // Fmaj9
    [36, 55, 60, 62, 67], // Csus2
    [38, 57, 60, 65, 69], // Dm7
    [43, 55, 58, 62, 65], // Gm7
  ];
  const BELLS = [74, 77, 79, 81, 84, 86, 89]; // ห้าเสียงของ D ไมเนอร์ เข้าได้กับทุกคอร์ด

  const frequency = (note) => 440 * 2 ** ((note - 69) / 12);
  const between = (low, high) => low + Math.random() * (high - low);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];

  function noiseBuffer(ctx, seconds, channels, shape) {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(channels, length, ctx.sampleRate);
    for (let c = 0; c < channels; c++) {
      const data = buffer.getChannelData(c);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * shape(i / length);
    }
    return buffer;
  }

  // ต่ออุปกรณ์เสียงเข้ากับ output แล้วคืนฟังก์ชันจัดคิวโน้ตจนถึงเวลาที่กำหนด
  function createScore(ctx, output) {
    const gain = (value) => new GainNode(ctx, { gain: value });
    const filter = (type, hz, Q = 0.5) => new BiquadFilterNode(ctx, { type, frequency: hz, Q });
    const chain = (...nodes) => nodes.reduce((from, to) => from.connect(to));

    // เสียงก้องยาวแบบที่โล่งกว้าง
    const reverb = gain(1);
    const room = new ConvolverNode(ctx, { buffer: noiseBuffer(ctx, 5, 2, (t) => (1 - t) ** 3) });
    chain(reverb, room, filter("lowpass", 3200), gain(0.9), output);

    const pads = filter("lowpass", 750);
    pads.connect(output);
    chain(pads, gain(0.6), reverb);

    // เสียงสะท้อนของระฆัง
    const bells = gain(1);
    const echo = new DelayNode(ctx, { delayTime: 0.62, maxDelayTime: 1 });
    const echoBack = gain(0.42);
    chain(bells, gain(0.45), output);
    chain(bells, reverb);
    chain(bells, echo, echoBack, echo);
    chain(echo, reverb);

    // ลมอวกาศเบา ๆ ที่กวาดขึ้นลงช้า ๆ
    const wind = new AudioBufferSourceNode(ctx, { buffer: noiseBuffer(ctx, 7, 1, () => 1), loop: true });
    const windTone = filter("bandpass", 420, 1.2);
    chain(wind, windTone, gain(0.022), output);
    const sweep = new OscillatorNode(ctx, { frequency: 0.045 });
    chain(sweep, gain(230)).connect(windTone.frequency);
    wind.start();
    sweep.start();

    function voice(type, hz, detune, start, end, target) {
      const oscillator = new OscillatorNode(ctx, { type, frequency: hz, detune });
      oscillator.connect(target);
      oscillator.start(start);
      oscillator.stop(end);
    }

    function playChord(notes, start) {
      const end = start + CHORD_SECONDS + 7; // ยาวเลยคอร์ดถัดไปเพื่อให้เสียงกลืนกัน
      notes.forEach((note, i) => {
        const bass = i === 0;
        const envelope = gain(0);
        const attack = bass ? 4 : between(4, 7);
        envelope.gain.setValueAtTime(0, start);
        envelope.gain.linearRampToValueAtTime(bass ? 0.085 : 0.068, start + attack);
        envelope.gain.setValueAtTime(bass ? 0.085 : 0.068, start + CHORD_SECONDS - 1);
        envelope.gain.linearRampToValueAtTime(0, end);
        chain(envelope, new StereoPannerNode(ctx, { pan: bass ? 0 : between(-0.7, 0.7) }), pads);
        voice(bass ? "triangle" : "sawtooth", frequency(note), -6, start, end, envelope);
        voice(bass ? "sine" : "sawtooth", frequency(note), 6, start, end, envelope);
      });
    }

    function playBell(start) {
      const hz = frequency(pick(BELLS));
      const pan = new StereoPannerNode(ctx, { pan: between(-0.8, 0.8) });
      pan.connect(bells);
      const loudness = between(0.035, 0.08);
      for (const [ratio, level, length] of [[1, 1, 4.5], [2.01, 0.25, 2.2]]) {
        const envelope = gain(0);
        envelope.gain.setValueAtTime(0, start);
        envelope.gain.linearRampToValueAtTime(loudness * level, start + 0.03);
        envelope.gain.setTargetAtTime(0, start + 0.03, length / 5);
        envelope.connect(pan);
        voice("sine", hz * ratio, 0, start, start + length, envelope);
      }
    }

    let chordIndex = 0;
    let nextChord = ctx.currentTime + 0.05;
    let nextBell = nextChord + 5;

    return (until) => {
      while (nextChord < until) {
        playChord(CHORDS[chordIndex], nextChord);
        chordIndex = (chordIndex + 1) % CHORDS.length;
        nextChord += CHORD_SECONDS;
      }
      while (nextBell < until) {
        playBell(nextBell);
        nextBell += between(2.2, 6.5);
      }
    };
  }

  // ---------- เปิด ปิด และพักเสียง ----------

  let ctx, master, schedule, queueTimer, sleepTimer;
  let on = false;
  let held = false;
  let started = false; // เสียงเคยออกจริงแล้ว
  let onStart = () => {};

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = new GainNode(ctx, { gain: 0 });
    // กันเสียงดังเกินเมื่อหลายเสียงมาพร้อมกัน
    master.connect(new DynamicsCompressorNode(ctx, { threshold: -14, ratio: 6 })).connect(ctx.destination);
    schedule = createScore(ctx, master);
    document.addEventListener("visibilitychange", refresh);
    ctx.addEventListener("statechange", () => {
      if (started || ctx.state !== "running") return;
      started = true;
      onStart();
    });
  }

  function refresh() {
    if (!ctx) return;
    const audible = on && !held && !document.hidden;
    clearTimeout(sleepTimer);
    clearInterval(queueTimer);
    if (audible) {
      const queue = () => schedule(ctx.currentTime + LOOKAHEAD);
      queue();
      queueTimer = setInterval(queue, 1000);
      ctx.resume();
    } else {
      sleepTimer = setTimeout(() => ctx.suspend(), 1200); // รอให้เสียงเบาลงจนเงียบก่อน
    }
    master.gain.setTargetAtTime(audible ? VOLUME : 0, ctx.currentTime, audible ? 1 : 0.2);
  }

  return {
    createScore,
    // ถ้าเบราว์เซอร์ยังไม่ให้เล่นเสียงเอง เพลงจะรออยู่จนเรียก unlock()
    setOn(value) {
      on = value;
      if (on && !ctx) build();
      refresh();
    },
    // เรียกตอนผู้ใช้กดในหน้า เพื่อเริ่มเพลงที่รออยู่
    unlock() {
      if (on && ctx) refresh();
    },
    hasStarted: () => started,
    // คืน true ถ้าเบราว์เซอร์ให้เล่นเสียงได้โดยไม่ต้องรอผู้ใช้กด
    allowed: () =>
      Promise.race([
        new Audio(SILENCE).play().then(() => true, () => false),
        new Promise((resolve) => setTimeout(resolve, 1500, false)),
      ]),
    whenStarted(callback) {
      onStart = callback;
    },
    // พักเพลงชั่วคราว เช่น ขณะดูวิดีโอ
    hold(value) {
      held = value;
      refresh();
    },
  };
})();

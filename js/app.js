// วาดหน้าเว็บจากข้อมูลใน data.js และดูแลการโต้ตอบทั้งหมด
(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  // สีเนบิวลาของแต่ละช่วง: [เมฆหลัก, เมฆรอง, เมฆเสริม]
  const HOME_TINT = [[112, 70, 235], [40, 84, 215], [168, 62, 190]];
  const ERA_TINTS = [
    [[104, 78, 210], [52, 78, 190], [190, 120, 70]],
    [[44, 78, 235], [30, 120, 210], [110, 66, 220]],
    [[128, 58, 220], [38, 104, 210], [205, 62, 150]],
    [[34, 104, 200], [28, 140, 170], [92, 70, 215]],
    [[116, 70, 200], [150, 62, 110], [44, 76, 205]],
    [[96, 66, 225], [34, 92, 205], [214, 104, 62]],
  ];

  // ---------- ตัวช่วยสร้าง element ----------

  // เบราว์เซอร์มักตัดบรรทัดกลางคำประสมไทย เช่น "ดาว/เคราะห์" จึงแทรกอักขระห้ามตัดบรรทัด (U+2060)
  const COMPOUNDS = [
    "ดาว|เคราะห์|น้อย", "ดาว|เคราะห์", "ดาว|เสาร์", "ดาว|พลูโต", "ดาว|เนปจูน", "ดาว|ยูเรนัส", "ดาว|พฤหัสบดี",
    "ดาว|อังคาร", "ดาว|ศุกร์", "ดาว|ฤกษ์", "ดาว|เทียม", "ดาว|นิวตรอน", "ดาว|หาง", "ดวง|จันทร์", "ดวง|อาทิตย์",
    "ดารา|จักร", "ดารา|ศาสตร์", "ความ|ลับ", "สิ่ง|มี|ชีวิต", "หลุม|ดำ", "วง|โคจร", "ภาพ|จำลอง", "น้ำ|แข็ง",
    "กรด|อะมิ|โน", "อะมิ|โน", "นิวคลี|โอ|เบส", "OSIRIS-|REx",
  ].map((word) => word.split("|"));
  const compoundPattern = new RegExp(COMPOUNDS.map((parts) => parts.join("")).join("|"), "g");
  const compoundMap = new Map(COMPOUNDS.map((parts) => [parts.join(""), parts.join("\u2060")]));
  const glue = (text) => text.replace(compoundPattern, (word) => compoundMap.get(word));

  function glueStaticText() {
    const walker = document.createTreeWalker($("main"), NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) walker.currentNode.nodeValue = glue(walker.currentNode.nodeValue);
  }

  function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (value === undefined || value === false) continue;
      if (key === "class") node.className = value;
      else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value === true ? "" : value);
    }
    node.append(...children.filter((child) => child !== null && child !== undefined).map((child) => (typeof child === "string" ? glue(child) : child)));
    return node;
  }

  function icon(path) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const shape = document.createElementNS("http://www.w3.org/2000/svg", "path");
    shape.setAttribute("d", path);
    svg.append(shape);
    return svg;
  }

  const ICONS = {
    play: "M8 5v14l11-7z",
    pause: "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z",
    close: "M6.4 5 5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12 19 6.4 17.6 5 12 10.6z",
    prev: "M15.4 5.4 14 4l-8 8 8 8 1.4-1.4L8.8 12z",
    soundOn: "M3 9v6h4l5 5V4L7 9zM14 8v8a4.5 4.5 0 0 0 0-8zM14 3.3v2.1a7 7 0 0 1 0 13.2v2.1a9 9 0 0 0 0-17.4z",
    soundOff: "M3 9v6h4l5 5V4L7 9zM21.6 9.4 20.2 8l-2.4 2.4L15.4 8 14 9.4l2.4 2.4-2.4 2.4 1.4 1.4 2.4-2.4 2.4 2.4 1.4-1.4-2.4-2.4z",
    next: "M8.6 5.4 10 4l8 8-8 8-1.4-1.4 6.6-6.6z",
  };

  function link(href, ...children) {
    return el("a", { href, target: "_blank", rel: "noopener noreferrer" }, ...children);
  }

  // แปลง [คำ](ลิงก์) และ **ตัวหนา** เป็น element
  function renderText(text) {
    const parts = [];
    let position = 0;
    for (const match of text.matchAll(/\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*/g)) {
      parts.push(text.slice(position, match.index));
      parts.push(match[3] ? el("strong", {}, match[3]) : link(match[2], match[1]));
      position = match.index + match[0].length;
    }
    parts.push(text.slice(position));
    return parts;
  }

  const isVideo = (id) => id.startsWith("v/");

  function countLabel(ids) {
    const videos = ids.filter(isVideo).length;
    const images = ids.length - videos;
    return [images && `${images} ภาพ`, videos && `${videos} วิดีโอ`].filter(Boolean).join(" · ");
  }

  const simBadge = () => el("span", { class: "sim" }, "ภาพจำลอง");

  // ปุ่มภาพย่อ กดแล้วเปิดดูเต็มจอ  ids คือชุดที่เลื่อนก่อนหน้า/ถัดไปได้
  function mediaTile(id, ids, className = "") {
    const media = MEDIA[id];
    const kind = isVideo(id) ? `เล่นวิดีโอ ${media.duration}` : "ดูภาพ";
    return el(
      "button",
      { class: `tile ${className}`, type: "button", "aria-label": `${kind}: ${media.title}`, onclick: () => openViewer(id, ids, true) },
      el("img", { src: media.thumb, alt: "", loading: "lazy", decoding: "async", width: media.w, height: media.h }),
      media.sim ? simBadge() : null,
      isVideo(id) ? el("span", { class: "play" }, icon(ICONS.play), media.duration) : null,
      el("span", { class: "tile-title" }, media.title),
    );
  }

  // ---------- เมนู ----------

  function renderNav() {
    const nav = $("#eras-nav");
    for (const era of ERAS) {
      nav.append(
        el("a", { href: `#${era.id}`, "aria-label": `${era.name} ${era.years}` }, el("b", {}, String(era.start)), el("span", {}, era.short)),
      );
    }
    nav.append(el("a", { href: "#gallery", class: "nav-gallery" }, el("b", {}, "คลังภาพ"), el("span", {}, "และวิดีโอ")));
  }

  // ---------- ไทม์ไลน์ ----------

  function renderEra(era, index) {
    const stories = DISCOVERIES.filter((story) => story.era === index + 1);
    const art = MEDIA[era.media];
    return el(
      "section",
      { class: `era ${era.kind}`, id: era.id, "aria-labelledby": `${era.id}-name` },
      el(
        "div",
        { class: "era-open" },
        el("div", { class: "era-art" }, el("img", { src: era.art, alt: "", loading: "lazy", decoding: "async" })),
        el(
          "div",
          { class: "era-text reveal" },
          el("p", { class: "era-years" }, era.years),
          el("h2", { id: `${era.id}-name` }, era.name),
          el("p", { class: "era-lead" }, era.lead),
          el("button", { class: "credit-line", type: "button", "data-media": era.media }, `ภาพ: ${art.title} · ${art.credit}`),
        ),
      ),
      el("ol", { class: "stories" }, ...stories.map(renderStory)),
    );
  }

  function renderStory(story) {
    const cover = MEDIA[story.media[0]];
    return el(
      "li",
      { class: "story" },
      el("div", { class: "when" }, el("span", { class: "year" }, story.year), el("span", { class: "who" }, story.who)),
      el("span", { class: "node", "aria-hidden": "true" }),
      el(
        "article",
        { class: "card reveal", id: story.id },
        el(
          "div",
          { class: "card-art" },
          el("img", { src: cover.thumb, alt: "", loading: "lazy", decoding: "async", class: `art-${story.id}` }),
          cover.sim ? simBadge() : null,
        ),
        el(
          "div",
          { class: "card-text" },
          el("h3", {}, el("button", { type: "button", onclick: () => openStory(story) }, story.title)),
          el("p", {}, story.teaser),
          el("p", { class: "card-meta" }, countLabel(story.media)),
        ),
      ),
    );
  }

  // ---------- หน้าต่างรายละเอียด ----------

  const storyDialog = $("#story-dialog");
  const viewer = $("#viewer");

  function closeButton(dialog) {
    return el("button", { class: "icon-button close", type: "button", "aria-label": "ปิด", onclick: () => dialog.close() }, icon(ICONS.close));
  }

  function openStory(story) {
    storyDialog.replaceChildren(
      el("div", { class: "story-close" }, closeButton(storyDialog)),
      el(
        "div",
        { class: "story-body" },
        el(
          "div",
          { class: "story-text" },
          el("p", { class: "story-when" }, el("b", {}, story.year), " ", story.who),
          el("h2", { id: "story-title", tabindex: "-1", autofocus: true }, story.title),
          ...story.body.map((text) => el("p", {}, ...renderText(text))),
          story.note ? el("p", { class: "note" }, ...renderText(story.note)) : null,
        ),
        el(
          "div",
          { class: "story-media" },
          ...story.media.map((id) =>
            el("figure", {}, mediaTile(id, story.media), el("figcaption", {}, MEDIA[id].caption, el("small", {}, `เครดิต: ${MEDIA[id].credit}`))),
          ),
        ),
      ),
    );
    storyDialog.showModal();
    storyDialog.scrollTop = 0;
  }

  // ---------- ดูเต็มจอ ----------

  let viewerIds = [];
  let viewerIndex = 0;

  function stopVideo() {
    const video = $("video", viewer);
    if (!video) return;
    video.pause();
    video.removeAttribute("src"); // หยุดดาวน์โหลดไฟล์ที่ยังโหลดไม่จบ
    video.load();
  }

  function showMedia(autoplay) {
    stopVideo();
    const id = viewerIds[viewerIndex];
    const media = MEDIA[id];
    const stage = $(".stage", viewer);
    Music.hold(isVideo(id)); // ไม่ให้เพลงทับเสียงในวิดีโอ

    if (isVideo(id)) {
      const video = el("video", { controls: true, preload: "none", playsinline: true, poster: media.thumb, src: media.file, "aria-label": media.title });
      video.addEventListener("error", () => {
        if (video.isConnected && video.getAttribute("src")) stage.replaceChildren(el("p", { class: "stage-error" }, "เปิดวิดีโอไม่ได้ ตรวจว่าไฟล์ยังอยู่ในโฟลเดอร์ vdeos"));
      });
      stage.replaceChildren(video);
      if (autoplay) video.play().catch(() => {}); // ถ้าเบราว์เซอร์ไม่ให้เล่นเอง ผู้ใช้กดเล่นได้
    } else {
      const image = el("img", { class: "loading", alt: media.title, width: media.w, height: media.h });
      image.addEventListener("load", () => image.classList.remove("loading"));
      image.addEventListener("error", () => stage.replaceChildren(el("p", { class: "stage-error" }, "เปิดภาพไม่ได้ ตรวจว่าไฟล์ยังอยู่ในโฟลเดอร์ images")));
      image.src = media.file;
      stage.replaceChildren(image);
    }

    $(".viewer-info", viewer).replaceChildren(
      el("h2", {}, media.title, media.sim ? simBadge() : null),
      el("p", {}, media.caption),
      el("p", { class: "viewer-credit" }, `เครดิต: ${media.credit} · `, link(media.source, "ดูต้นฉบับ")),
    );
    $(".viewer-count", viewer).textContent = `${viewerIndex + 1} / ${viewerIds.length}`;
  }

  function step(offset) {
    if (viewerIds.length < 2) return;
    viewerIndex = (viewerIndex + offset + viewerIds.length) % viewerIds.length;
    showMedia(false);
  }

  function openViewer(id, ids = [id], autoplay = false) {
    viewerIds = ids;
    viewerIndex = ids.indexOf(id);
    viewer.classList.toggle("single", ids.length < 2);
    Space.hold(true);
    viewer.showModal();
    showMedia(autoplay);
  }

  function setupDialogs() {
    viewer.append(
      el("div", { class: "viewer-bar" }, el("span", { class: "viewer-count", "aria-live": "polite" }), closeButton(viewer)),
      el("button", { class: "icon-button prev", type: "button", "aria-label": "ก่อนหน้า", onclick: () => step(-1) }, icon(ICONS.prev)),
      el("div", { class: "stage" }),
      el("button", { class: "icon-button next", type: "button", "aria-label": "ถัดไป", onclick: () => step(1) }, icon(ICONS.next)),
      el("div", { class: "viewer-info" }),
    );
    viewer.addEventListener("close", () => {
      stopVideo();
      $(".stage", viewer).replaceChildren();
      Space.hold(false);
      Music.hold(false);
    });
    viewer.addEventListener("keydown", (event) => {
      if (event.target.tagName === "VIDEO") return; // ลูกศรใช้เลื่อนเวลาในวิดีโอ
      if (event.key === "ArrowLeft") step(-1);
      if (event.key === "ArrowRight") step(1);
    });
    // กดพื้นที่ว่างรอบหน้าต่างเพื่อปิด
    storyDialog.addEventListener("click", (event) => {
      if (event.target === storyDialog) storyDialog.close();
    });
    viewer.addEventListener("click", (event) => {
      if (event.target === viewer || event.target.classList.contains("stage")) viewer.close();
    });
    document.addEventListener("click", (event) => {
      const trigger = event.target.closest("[data-media]");
      if (trigger) openViewer(trigger.dataset.media);
    });
  }

  // ---------- คลังภาพและวิดีโอ ----------

  function renderGallery() {
    const all = Object.keys(MEDIA).sort((a, b) => MEDIA[a].year.localeCompare(MEDIA[b].year));
    const groups = [
      { label: "ทั้งหมด", ids: all },
      { label: "ภาพ", ids: all.filter((id) => !isVideo(id)) },
      { label: "วิดีโอ", ids: all.filter(isVideo) },
    ];
    const wall = $("#wall");

    const show = (group) => {
      $$("button", $("#filters")).forEach((button, i) => button.setAttribute("aria-pressed", String(groups[i] === group)));
      wall.replaceChildren(
        ...group.ids.map((id) => {
          const tile = mediaTile(id, group.ids);
          tile.style.setProperty("--ratio", (MEDIA[id].w / MEDIA[id].h).toFixed(3));
          return tile;
        }),
      );
    };

    $("#filters").append(...groups.map((group) => el("button", { type: "button", onclick: () => show(group) }, `${group.label} ${group.ids.length}`)));
    show(groups[0]);
  }

  // ---------- ปุ่มเสียงและการเคลื่อนไหว ----------

  // จำสิ่งที่ผู้ใช้เลือกไว้ในเครื่อง บางเบราว์เซอร์ปิด localStorage เมื่อเปิดจากไฟล์
  function readChoice(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  function saveChoice(key, on) {
    try {
      localStorage.setItem(key, on ? "on" : "off");
    } catch {}
  }

  function updateButton(button, path, label) {
    button.replaceChildren(icon(path));
    button.setAttribute("aria-label", label);
    button.title = label;
  }

  let soundOn = true; // เปิดเสียงไว้ตั้งแต่ต้น เว้นแต่ผู้ใช้เคยปิด

  function showSound() {
    const label = !soundOn ? "เปิดเสียงเพลง" : Music.hasStarted() ? "ปิดเสียงเพลง" : "เล่นเพลง";
    updateButton($("#sound"), soundOn ? ICONS.soundOn : ICONS.soundOff, label);
  }

  function setSound(on) {
    soundOn = on;
    Music.setOn(on);
    showSound();
  }

  // เบราว์เซอร์มักไม่ให้เล่นเสียงก่อนผู้ใช้กดอะไรสักอย่าง จึงเริ่มเพลงที่รออยู่เมื่อมีการกดในหน้า
  function startOnPress(event) {
    if (Music.hasStarted()) {
      document.removeEventListener("click", startOnPress, true);
      document.removeEventListener("keydown", startOnPress, true);
    } else if (!event.target.closest?.("#sound, #enter-silent")) Music.unlock(); // สองปุ่มนี้จัดการเสียงเอง
  }

  function setupSound() {
    Music.whenStarted(showSound);
    setSound(readChoice("sound") !== "off");
    $("#sound").addEventListener("click", () => {
      if (soundOn && !Music.hasStarted()) return Music.unlock(); // เปิดอยู่แต่ยังไม่มีเสียง กดแล้วให้เริ่มเล่น
      setSound(!soundOn);
      saveChoice("sound", soundOn);
    });
    document.addEventListener("click", startOnPress, true);
    document.addEventListener("keydown", startOnPress, true);
    if (soundOn) openGate();
  }

  // หน้าต้อนรับ ให้ผู้ชมกดหนึ่งครั้งเพื่อให้เสียงมาพร้อมเว็บ ข้ามไปเองถ้าเบราว์เซอร์ให้เล่นเสียงได้อยู่แล้ว
  function openGate() {
    const gate = $("#gate");
    const page = document.documentElement;
    const enter = () => {
      page.classList.remove("gated");
      gate.close();
    };
    page.classList.add("gated"); // ซ่อนเนื้อหา เหลือแต่ท้องฟ้า
    gate.addEventListener("cancel", enter);
    gate.addEventListener("click", enter); // กดตรงไหนก็เข้าได้
    $("#enter-silent").addEventListener("click", () => {
      setSound(false);
      saveChoice("sound", false);
    });
    Music.allowed().then((allowed) => {
      if (allowed) enter();
      else gate.showModal();
    });
  }

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let motionOn = true;

  function setMotion(on) {
    motionOn = on;
    document.documentElement.classList.toggle("still", !on);
    updateButton($("#motion"), on ? ICONS.pause : ICONS.play, on ? "หยุดแอนิเมชัน" : "เล่นแอนิเมชัน");
    Space.setPlaying(on);
    onScroll();
  }

  function setupMotion() {
    const saved = readChoice("motion");
    setMotion(saved ? saved === "on" : !reducedMotion.matches);
    $("#motion").addEventListener("click", () => {
      setMotion(!motionOn);
      saveChoice("motion", motionOn);
    });
    reducedMotion.addEventListener("change", () => {
      if (!readChoice("motion")) setMotion(!reducedMotion.matches);
    });
  }

  function setupReveal() {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add("seen");
          observer.unobserve(entry.target);
        }
      },
      { rootMargin: "0px 0px -12% 0px" },
    );
    $$(".changes-list > li").forEach((item) => item.classList.add("reveal"));
    $$(".reveal").forEach((item) => observer.observe(item));
  }

  // ---------- ตามตำแหน่งการเลื่อน ----------

  let eraParts = []; // element ของแต่ละยุคที่ใช้ทุกครั้งที่เลื่อน
  let activeSection = null;
  let scrollQueued = false;

  // อ่านตำแหน่งทั้งหมดก่อนแล้วค่อยเขียน เพื่อไม่ให้เบราว์เซอร์คำนวณเลย์เอาต์ซ้ำในเฟรมเดียว
  function updateScroll() {
    scrollQueued = false;
    const viewHeight = window.innerHeight;
    const readingLine = viewHeight * 0.55;
    const scrollY = window.scrollY;
    const scrollable = document.documentElement.scrollHeight - viewHeight;

    let current = "start";
    const visible = [];
    for (const era of eraParts) {
      const box = era.section.getBoundingClientRect();
      if (box.top <= readingLine) current = era.section.id;
      if (box.bottom < 0 || box.top > viewHeight) continue;
      const list = era.list.getBoundingClientRect();
      visible.push({
        era,
        shift: (box.top + (list.top - box.top) / 2 - viewHeight / 2) * 0.12,
        filled: Math.min(1, Math.max(0, (readingLine - list.top) / list.height)),
        lit: era.nodes.map((node) => node.getBoundingClientRect().top <= readingLine),
      });
    }
    if ($(".questions").getBoundingClientRect().top <= readingLine) current = "questions";
    if ($("#gallery").getBoundingClientRect().top <= readingLine) current = "gallery";

    $("#progress").style.transform = `scaleX(${scrollable > 0 ? scrollY / scrollable : 0})`;
    if (scrollY <= viewHeight) $("#hero-art").style.setProperty("--shift", motionOn ? `${scrollY * 0.18}px` : "0px");
    for (const { era, shift, filled, lit } of visible) {
      era.art.style.setProperty("--shift", motionOn ? `${shift}px` : "0px");
      era.list.style.setProperty("--filled", filled.toFixed(4));
      era.stories.forEach((story, i) => story.classList.toggle("lit", lit[i]));
    }
    if (current !== activeSection) setActive(current);
  }

  function setActive(id) {
    activeSection = id;
    const nav = $("#eras-nav");
    $$("a", nav).forEach((item) => {
      const active = item.getAttribute("href") === `#${id}`;
      if (active) item.setAttribute("aria-current", "true");
      else item.removeAttribute("aria-current");
      if (active) nav.scrollTo({ left: item.offsetLeft - (nav.clientWidth - item.offsetWidth) / 2, behavior: motionOn ? "smooth" : "auto" });
    });
    const eraIndex = ERAS.findIndex((era) => era.id === id);
    Space.setTint(ERA_TINTS[eraIndex] ?? HOME_TINT);
  }

  function onScroll() {
    if (scrollQueued) return;
    scrollQueued = true;
    requestAnimationFrame(updateScroll);
  }

  // ---------- เริ่มทำงาน ----------

  glueStaticText();
  renderNav();
  $("#timeline").replaceChildren(...ERAS.map(renderEra));
  eraParts = $$(".era").map((section) => ({
    section,
    art: $(".era-art", section),
    list: $(".stories", section),
    stories: $$(".story", section),
    nodes: $$(".node", section),
  }));
  $("#intro-video").append(mediaTile("v/2023-nasa-65-years", ["v/2023-nasa-65-years"], "intro"));
  $("#data-date").textContent = DATA_DATE;
  renderGallery();
  setupDialogs();
  Space.start($("#space"));
  setupMotion();
  setupSound();
  setupReveal();
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);

  // เนื้อหาถูกสร้างหลังหน้าโหลด จึงต้องเลื่อนไปตามลิงก์ #... เอง
  if (location.hash.length > 1) document.getElementById(location.hash.slice(1))?.scrollIntoView();
})();

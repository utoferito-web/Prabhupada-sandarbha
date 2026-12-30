(function () {
  "use strict";

  const course = window.PS_COURSE || { lectures: [] };
  const lectures = Array.isArray(course.lectures) ? course.lectures : [];
  const upcoming = Array.isArray(course.upcoming) ? course.upcoming : [];
  const STORAGE_KEY = "ps-course-v2";
  const LETTERS = ["А", "Б", "В", "Г", "Д", "Е", "Ж", "З"];
  const REDUCED_MOTION =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const ESCAPES = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  };

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (character) {
      return ESCAPES[character];
    });
  }

  function plural(number, one, few, many) {
    const n = Math.abs(Number(number) || 0);
    const lastTwo = n % 100;
    const lastOne = n % 10;
    if (lastOne === 1 && lastTwo !== 11) return one;
    if (lastOne >= 2 && lastOne <= 4 && (lastTwo < 12 || lastTwo > 14)) return few;
    return many;
  }

  function count(number, one, few, many) {
    return String(number) + " " + plural(number, one, few, many);
  }

  function genitiveAfterIz(number, one, many) {
    const n = Math.abs(Number(number) || 0);
    return n % 10 === 1 && n % 100 !== 11 ? one : many;
  }

  function percent(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.min(100, Math.round(n)));
  }

  function arrowIcon() {
    return '<svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false"><path d="M4 10h12M11 5l5 5-5 5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }

  function testHref(lectureId) {
    return lectureId ? "test.html?lecture=" + encodeURIComponent(lectureId) : "test.html";
  }

  function bindTestLinks(lectureId) {
    document.querySelectorAll(".site-nav__test").forEach(function (link) {
      link.setAttribute("href", testHref(lectureId));
    });
  }

  function emptyStore() {
    return { results: {}, attempts: {} };
  }

  function loadStore() {
    let parsed;
    try {
      parsed = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || "null");
    } catch (error) {
      return emptyStore();
    }
    if (!parsed || typeof parsed !== "object") return emptyStore();
    return {
      results: parsed.results && typeof parsed.results === "object" ? parsed.results : {},
      attempts: parsed.attempts && typeof parsed.attempts === "object" ? parsed.attempts : {}
    };
  }

  function saveStore(store) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch (error) {
      // The test still works when storage is unavailable; the result is simply not kept.
    }
  }

  function sameSet(left, right) {
    if (left.length !== right.length) return false;
    const set = new Set(right);
    return left.every(function (item) {
      return set.has(item);
    });
  }

  function isCorrect(question, selected) {
    const chosen = Array.isArray(selected) ? selected : [];
    if (question.type === "single") {
      return chosen.length === 1 && question.correct.indexOf(chosen[0]) !== -1;
    }
    return sameSet(chosen, question.correct);
  }

  function selectedText(question, selected) {
    const chosen = Array.isArray(selected) ? selected.slice().sort(function (a, b) { return a - b; }) : [];
    if (!chosen.length) return "Нет ответа";
    return chosen.map(function (index) {
      return (LETTERS[index] || "?") + ". " + question.options[index];
    }).join("; ");
  }

  function topicFor(lecture, number) {
    if (number === 0) {
      return {
        key: 0,
        num: "00",
        badge: "Метод курса",
        title: "Вступление к лекции",
        navTitle: "Метод курса",
        full: "Метод курса"
      };
    }
    const sutra = (lecture.sutras || []).find(function (item) {
      return item.n === number;
    });
    if (!sutra) {
      return {
        key: number,
        num: String(number).padStart(2, "0"),
        badge: "Тема " + number,
        title: "Тема " + number,
        navTitle: "Тема " + number,
        full: "Тема " + number
      };
    }
    return {
      key: number,
      num: String(number).padStart(2, "0"),
      badge: "Сутра " + number,
      title: sutra.title,
      navTitle: sutra.navTitle || sutra.title,
      full: "Сутра " + number + " · " + sutra.title
    };
  }

  function groupQuestions(lecture) {
    const groups = new Map();
    (lecture.questions || []).forEach(function (question) {
      const key = question.sutra;
      if (!groups.has(key)) {
        groups.set(key, {
          topic: topicFor(lecture, key),
          questions: []
        });
      }
      groups.get(key).questions.push(question);
    });
    return Array.from(groups.values()).sort(function (a, b) {
      return a.topic.key - b.topic.key;
    });
  }

  function normaliseAttempt(lecture, raw) {
    if (!raw || typeof raw !== "object") return null;
    const questions = lecture.questions || [];
    if (!questions.length) return null;

    const now = new Date().toISOString();
    const answers = {};
    questions.forEach(function (question) {
      const value = raw.answers && raw.answers[question.id];
      if (!Array.isArray(value)) return;
      const seen = new Set();
      const clean = value.filter(function (index) {
        const ok = Number.isInteger(index) && index >= 0 && index < question.options.length && !seen.has(index);
        if (ok) seen.add(index);
        return ok;
      });
      if (clean.length) {
        answers[question.id] = question.type === "single" ? [clean[0]] : clean.sort(function (a, b) { return a - b; });
      }
    });

    const revealed = {};
    questions.forEach(function (question) {
      if (raw.revealed && raw.revealed[question.id] && answers[question.id]) {
        revealed[question.id] = true;
      }
    });

    let index = Number.isInteger(raw.index) ? raw.index : 0;
    index = Math.max(0, Math.min(index, questions.length - 1));

    return {
      index: index,
      answers: answers,
      revealed: revealed,
      startedAt: typeof raw.startedAt === "string" ? raw.startedAt : now,
      updatedAt: typeof raw.updatedAt === "string" ? raw.updatedAt : now
    };
  }

  function scrollToTop(smooth) {
    window.scrollTo({
      top: 0,
      behavior: smooth && !REDUCED_MOTION ? "smooth" : "auto"
    });
  }

  function init() {
    const page = document.body.dataset.page;
    if (page === "home") initHome();
    if (page === "test") initTest();
  }

  /* Home page */

  function initHome() {
    bindTestLinks(lectures[0] && lectures[0].id);
    renderHome();
    window.addEventListener("pageshow", function (event) {
      if (event.persisted) renderHome();
    });
  }

  function renderHome() {
    const store = loadStore();
    const heroMeta = document.getElementById("hero-meta");
    const videoHost = document.getElementById("lecture-videos");
    const presentationHost = document.getElementById("lecture-presentations");
    const lectureList = document.getElementById("lecture-list");
    const upcomingList = document.getElementById("upcoming-list");
    const progressLabel = document.getElementById("course-progress-label");
    const progressElement = document.getElementById("course-progress");
    const progressBar = document.getElementById("course-progress-bar");
    if (!lectureList) return;

    const totalQuestions = lectures.reduce(function (sum, lecture) {
      return sum + (lecture.questions ? lecture.questions.length : 0);
    }, 0);
    const totalSutras = lectures.reduce(function (sum, lecture) {
      return sum + (lecture.sutras ? lecture.sutras.length : 0);
    }, 0);

    if (heroMeta) {
      heroMeta.innerHTML =
        '<div class="hero__stat"><strong>' + lectures.length + "</strong><span>" +
        esc(plural(lectures.length, "занятие", "занятия", "занятий")) +
        '</span></div><div class="hero__stat"><strong>' + totalSutras + "</strong><span>" +
        esc(plural(totalSutras, "сутра", "сутры", "сутр")) +
        '</span></div><div class="hero__stat"><strong>' + totalQuestions + "</strong><span>" +
        esc(plural(totalQuestions, "вопрос", "вопроса", "вопросов")) +
        "</span></div>";
    }

    if (lectureList) {
      if (!lectures.length) {
        lectureList.innerHTML = '<div class="empty-state"><h2>Занятия готовятся к публикации</h2><p>Материалы скоро появятся на этой странице.</p></div>';
      } else {
        lectureList.innerHTML = lectures.map(function (lecture) {
          return lectureCard(lecture, store);
        }).join("");
      }
    }

    if (videoHost) {
      const videoItems = lectures.reduce(function (items, lecture) {
        (lecture.videos || []).forEach(function (video) {
          if (video && /^[A-Za-z0-9_-]{11}$/.test(video.youtubeId || "")) {
            items.push({ lecture: lecture, video: video });
          }
        });
        return items;
      }, []);

      videoHost.innerHTML = videoItems.map(function (item) {
        return videoCard(item.lecture, item.video);
      }).join("");
      videoHost.hidden = videoItems.length === 0;
    }

    if (presentationHost) {
      const presentationItems = lectures.filter(function (lecture) {
        return lecture.presentation &&
          Array.isArray(lecture.presentation.slides) &&
          lecture.presentation.slides.length;
      });

      presentationHost.innerHTML = presentationItems.map(function (lecture) {
        return presentationBlock(lecture, lecture.presentation);
      }).join("");
      presentationHost.hidden = presentationItems.length === 0;
      bindSlideViewers();
    }

    if (upcomingList) {
      upcomingList.innerHTML = upcoming.map(function (item) {
        return (
          '<article class="upcoming-card">' +
            '<span class="upcoming-card__num">' + esc(item.number) + "</span>" +
            '<div class="upcoming-card__content">' +
              '<span class="upcoming-card__eyebrow">Следующая тема</span>' +
              "<h3>" + esc(item.title) + "</h3>" +
              "<p>" + esc(item.description) + "</p>" +
            "</div>" +
            '<span class="pill pill--upcoming">' + esc(item.note || "Скоро") + "</span>" +
          "</article>"
        );
      }).join("");
    }

    const completed = lectures.filter(function (lecture) {
      return Boolean(store.results[lecture.id]);
    }).length;
    const total = lectures.length;
    const completion = total ? Math.round((completed / total) * 100) : 0;

    if (progressLabel) {
      progressLabel.textContent = "Пройдено " + completed + " из " + total + " " +
        genitiveAfterIz(total, "занятия", "занятий");
    }
    if (progressElement) {
      progressElement.setAttribute("aria-valuemax", String(total));
      progressElement.setAttribute("aria-valuenow", String(completed));
      progressElement.setAttribute("aria-valuetext", "Пройдено " + completed + " из " + total);
    }
    if (progressBar) progressBar.style.width = completion + "%";
  }

  function presentationBlock(lecture, presentation) {
    const slides = presentation.slides;
    const total = slides.length;
    const title = presentation.title || lecture.title;
    const label = presentation.label || "Презентация к лекции";
    const pdfUrl = presentation.pdfUrl || "";
    const pdfAction = pdfUrl
      ? '<a class="btn btn--ghost presentation__pdf" href="' + esc(pdfUrl) + '" target="_blank" rel="noopener noreferrer">' +
          'Открыть PDF <span aria-hidden="true">↗</span>' +
        "</a>"
      : "";

    const thumbs = slides.map(function (src, index) {
      return (
        '<button class="slide-thumb" type="button" data-slide-thumb="' + index + '" aria-label="Слайд ' + (index + 1) + '"' +
          (index === 0 ? ' aria-current="true"' : "") + ">" +
          '<img src="' + esc(src) + '" width="1344" height="756" alt="" loading="lazy">' +
          '<span class="slide-thumb__num" aria-hidden="true">' + (index + 1) + "</span>" +
        "</button>"
      );
    }).join("");

    return (
      '<article class="presentation" id="presentation-' + esc(lecture.id) + '" aria-labelledby="presentation-' + esc(lecture.id) + '-title">' +
        '<div class="presentation__head">' +
          "<div>" +
            '<p class="eyebrow"><span class="eyebrow__line" aria-hidden="true"></span> ' + esc(label) + "</p>" +
            '<h3 class="presentation__title" id="presentation-' + esc(lecture.id) + '-title">' + esc(title) + "</h3>" +
          "</div>" +
          pdfAction +
        "</div>" +
        '<div class="slide-viewer" data-slide-viewer data-title="' + esc(title) + '" tabindex="0" role="region" aria-label="Слайды презентации «' + esc(title) + '»">' +
          '<div class="presentation__body">' +
            '<div class="slide-stage">' +
              '<img class="slide-stage__image" data-slide-image src="' + esc(slides[0]) + '" width="1344" height="756" alt="Слайд 1 из ' + total + " презентации «" + esc(title) + '»">' +
            "</div>" +
            '<div class="slide-side">' +
              '<div class="slide-toolbar">' +
                '<button class="slide-button" type="button" data-slide-prev aria-label="Предыдущий слайд" disabled>' +
                  '<svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false"><path d="M11.5 5.5L7 10l4.5 4.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
                "</button>" +
                '<p class="slide-counter" aria-live="polite" aria-atomic="true"><strong data-slide-current>1</strong><span> / ' + total + "</span></p>" +
                '<button class="slide-button" type="button" data-slide-next aria-label="Следующий слайд"' + (total > 1 ? "" : " disabled") + ">" +
                  '<svg viewBox="0 0 20 20" fill="none" aria-hidden="true" focusable="false"><path d="M8.5 5.5L13 10l-4.5 4.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
                "</button>" +
              "</div>" +
              '<div class="slide-thumbs" role="group" aria-label="Выбор слайда">' + thumbs + "</div>" +
              '<p class="slide-hint">Стрелки ← → переключают слайды</p>' +
            "</div>" +
          "</div>" +
        "</div>" +
      "</article>"
    );
  }

  function bindSlideViewers() {
    document.querySelectorAll("[data-slide-viewer]").forEach(function (viewer) {
      const image = viewer.querySelector("[data-slide-image]");
      const current = viewer.querySelector("[data-slide-current]");
      const prev = viewer.querySelector("[data-slide-prev]");
      const next = viewer.querySelector("[data-slide-next]");
      const thumbs = Array.prototype.slice.call(viewer.querySelectorAll("[data-slide-thumb]"));
      const slides = thumbs.map(function (thumb) {
        return thumb.querySelector("img").getAttribute("src");
      });
      const title = viewer.getAttribute("data-title") || "";
      const total = slides.length;
      if (!image || !current || !prev || !next || !total) return;

      let index = 0;
      function show(nextIndex) {
        index = Math.max(0, Math.min(total - 1, nextIndex));
        image.src = slides[index];
        image.alt = "Слайд " + (index + 1) + " из " + total + " презентации «" + title + "»";
        current.textContent = String(index + 1);
        prev.disabled = index === 0;
        next.disabled = index === total - 1;
        thumbs.forEach(function (thumb, thumbIndex) {
          if (thumbIndex === index) thumb.setAttribute("aria-current", "true");
          else thumb.removeAttribute("aria-current");
        });
      }

      prev.addEventListener("click", function () {
        show(index - 1);
      });
      next.addEventListener("click", function () {
        show(index + 1);
      });
      thumbs.forEach(function (thumb, thumbIndex) {
        thumb.addEventListener("click", function () {
          show(thumbIndex);
        });
      });
      viewer.addEventListener("keydown", function (event) {
        if ((event.key === "ArrowLeft" || event.key === "ArrowRight") && !event.altKey && !event.ctrlKey && !event.metaKey) {
          event.preventDefault();
          show(index + (event.key === "ArrowRight" ? 1 : -1));
        }
      });

      show(0);
    });
  }

  function videoCard(lecture, video) {
    const title = video.title || lecture.title;
    const label = video.label || ("Занятие " + lecture.number);
    const embedUrl = "https://www.youtube-nocookie.com/embed/" + encodeURIComponent(video.youtubeId) + "?rel=0";
    const iframeTitle = "Видео: " + title + " — " + lecture.title;

    return (
      '<article class="video-card">' +
        '<div class="video-card__head">' +
          '<span class="video-card__label">' + esc(label) + "</span>" +
          '<h3 class="video-card__title">' + esc(title) + "</h3>" +
        "</div>" +
        '<div class="video-frame">' +
          '<iframe src="' + embedUrl + '" title="' + esc(iframeTitle) + '" loading="lazy" ' +
            'allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" ' +
            'referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>' +
        "</div>" +
      "</article>"
    );
  }

  function lectureCard(lecture, store) {
    const result = store.results[lecture.id];
    const attempt = normaliseAttempt(lecture, store.attempts[lecture.id]);
    const questionCount = lecture.questions ? lecture.questions.length : 0;
    const sutraCount = lecture.sutras ? lecture.sutras.length : 0;
    const best = result ? percent(result.bestPercent) : 0;

    let status = '<span class="pill pill--available">Доступно</span>';
    if (attempt) {
      status = '<span class="pill pill--active">В процессе</span>';
    } else if (result) {
      status = '<span class="pill pill--done">Результат · ' + best + "%</span>";
    }

    const metaItems = [];
    if (lecture.speaker) metaItems.push(lecture.speaker);
    metaItems.push(count(sutraCount, "сутра", "сутры", "сутр"));
    metaItems.push(count(questionCount, "вопрос", "вопроса", "вопросов"));
    if (lecture.durationLabel) metaItems.push(lecture.durationLabel);

    const progress = result
      ? '<div class="lecture-card__progress">' +
          '<div class="score-row"><span class="score-row__label">Лучший результат</span><strong class="score-row__value">' +
            best + '%</strong></div>' +
          '<div class="score-bar" aria-hidden="true"><span class="score-bar__fill" style="width:' + best + '%"></span></div>' +
        "</div>"
      : "";

    const primaryLabel = attempt ? "Продолжить тест" : result ? "Пройти ещё раз" : "Начать тест";

    return (
      '<article class="lecture-card">' +
        '<div class="lecture-card__index">' +
          '<span class="lecture-card__label">Занятие</span>' +
          '<span class="lecture-card__num">' + esc(lecture.number) + "</span>" +
          '<span class="lecture-card__rule" aria-hidden="true"></span>' +
          '<span class="lecture-card__meta">' + esc(lecture.date) + "<br>" + esc(lecture.place) + "</span>" +
        "</div>" +
        '<div class="lecture-card__body">' +
          '<div class="lecture-card__top">' + status + "</div>" +
          '<h3 class="lecture-card__title">' + esc(lecture.title) + "</h3>" +
          '<p class="lecture-card__description">' + esc(lecture.description) + "</p>" +
          '<div class="lecture-card__meta-row">' +
            metaItems.map(function (item) {
              return '<span class="lecture-meta">' + esc(item) + "</span>";
            }).join("") +
          "</div>" +
          progress +
          '<div class="lecture-card__actions">' +
            '<a class="btn btn--primary" href="' + testHref(lecture.id) + '">' + primaryLabel + " " + arrowIcon() + "</a>" +
            '<a class="btn btn--ghost" href="' + testHref(lecture.id) + '#summary">Конспект занятия</a>' +
          "</div>" +
        "</div>" +
      "</article>"
    );
  }

  /* Test page */

  function initTest() {
    const main = document.getElementById("main");
    const crumb = document.getElementById("crumb-lecture");
    const summaryElement = document.getElementById("summary");
    const startElement = document.getElementById("view-start");
    const quizElement = document.getElementById("view-quiz");
    const resultElement = document.getElementById("view-result");

    const params = new URLSearchParams(window.location.search);
    const requested = params.get("lecture");
    const lecture = requested
      ? lectures.find(function (item) { return item.id === requested; })
      : lectures[0];

    if (!lecture || !startElement || !quizElement || !resultElement) {
      bindTestLinks();
      showNotFound();
      return;
    }

    bindTestLinks(lecture.id);
    if (crumb) crumb.textContent = "Занятие " + lecture.number;

    const state = {
      lecture: lecture,
      store: loadStore(),
      attempt: null,
      reviewAnswers: null,
      reviewResult: null
    };

    const savedAttempt = normaliseAttempt(lecture, state.store.attempts[lecture.id]);
    if (savedAttempt) {
      state.attempt = savedAttempt;
      state.store.attempts[lecture.id] = savedAttempt;
    } else if (state.store.attempts[lecture.id]) {
      delete state.store.attempts[lecture.id];
      saveStore(state.store);
    }

    const views = {
      start: startElement,
      quiz: quizElement,
      result: resultElement
    };

    const questions = lecture.questions || [];
    const totalQuestions = questions.length;
    const passScore = Number.isFinite(Number(lecture.passScore)) ? Number(lecture.passScore) : 75;

    function currentQuestion() {
      if (!state.attempt) return null;
      return questions[state.attempt.index] || null;
    }

    function setView(name) {
      Object.keys(views).forEach(function (key) {
        views[key].hidden = key !== name;
      });
      document.body.dataset.view = name;
    }

    function setTitle(prefix) {
      document.title = prefix + " · " + (lecture.shortTitle || lecture.title) + " · Прабхупада-сандарбха";
    }

    function clearHash() {
      if (window.location.hash) {
        try {
          window.history.replaceState(null, "", window.location.pathname + window.location.search);
        } catch (error) {
          // Some local file previews do not allow changing the history entry.
        }
      }
    }

    function focusElement(element) {
      if (!element) return;
      element.focus({ preventScroll: true });
    }

    function syncAttemptFromStore() {
      const normalised = normaliseAttempt(lecture, state.store.attempts[lecture.id]);
      if (normalised) {
        state.attempt = normalised;
        state.store.attempts[lecture.id] = normalised;
      } else {
        state.attempt = null;
        if (state.store.attempts[lecture.id]) {
          delete state.store.attempts[lecture.id];
          saveStore(state.store);
        }
      }
    }

    function renderSummary() {
      if (!summaryElement) return;
      const sutras = lecture.sutras || [];
      const sutraCount = count(sutras.length, "сутра", "сутры", "сутр");
      const sutraCountCapitalised = sutraCount.charAt(0).toUpperCase() + sutraCount.slice(1);
      summaryElement.innerHTML =
        '<div class="summary__head">' +
          "<div>" +
            '<p class="eyebrow"><span class="eyebrow__line" aria-hidden="true"></span> Конспект</p>' +
            '<h2 id="summary-title" tabindex="-1">' + esc(sutraCountCapitalised) + " <em>одной лекции</em></h2>" +
          "</div>" +
          '<p class="summary__note">Короткая шпаргалка перед тестом и после него. Раскройте пункт, чтобы увидеть формулировку сутры и главную мысль.</p>' +
        "</div>" +
        '<div class="summary__list">' +
          sutras.map(function (sutra) {
            return (
              '<details class="sutra">' +
                '<summary class="sutra__summary">' +
                  '<span class="sutra__num">' + String(sutra.n).padStart(2, "0") + "</span>" +
                  '<span class="sutra__title-wrap">' +
                    '<span class="sutra__title">' + esc(sutra.title) + "</span>" +
                    '<span class="sutra__hint">Формулировка и главная мысль</span>' +
                  "</span>" +
                  '<span class="sutra__toggle" aria-hidden="true"></span>' +
                "</summary>" +
                '<div class="sutra__body">' +
                  '<p class="sutra__text">' + esc(sutra.text) + "</p>" +
                  '<p class="sutra__summary-text">' + esc(sutra.summary) + "</p>" +
                "</div>" +
              "</details>"
            );
          }).join("") +
        "</div>";
    }

    function lectureTitleMarkup() {
      const parts = String(lecture.title).split(". ");
      if (parts.length < 2) return esc(lecture.title);
      return esc(parts[0]) + ". <em>" + esc(parts.slice(1).join(". ")) + "</em>";
    }

    function attributionLine() {
      return ["Лекция " + (lecture.speaker || "курса"), lecture.place, lecture.date].filter(Boolean).join(" · ");
    }

    function renderStart() {
      const attempt = state.attempt;
      const result = state.store.results[lecture.id];
      const content = document.getElementById("start-content");
      if (!content) return;

      const facts = [
        count(totalQuestions, "вопрос", "вопроса", "вопросов"),
        count((lecture.sutras || []).length, "сутра", "сутры", "сутр"),
        lecture.durationLabel
      ].filter(Boolean).map(function (item) {
        return '<li class="test-fact">' + esc(item) + "</li>";
      }).join("");

      let card = "";
      if (attempt) {
        const revealedCount = Object.keys(attempt.revealed).length;
        const bestNote = result
          ? '<span>Лучший результат: ' + percent(result.bestPercent) + "%</span>"
          : "";
        card =
          '<p class="start-card__eyebrow">Попытка сохранена</p>' +
          '<h2 class="start-card__headline">Продолжить тест</h2>' +
          '<p class="start-card__text">Вы остановились на вопросе ' + (attempt.index + 1) + " из " + totalQuestions + ". Ответы сохраняются в этом браузере.</p>" +
          '<div class="start-card__meta">' +
            "<span>Отвечено: " + revealedCount + " из " + totalQuestions + "</span>" +
            bestNote +
          "</div>" +
          '<div class="start-card__actions">' +
            '<button class="btn btn--cream" type="button" data-action="continue">Продолжить тест ' + arrowIcon() + "</button>" +
            '<button class="btn btn--outline" type="button" data-action="restart">Начать заново</button>' +
          "</div>" +
          '<p class="start-card__note">Начать заново — сбросить текущие ответы. Конспект останется доступен ниже.</p>';
      } else if (result) {
        const best = percent(result.bestPercent);
        const lastCorrect = Number(result.correct) || 0;
        const lastTotal = Number(result.total) || totalQuestions;
        const canReview = Boolean(result.lastAnswers);
        card =
          '<p class="start-card__eyebrow">Ваш результат</p>' +
          '<h2 class="start-card__headline">Тест уже выполнен</h2>' +
          '<div class="start-card__stat"><strong>' + best + '</strong><span>% — лучший результат</span></div>' +
          '<p class="start-card__text">Последняя попытка: ' + lastCorrect + " из " + lastTotal + ". Можно повторить тест или открыть разбор ответов.</p>" +
          '<div class="start-card__actions">' +
            '<button class="btn btn--cream" type="button" data-action="restart">Пройти ещё раз ' + arrowIcon() + "</button>" +
            (canReview ? '<button class="btn btn--outline" type="button" data-action="review">Разбор последней попытки</button>' : "") +
          "</div>" +
          '<p class="start-card__note">Ориентир теста — ' + passScore + "%. Это учебный результат: важнее понять, что стоит повторить.</p>";
      } else {
        card =
          '<p class="start-card__eyebrow">Тест</p>' +
          '<h2 class="start-card__headline">Проверить понимание</h2>' +
          '<p class="start-card__text">Один вопрос за раз. После ответа — пояснение и ссылка на соответствующую сутру.</p>' +
          '<div class="start-card__meta">' +
            "<span>" + count(totalQuestions, "вопрос", "вопроса", "вопросов") + "</span>" +
            "<span>Ориентир — " + passScore + "%</span>" +
          "</div>" +
          '<div class="start-card__actions">' +
            '<button class="btn btn--cream" type="button" data-action="start">Начать тест ' + arrowIcon() + "</button>" +
          "</div>" +
          '<p class="start-card__note">Попытка сохраняется в этом браузере. Можно закрыть страницу и вернуться позже.</p>';
      }

      content.innerHTML =
        '<div class="test-intro">' +
          '<div class="test-intro__main">' +
            '<p class="eyebrow"><span class="eyebrow__line" aria-hidden="true"></span> Занятие ' + esc(lecture.number) + " · тест</p>" +
            '<h1 class="test-intro__title" tabindex="-1" data-autofocus>' + lectureTitleMarkup() + "</h1>" +
            '<p class="test-intro__attribution">' + esc(attributionLine()) + "</p>" +
            '<p class="test-intro__lede">' + esc(lecture.description) + "</p>" +
            '<ul class="test-facts">' + facts + "</ul>" +
            '<div class="test-callout"><span aria-hidden="true">✦</span><span><strong>Как устроен тест.</strong> Один вопрос на экране. Выберите ответ, проверьте его и прочитайте пояснение, затем переходите дальше. После завершения останется полный разбор.</span></div>' +
          "</div>" +
          '<aside class="start-card" aria-label="Прохождение теста"><div class="start-card__inner">' + card + "</div></aside>" +
        "</div>";
    }

    function showStart(options) {
      const opts = options || {};
      syncAttemptFromStore();
      renderStart();
      setView("start");
      setTitle("Тест");

      if (opts.summary && summaryElement) {
        const first = summaryElement.querySelector("details");
        if (first) first.open = true;
        window.setTimeout(function () {
          summaryElement.scrollIntoView({
            behavior: opts.instant || REDUCED_MOTION ? "auto" : "smooth",
            block: "start"
          });
          focusElement(document.getElementById("summary-title"));
        }, 30);
      } else {
        scrollToTop(false);
        if (opts.focus) {
          focusElement(document.querySelector("#start-content [data-autofocus]"));
        }
      }
    }

    function startNewAttempt() {
      const now = new Date().toISOString();
      state.attempt = {
        index: 0,
        answers: {},
        revealed: {},
        startedAt: now,
        updatedAt: now
      };
      state.store.attempts[lecture.id] = state.attempt;
      state.reviewAnswers = null;
      state.reviewResult = null;
      saveStore(state.store);
      clearHash();
      renderQuiz();
      setView("quiz");
      setTitle("Вопрос 1 из " + totalQuestions);
      scrollToTop(false);
      focusQuestion();
    }

    function resumeAttempt() {
      syncAttemptFromStore();
      if (!state.attempt) {
        startNewAttempt();
        return;
      }
      clearHash();
      renderQuiz();
      setView("quiz");
      setTitle("Вопрос " + (state.attempt.index + 1) + " из " + totalQuestions);
      scrollToTop(false);
      focusQuestion();
    }

    function focusQuestion() {
      const title = quizElement.querySelector(".question-title");
      focusElement(title);
    }

    function focusResult() {
      focusElement(resultElement.querySelector("[data-autofocus]"));
    }

    function optionIsCorrect(question, optionIndex) {
      return question.correct.indexOf(optionIndex) !== -1;
    }

    function renderQuiz() {
      if (!state.attempt) return;
      const question = currentQuestion();
      if (!question) return;

      const attempt = state.attempt;
      const revealed = Boolean(attempt.revealed[question.id]);
      const selected = Array.isArray(attempt.answers[question.id]) ? attempt.answers[question.id] : [];
      const topic = topicFor(lecture, question.sutra);
      const groups = groupQuestions(lecture);
      const progress = totalQuestions ? Math.round(((attempt.index + 1) / totalQuestions) * 100) : 0;
      const isMultiple = question.type === "multiple";
      const questionCorrect = revealed && isCorrect(question, selected);

      const nav = groups.map(function (group) {
        const groupAnswered = group.questions.filter(function (item) {
          return Boolean(attempt.revealed[item.id]);
        }).length;
        const groupCorrect = group.questions.filter(function (item) {
          return Boolean(attempt.revealed[item.id]) && isCorrect(item, attempt.answers[item.id]);
        }).length;
        const isCurrent = group.questions.some(function (item) { return item.id === question.id; });
        const allCorrect = groupAnswered === group.questions.length && groupCorrect === group.questions.length;
        const partial = groupAnswered > 0 && !allCorrect;
        const classes = ["section-nav__item"];
        if (isCurrent) classes.push("is-current");
        if (allCorrect) classes.push("is-correct");
        if (partial) classes.push("is-partial");
        return (
          '<li class="' + classes.join(" ") + '" title="' + esc(group.topic.full) + '">' +
            '<span class="section-nav__num">' + esc(group.topic.num) + "</span>" +
            '<span class="section-nav__text">' +
              '<span class="section-nav__label">' + esc(group.topic.navTitle) + "</span>" +
              '<span class="section-nav__status">' + groupAnswered + "/" + group.questions.length + "</span>" +
            "</span>" +
          "</li>"
        );
      }).join("");

      const options = question.options.map(function (option, index) {
        const checked = selected.indexOf(index) !== -1;
        const correct = revealed && optionIsCorrect(question, index);
        const wrong = revealed && checked && !correct;
        const classes = ["option"];
        if (checked) classes.push("is-selected");
        if (revealed) classes.push("is-locked");
        if (correct) classes.push("is-correct");
        if (wrong) classes.push("is-wrong");
        const id = "answer-" + question.id + "-" + index;
        return (
          '<label class="' + classes.join(" ") + '" for="' + id + '">' +
            '<input class="option__input" id="' + id + '" type="' + (isMultiple ? "checkbox" : "radio") + '" name="answer" value="' + index + '"' + (checked ? " checked" : "") + (revealed ? " disabled" : "") + ">" +
            '<span class="option__key" aria-hidden="true">' + (LETTERS[index] || index + 1) + "</span>" +
            '<span class="option__text">' + esc(option) + "</span>" +
            '<span class="option__mark" aria-hidden="true"></span>' +
          "</label>"
        );
      }).join("");

      let feedback = "";
      if (revealed) {
        const incompleteMultiple =
          !questionCorrect &&
          isMultiple &&
          selected.length > 0 &&
          selected.every(function (index) { return optionIsCorrect(question, index); });
        feedback =
          '<div class="feedback ' + (questionCorrect ? "feedback--ok" : "feedback--error") + '" role="status">' +
            '<span class="feedback__icon" aria-hidden="true">' + (questionCorrect ? "✓" : "!") + "</span>" +
            '<div class="feedback__body">' +
              '<p class="feedback__title" tabindex="-1">' + (questionCorrect ? "Верно" : incompleteMultiple ? "Ответ неполный" : "Есть неточность") + "</p>" +
              '<p class="feedback__text">' + esc(question.explanation) + "</p>" +
              '<p class="feedback__ref">Источник: ' + esc(topic.full) + "</p>" +
            "</div>" +
          "</div>";
      }

      const isLast = attempt.index >= totalQuestions - 1;
      const action = revealed
        ? '<button class="btn btn--primary" type="button" data-action="next">' + (isLast ? "Показать результат" : "Следующий вопрос") + " " + arrowIcon() + "</button>"
        : '<button class="btn btn--primary" id="check-answer" type="submit" form="answer-form"' + (selected.length ? "" : " disabled") + ">Проверить ответ " + arrowIcon() + "</button>";

      quizElement.innerHTML =
        '<div class="quiz-head">' +
          '<div class="quiz-progress">' +
            '<div class="quiz-progress__label"><span>Вопрос <strong>' + (attempt.index + 1) + "</strong> из " + totalQuestions + "</span><span>" + progress + "%</span></div>" +
            '<div class="quiz-progress__bar" role="progressbar" aria-valuemin="1" aria-valuemax="' + totalQuestions + '" aria-valuenow="' + (attempt.index + 1) + '" aria-label="Текущий вопрос"><span style="width:' + progress + '%"></span></div>' +
          "</div>" +
          '<button class="quiz-exit" type="button" data-action="summary">← К конспекту</button>' +
        "</div>" +
        '<div class="quiz-grid">' +
          '<aside class="quiz-aside" aria-label="Разделы теста">' +
            '<p class="quiz-aside__label">Разделы</p>' +
            '<ol class="section-nav">' + nav + "</ol>" +
          "</aside>" +
          '<section class="question-panel" aria-labelledby="question-title">' +
            '<div class="question-panel__meta">' +
              '<span class="pill pill--topic">' + esc(topic.badge) + "</span>" +
              '<span class="question-panel__topic">' + esc(topic.title) + "</span>" +
            "</div>" +
            '<h1 class="question-title" id="question-title" tabindex="-1">' + esc(question.prompt) + "</h1>" +
            '<p class="question-hint" id="question-hint">' + (isMultiple ? "Выберите все верные ответы." : "Выберите один ответ.") + "</p>" +
            '<form id="answer-form" novalidate>' +
              '<fieldset class="options' + (isMultiple ? " options--multiple" : "") + '">' +
                "<legend class=\"sr-only\">" + esc(question.prompt) + "</legend>" +
                options +
              "</fieldset>" +
            "</form>" +
            feedback +
            '<div class="question-actions">' + action + "</div>" +
          "</section>" +
        "</div>";
    }

    function refreshSelectionUi() {
      const question = currentQuestion();
      const form = document.getElementById("answer-form");
      if (!question || !form) return;
      const selected = Array.isArray(state.attempt.answers[question.id]) ? state.attempt.answers[question.id] : [];
      form.querySelectorAll(".option").forEach(function (label) {
        const input = label.querySelector(".option__input");
        if (input) label.classList.toggle("is-selected", input.checked);
      });
      const checkButton = document.getElementById("check-answer");
      if (checkButton) checkButton.disabled = selected.length === 0;
    }

    function revealAnswer() {
      const question = currentQuestion();
      if (!question || !state.attempt) return;
      if (state.attempt.revealed[question.id]) return;
      const selected = Array.isArray(state.attempt.answers[question.id]) ? state.attempt.answers[question.id] : [];
      if (!selected.length) return;
      state.attempt.revealed[question.id] = true;
      state.attempt.updatedAt = new Date().toISOString();
      state.store.attempts[lecture.id] = state.attempt;
      saveStore(state.store);
      renderQuiz();
      setView("quiz");
      const feedbackTitle = quizElement.querySelector(".feedback__title");
      if (feedbackTitle) {
        focusElement(feedbackTitle);
        window.setTimeout(function () {
          feedbackTitle.scrollIntoView({ block: "nearest", behavior: REDUCED_MOTION ? "auto" : "smooth" });
        }, 20);
      }
    }

    function goNext() {
      const question = currentQuestion();
      if (!question || !state.attempt || !state.attempt.revealed[question.id]) return;
      if (state.attempt.index >= totalQuestions - 1) {
        finishAttempt();
        return;
      }
      state.attempt.index += 1;
      state.attempt.updatedAt = new Date().toISOString();
      state.store.attempts[lecture.id] = state.attempt;
      saveStore(state.store);
      renderQuiz();
      setView("quiz");
      setTitle("Вопрос " + (state.attempt.index + 1) + " из " + totalQuestions);
      scrollToTop(false);
      focusQuestion();
    }

    function finishAttempt() {
      if (!state.attempt) return;
      const answers = {};
      questions.forEach(function (question) {
        const selected = state.attempt.answers[question.id];
        answers[question.id] = Array.isArray(selected) ? selected.slice() : [];
      });
      const total = totalQuestions;
      const correct = questions.reduce(function (sum, question) {
        return sum + (isCorrect(question, answers[question.id]) ? 1 : 0);
      }, 0);
      const score = total ? Math.round((correct / total) * 100) : 0;
      const previous = state.store.results[lecture.id] || {};
      const best = Math.max(percent(previous.bestPercent), score);
      const now = new Date().toISOString();

      state.reviewAnswers = answers;
      state.reviewResult = {
        bestPercent: best,
        lastPercent: score,
        correct: correct,
        total: total,
        attempts: (Number(previous.attempts) || 0) + 1,
        completedAt: now,
        lastAnswers: answers
      };
      state.store.results[lecture.id] = state.reviewResult;
      delete state.store.attempts[lecture.id];
      state.attempt = null;
      saveStore(state.store);
      clearHash();

      renderResult(answers, state.reviewResult);
      setView("result");
      setTitle("Результат");
      scrollToTop(false);
      window.setTimeout(focusResult, 0);
    }

    function showStoredResult() {
      const result = state.store.results[lecture.id];
      if (!result || !result.lastAnswers) {
        showStart({ focus: true });
        return;
      }
      const answers = {};
      questions.forEach(function (question) {
        const selected = result.lastAnswers[question.id];
        answers[question.id] = Array.isArray(selected) ? selected.slice() : [];
      });
      state.reviewAnswers = answers;
      state.reviewResult = result;
      clearHash();
      renderResult(answers, result);
      setView("result");
      setTitle("Результат");
      scrollToTop(false);
      window.setTimeout(focusResult, 0);
    }

    function resultHeadline(score) {
      if (score >= 90) return "Тема <em>освоена</em>";
      if (score >= passScore) return "Цель <em>достигнута</em>";
      if (score >= 50) return "Есть что <em>закрепить</em>";
      return "Стоит вернуться <em>к сутрам</em>";
    }

    function resultIntro(score) {
      if (score >= passScore) {
        return "Вы уверенно разбираетесь в ключевых положениях лекции. В разборе ниже — пояснения к каждому вопросу: к ним можно возвращаться.";
      }
      return "Посмотрите разбор ответов и конспект в восьми сутрах, затем попробуйте снова. Ориентир теста — " + passScore + "%.";
    }

    function renderResult(answers, result) {
      const total = Number(result.total) || totalQuestions;
      const correct = Number(result.correct) || 0;
      const score = total ? Math.round((correct / total) * 100) : 0;
      const best = percent(result.bestPercent);
      const groups = groupQuestions(lecture);

      const topicResults = groups.map(function (group) {
        const groupCorrect = group.questions.filter(function (question) {
          return isCorrect(question, answers[question.id] || []);
        }).length;
        const groupPercent = Math.round((groupCorrect / group.questions.length) * 100);
        const classes = ["topic-result"];
        if (groupCorrect === group.questions.length) classes.push("is-perfect");
        if (groupCorrect === 0) classes.push("is-zero");
        return (
          '<div class="' + classes.join(" ") + '">' +
            '<div class="topic-result__head">' +
              '<span class="topic-result__name">' + esc(group.topic.full) + "</span>" +
              '<span class="topic-result__score">' + groupCorrect + " из " + group.questions.length + "</span>" +
            "</div>" +
            '<div class="topic-bar" aria-hidden="true"><span class="topic-bar__fill" style="width:' + groupPercent + '%"></span></div>' +
          "</div>"
        );
      }).join("");

      const reviewItems = questions.map(function (question, index) {
        const selected = answers[question.id] || [];
        const ok = isCorrect(question, selected);
        const topic = topicFor(lecture, question.sutra);
        const chosenText = selectedText(question, selected);
        const correctText = selectedText(question, question.correct);
        const answerLines = ok
          ? '<p class="answer-line answer-line--correct"><span class="answer-line__label">Ваш ответ:</span><span class="answer-line__value">' + esc(chosenText) + "</span></p>"
          : '<p class="answer-line answer-line--wrong"><span class="answer-line__label">Ваш ответ:</span><span class="answer-line__value">' + esc(chosenText) + "</span></p>" +
            '<p class="answer-line answer-line--correct"><span class="answer-line__label">Верный ответ:</span><span class="answer-line__value">' + esc(correctText) + "</span></p>";
        return (
          '<details class="review-item"' + (ok ? "" : " open") + ">" +
            '<summary class="review-item__summary">' +
              '<span class="review-item__status ' + (ok ? "review-item__status--ok" : "review-item__status--error") + '" aria-hidden="true">' + (ok ? "✓" : "×") + "</span>" +
              '<span class="review-item__content">' +
                '<span class="review-item__num">Вопрос ' + (index + 1) + " · " + esc(topic.full) + "</span>" +
                '<span class="review-item__prompt">' + esc(question.prompt) + "</span>" +
              "</span>" +
              '<span class="review-item__chevron" aria-hidden="true"></span>' +
            "</summary>" +
            '<div class="review-item__body">' +
              answerLines +
              '<p class="review-explanation">' + esc(question.explanation) + "</p>" +
              '<p class="review-ref">Источник: ' + esc(topic.full) + "</p>" +
            "</div>" +
          "</details>"
        );
      }).join("");

      const bestNote = best > score
        ? "Лучший результат: " + best + "%. Текущая попытка: " + score + "%."
        : "Это ваш лучший результат.";

      resultElement.innerHTML =
        '<div class="result-hero">' +
          '<div class="result-hero__content">' +
            '<p class="result-hero__eyebrow">Тест завершён</p>' +
            '<h1 class="result-hero__title" tabindex="-1" data-autofocus>' + resultHeadline(score) + "</h1>" +
            '<p class="result-hero__text">' + esc(resultIntro(score)) + "</p>" +
            '<p class="result-hero__note">' + esc(bestNote) + "</p>" +
            '<div class="result-hero__actions">' +
              '<button class="btn btn--cream" type="button" data-action="restart">Пройти ещё раз ' + arrowIcon() + "</button>" +
              '<button class="btn btn--outline" type="button" data-action="summary">К конспекту</button>' +
            "</div>" +
          "</div>" +
          '<div class="score-dial" style="--score:' + score + '%" role="img" aria-label="Результат: ' + score + ' процентов, ' + correct + ' из ' + total + '">' +
            '<div class="score-dial__inner"><strong>' + score + '</strong><span>%</span><span>' + correct + " из " + total + "</span></div>" +
          "</div>" +
        "</div>" +
        '<div class="result-body">' +
          '<section class="result-section" aria-labelledby="topics-title">' +
            '<div class="result-section__head">' +
              "<div>" +
                '<p class="eyebrow"><span class="eyebrow__line" aria-hidden="true"></span> Результат по темам</p>' +
                '<h2 id="topics-title">Где понимание <em>уверенно</em></h2>' +
              "</div>" +
              '<p>Полоса показывает долю верных ответов внутри каждого раздела. Красный цвет — стоит вернуться к материалу.</p>' +
            "</div>" +
            '<div class="topic-results">' + topicResults + "</div>" +
          "</section>" +
          '<section class="result-section" aria-labelledby="review-title">' +
            '<div class="result-section__head">' +
              "<div>" +
                '<p class="eyebrow"><span class="eyebrow__line" aria-hidden="true"></span> Разбор</p>' +
                '<h2 id="review-title">Каждый вопрос <em>с пояснением</em></h2>' +
              "</div>" +
              '<p>Ошибочные ответы раскрыты. Правильные можно открыть вручную и освежить в памяти основание ответа.</p>' +
            "</div>" +
            '<div class="review-list">' + reviewItems + "</div>" +
          "</section>" +
          '<div class="result-actions">' +
            '<button class="btn btn--primary" type="button" data-action="restart">Пройти ещё раз ' + arrowIcon() + "</button>" +
            '<button class="btn btn--ghost" type="button" data-action="summary">К конспекту</button>' +
            '<a class="btn btn--ghost" href="index.html#lectures">К списку занятий</a>' +
          "</div>" +
        "</div>";
    }

    function handleClick(event) {
      if (!(event.target instanceof Element)) return;
      const trigger = event.target.closest("[data-action]");
      if (!trigger) return;
      const action = trigger.dataset.action;

      if (action === "start" || action === "restart") {
        startNewAttempt();
      } else if (action === "continue") {
        resumeAttempt();
      } else if (action === "next") {
        goNext();
      } else if (action === "summary") {
        showStart({ summary: true, focus: true });
      } else if (action === "review") {
        showStoredResult();
      }
    }

    function handleChange(event) {
      if (!(event.target instanceof HTMLInputElement)) return;
      if (!event.target.closest("#answer-form")) return;
      const question = currentQuestion();
      if (!question || !state.attempt || state.attempt.revealed[question.id]) return;

      if (question.type === "single") {
        state.attempt.answers[question.id] = [Number(event.target.value)];
      } else {
        const chosen = [];
        const form = document.getElementById("answer-form");
        if (form) {
          form.querySelectorAll(".option__input:checked").forEach(function (input) {
            chosen.push(Number(input.value));
          });
        }
        state.attempt.answers[question.id] = chosen;
      }
      state.attempt.updatedAt = new Date().toISOString();
      state.store.attempts[lecture.id] = state.attempt;
      saveStore(state.store);
      refreshSelectionUi();
    }

    function handleSubmit(event) {
      if (!(event.target instanceof HTMLFormElement)) return;
      if (event.target.id !== "answer-form") return;
      event.preventDefault();
      revealAnswer();
    }

    renderSummary();
    main.addEventListener("click", handleClick);
    main.addEventListener("change", handleChange);
    main.addEventListener("submit", handleSubmit);

    showStart({
      focus: false,
      summary: window.location.hash === "#summary",
      instant: true
    });
  }

  function showNotFound() {
    const errorView = document.getElementById("view-error");
    const crumb = document.getElementById("crumb-lecture");
    ["view-start", "view-quiz", "view-result"].forEach(function (id) {
      const element = document.getElementById(id);
      if (element) element.hidden = true;
    });
    if (errorView) errorView.hidden = false;
    if (crumb) crumb.textContent = "Занятие не найдено";
    document.title = "Занятие не найдено · Прабхупада-сандарбха";
    const heading = document.getElementById("error-title");
    if (heading) {
      heading.setAttribute("tabindex", "-1");
      heading.focus({ preventScroll: true });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();

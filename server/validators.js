"use strict";

const crypto = require("crypto");

const DEFAULT_SUBJECTS = ["Physics", "Chemistry", "Mathematics"];
const DEFAULT_SUBJECT_COLORS = {
    Physics: "#f97316",
    Chemistry: "#56b892",
    Mathematics: "#dcb880"
};
const SUBJECT_COLOR_PALETTE = [
    "#f97316", "#fb923c", "#f59e0b", "#fbbf24", "#ea580c",
    "#56b892", "#d89a63", "#dd8590", "#fdba74", "#d97706"
];
const EXAMS = ["JEE Main", "JEE Advanced", "WBJEE", "NEET", "CUET", "BITSAT", "School / Board", "Other"];
const STUDY_GOAL_TYPES = ["chapter", "theory", "questions", "revision", "custom"];
const DASH_CARD_IDS = ["stats", "challenge", "subjects", "activity", "missions", "upcoming", "quote"];
const CHALLENGE_PRESETS = {
    "sprint-3": { id: "sprint-3", title: "3-Day Sprint", days: 3 },
    "week-7": { id: "week-7", title: "7-Day Challenge", days: 7 },
    "kickstart-14": { id: "kickstart-14", title: "14-Day Kickstart", days: 14 },
    "mastery-30": { id: "mastery-30", title: "30-Day Mastery", days: 30 }
};
const REVISION_STEPS = [1, 3, 7, 14, 30, 60];
const MAX_FOCUS_LOG = 500;
const MAX_NOTES = 200;
const MAX_STUDY_GOALS = 300;
const MAX_REVISION = 300;
const MAX_SUBJECTS = 30;
const FOCUS_XP = 20;
const FOCUS_COINS = 5;
const TARGET_XP = 100;
const TARGET_COINS = 50;
const MISSIONS_PER_DAY = 4;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
const SAFE_PHOTO_PATTERN = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

function pad(n) {
    return String(n).padStart(2, "0");
}

function toKey(date) {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function todayKey() {
    return toKey(new Date());
}

function isDateKey(value) {
    if (typeof value !== "string" || !DATE_KEY_PATTERN.test(value)) return false;
    const [y, m, d] = value.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function fromKey(key) {
    const [y, m, d] = String(key).split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d, 12));
}

function addDays(key, days) {
    const dt = fromKey(key);
    dt.setUTCDate(dt.getUTCDate() + days);
    return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

function dayDiff(a, b) {
    const [ay, am, ad] = String(a).split("-").map(Number);
    const [by, bm, bd] = String(b).split("-").map(Number);
    return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
}

function startOfWeek(key) {
    const day = fromKey(key).getUTCDay();
    return addDays(key, -((day + 6) % 7));
}

function isHexColor(value) {
    return typeof value === "string" && HEX_COLOR_PATTERN.test(value);
}

function isValidEmail(value) {
    return typeof value === "string" && value.length <= 254 && EMAIL_PATTERN.test(value);
}

function cleanStr(value, max) {
    return String(value === null || value === undefined ? "" : value).trim().slice(0, max);
}

function cleanName(value) {
    return String(value || "").trim().replace(/\s+/g, " ").slice(0, 30);
}

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

function clampInt(value, fallback, min, max) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return clamp(Math.round(n), min, max);
}

function clampNum(value, fallback, min, max) {
    const n = Number(value);
    if (!Number.isFinite(n)) return fallback;
    return clamp(n, min, max);
}

function newId() {
    return `${Date.now().toString(36)}${crypto.randomBytes(4).toString("hex")}`;
}

function subjectColorFor(name) {
    if (DEFAULT_SUBJECT_COLORS[name]) return DEFAULT_SUBJECT_COLORS[name];
    let hash = 0;
    for (let i = 0; i < String(name).length; i += 1) {
        hash = (hash * 31 + String(name).charCodeAt(i)) % 9973;
    }
    return SUBJECT_COLOR_PALETTE[hash % SUBJECT_COLOR_PALETTE.length];
}

function isSafePhotoDataUrl(value) {
    return typeof value === "string" && value.length < 195000 && SAFE_PHOTO_PATTERN.test(value);
}

function defaultPrefs() {
    return {
        weeklyQuestions: 500,
        weeklyHours: 15,
        sound: true,
        spaced: true,
        reminders: true,
        dashboard: DASH_CARD_IDS.slice(),
        hidden: []
    };
}

function defaultProfile(joinedDate = todayKey()) {
    return {
        subjects: DEFAULT_SUBJECTS.slice(),
        subjectColors: { ...DEFAULT_SUBJECT_COLORS },
        target: 100,
        reward: "30 minutes of guilt-free gaming or entertainment",
        consequence: "No entertainment apps until tomorrow's first 10 questions",
        xp: 0,
        coins: 0,
        badges: [],
        missions: {},
        weeklyMissions: {},
        challenge: null,
        pomodoro: { focus: 25, break: 5, longBreak: 15, longEvery: 4 },
        prefs: defaultPrefs(),
        joinedDate,
        exam: "JEE Main",
        examName: "JEE Main 2027",
        examDate: "2027-01-24",
        displayName: "",
        photo: "",
        studyGoals: [],
        revision: [],
        notes: [],
        focusLog: [],
        notifRead: []
    };
}

function normalizeSubjects(rawSubjects) {
    const input = Array.isArray(rawSubjects) ? rawSubjects : DEFAULT_SUBJECTS;
    const seen = new Set();
    const out = [];
    for (const s of input) {
        const name = cleanStr(s, 24);
        if (!name || seen.has(name.toLowerCase())) continue;
        seen.add(name.toLowerCase());
        out.push(name);
        if (out.length >= MAX_SUBJECTS) break;
    }
    return out.length ? out : DEFAULT_SUBJECTS.slice();
}

function normalizeSubjectColors(rawColors, subjects) {
    const out = {};
    const src = rawColors && typeof rawColors === "object" && !Array.isArray(rawColors) ? rawColors : {};
    for (const s of subjects) {
        const candidate = src[s];
        out[s] = isHexColor(candidate)
            ? candidate.toLowerCase()
            : DEFAULT_SUBJECT_COLORS[s] || subjectColorFor(s);
    }
    return out;
}

function normalizeChallenge(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    const id = cleanStr(raw.id, 30);
    const preset = CHALLENGE_PRESETS[id];
    const title = cleanStr(raw.title, 60) || (preset ? preset.title : "");
    const days = clampInt(raw.days, preset ? preset.days : 7, 1, 365);
    const startDate = isDateKey(raw.startDate) ? raw.startDate : null;
    if (!id || !title || !startDate) return null;
    return { id, title, days, startDate };
}

function normalizeStudyGoals(rawList, subjects) {
    if (!Array.isArray(rawList)) return [];
    const fallbackSubject = subjects[0] || DEFAULT_SUBJECTS[0];
    return rawList.map((g) => {
        if (!g || typeof g !== "object" || Array.isArray(g)) return null;
        const type = STUDY_GOAL_TYPES.includes(g.type) ? g.type : "custom";
        const target = clampInt(g.target, 1, 1, 100000);
        const current = clampInt(g.current, 0, 0, target);
        return {
            id: cleanStr(g.id, 40) || newId(),
            title: cleanStr(g.title, 100) || "Study goal",
            subject: cleanStr(g.subject, 24) || fallbackSubject,
            type,
            target,
            current,
            deadline: isDateKey(g.deadline) ? g.deadline : "",
            done: Boolean(g.done || current >= target),
            createdAt: Number.isFinite(Number(g.createdAt)) ? Number(g.createdAt) : Date.now()
        };
    }).filter(Boolean).slice(0, MAX_STUDY_GOALS);
}

function normalizeRevision(rawList, subjects) {
    if (!Array.isArray(rawList)) return [];
    const fallbackSubject = subjects[0] || DEFAULT_SUBJECTS[0];
    const today = todayKey();
    return rawList.map((r) => {
        if (!r || typeof r !== "object" || Array.isArray(r)) return null;
        return {
            id: cleanStr(r.id, 40) || newId(),
            topic: cleanStr(r.topic, 100) || "Revision topic",
            subject: cleanStr(r.subject, 24) || fallbackSubject,
            due: isDateKey(r.due) ? r.due : today,
            step: clampInt(r.step, 0, 0, REVISION_STEPS.length - 1),
            revisedCount: clampInt(r.revisedCount, 0, 0, 10000),
            lastRevised: isDateKey(r.lastRevised) ? r.lastRevised : "",
            createdAt: Number.isFinite(Number(r.createdAt)) ? Number(r.createdAt) : Date.now()
        };
    }).filter(Boolean).slice(0, MAX_REVISION);
}

function normalizeNotes(rawList, subjects) {
    if (!Array.isArray(rawList)) return [];
    const fallbackSubject = subjects[0] || DEFAULT_SUBJECTS[0];
    return rawList.map((n) => {
        if (!n || typeof n !== "object" || Array.isArray(n)) return null;
        return {
            id: cleanStr(n.id, 40) || newId(),
            title: cleanStr(n.title, 80) || "Untitled note",
            subject: cleanStr(n.subject, 24) || fallbackSubject,
            body: cleanStr(n.body, 4000),
            updatedAt: Number.isFinite(Number(n.updatedAt)) ? Number(n.updatedAt) : Date.now()
        };
    }).filter(Boolean).slice(-MAX_NOTES);
}

function normalizeFocusLog(rawList, subjects) {
    if (!Array.isArray(rawList)) return [];
    const fallbackSubject = subjects[0] || DEFAULT_SUBJECTS[0];
    return rawList.map((f) => {
        if (!f || typeof f !== "object" || Array.isArray(f) || !isDateKey(f.date)) return null;
        const minutes = clampInt(f.minutes, 0, 0, 600);
        if (minutes <= 0) return null;
        return {
            id: cleanStr(f.id, 40) || newId(),
            date: f.date,
            subject: cleanStr(f.subject, 24) || fallbackSubject,
            minutes,
            at: Number.isFinite(Number(f.at)) ? Number(f.at) : 0
        };
    }).filter(Boolean).slice(-MAX_FOCUS_LOG);
}

function normalizePrefs(rawPrefs) {
    const base = defaultPrefs();
    const src = rawPrefs && typeof rawPrefs === "object" && !Array.isArray(rawPrefs) ? rawPrefs : {};
    const wanted = Array.isArray(src.dashboard)
        ? src.dashboard.filter((id) => DASH_CARD_IDS.includes(id))
        : base.dashboard;
    const dashboard = Array.from(new Set([...wanted, ...DASH_CARD_IDS]));
    const hidden = Array.isArray(src.hidden)
        ? Array.from(new Set(src.hidden.filter((id) => DASH_CARD_IDS.includes(id))))
        : [];
    return {
        weeklyQuestions: clampInt(src.weeklyQuestions, base.weeklyQuestions, 1, 100000),
        weeklyHours: clampInt(src.weeklyHours, base.weeklyHours, 1, 500),
        sound: src.sound !== false,
        spaced: src.spaced !== false,
        reminders: src.reminders !== false,
        dashboard,
        hidden
    };
}

function normalizeProfile(raw) {
    const base = defaultProfile();
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;

    const subjects = normalizeSubjects(raw.subjects);
    const subjectColors = normalizeSubjectColors(raw.subjectColors, subjects);
    const pomo = raw.pomodoro && typeof raw.pomodoro === "object" && !Array.isArray(raw.pomodoro) ? raw.pomodoro : {};
    const missions = raw.missions && typeof raw.missions === "object" && !Array.isArray(raw.missions) ? raw.missions : {};
    const weeklyMissions = raw.weeklyMissions && typeof raw.weeklyMissions === "object" && !Array.isArray(raw.weeklyMissions) ? raw.weeklyMissions : {};

    return {
        subjects,
        subjectColors,
        target: clampInt(raw.target, base.target, 1, 1000),
        reward: cleanStr(raw.reward, 300) || base.reward,
        consequence: cleanStr(raw.consequence, 300) || base.consequence,
        xp: clampInt(raw.xp, 0, 0, 1e9),
        coins: clampInt(raw.coins, 0, 0, 1e9),
        badges: Array.isArray(raw.badges) ? Array.from(new Set(raw.badges.filter((b) => typeof b === "string" && b.length <= 40))) : [],
        missions,
        weeklyMissions,
        challenge: normalizeChallenge(raw.challenge),
        pomodoro: {
            focus: clampInt(pomo.focus, base.pomodoro.focus, 1, 180),
            break: clampInt(pomo.break, base.pomodoro.break, 1, 60),
            longBreak: clampInt(pomo.longBreak, base.pomodoro.longBreak, 1, 90),
            longEvery: clampInt(pomo.longEvery, base.pomodoro.longEvery, 1, 12)
        },
        prefs: normalizePrefs(raw.prefs),
        joinedDate: isDateKey(raw.joinedDate) ? raw.joinedDate : base.joinedDate,
        exam: EXAMS.includes(raw.exam) ? raw.exam : base.exam,
        examName: cleanStr(raw.examName, 40) || base.examName,
        examDate: isDateKey(raw.examDate) ? raw.examDate : base.examDate,
        displayName: cleanName(raw.displayName),
        photo: isSafePhotoDataUrl(raw.photo) ? raw.photo : "",
        studyGoals: normalizeStudyGoals(raw.studyGoals, subjects),
        revision: normalizeRevision(raw.revision, subjects),
        notes: normalizeNotes(raw.notes, subjects),
        focusLog: normalizeFocusLog(raw.focusLog, subjects),
        notifRead: Array.isArray(raw.notifRead)
            ? Array.from(new Set(raw.notifRead.filter((n) => typeof n === "string" && n.length <= 100))).slice(-100)
            : []
    };
}

function normalizeDay(docId, raw, subjects) {
    const src = raw && typeof raw === "object" ? raw : {};
    const date = isDateKey(src.date) ? src.date : isDateKey(docId) ? docId : null;
    if (!date) return null;

    const cleanSubjects = {};
    for (const s of subjects) cleanSubjects[s] = 0;
    if (src.subjects && typeof src.subjects === "object" && !Array.isArray(src.subjects)) {
        for (const [key, val] of Object.entries(src.subjects)) {
            const name = cleanStr(key, 24);
            if (!name) continue;
            cleanSubjects[name] = clampInt(val, 0, 0, 10000);
        }
    }

    const sum = Object.values(cleanSubjects).reduce((acc, n) => acc + n, 0);
    return {
        date,
        total: sum,
        subjects: cleanSubjects,
        completed: Boolean(src.completed),
        pomodoros: clampInt(src.pomodoros, 0, 0, 1000),
        updatedAt: timestampToMs(src.updatedAt)
    };
}

function timestampToMs(value) {
    if (!value) return 0;
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value.toMillis === "function") return value.toMillis();
    if (typeof value.toDate === "function") return value.toDate().getTime();
    return 0;
}

function serializeGoal(id, raw) {
    const src = raw && typeof raw === "object" ? raw : {};
    const dateStr = typeof src.date === "string" && isDateKey(src.date)
        ? src.date
        : src.date && typeof src.date.toDate === "function"
            ? toKey(src.date.toDate())
            : todayKey();
    return {
        id,
        userId: src.userId || "",
        subject: cleanStr(src.subject, 40),
        topic: cleanStr(src.topic, 200),
        target: cleanStr(src.target, 200),
        time: clampNum(src.time ?? src.timeSpent, 0, 0, 24),
        date: dateStr,
        completed: Boolean(src.completed),
        createdAt: timestampToMs(src.createdAt),
        updatedAt: timestampToMs(src.updatedAt)
    };
}

function validateGoalCreate(body) {
    if (!body || typeof body !== "object") return { error: "Invalid goal payload." };
    const subject = cleanStr(body.subject, 40);
    const topic = cleanStr(body.topic, 200);
    const target = cleanStr(body.target, 200);
    const time = Number(body.time);
    const date = isDateKey(body.date) ? body.date : todayKey();

    if (!subject || !topic || !target) {
        return { error: "Fill in subject, topic, and target." };
    }
    if (!Number.isFinite(time) || time <= 0 || time > 24) {
        return { error: "Enter a planned time between 0.01 and 24 hours." };
    }
    return { value: { subject, topic, target, time, date } };
}

function validateGoalUpdate(body) {
    if (!body || typeof body !== "object") return { error: "Invalid goal update." };
    const patch = {};

    if ("subject" in body) {
        const subject = cleanStr(body.subject, 40);
        if (!subject) return { error: "Subject cannot be empty." };
        patch.subject = subject;
    }
    if ("topic" in body) {
        const topic = cleanStr(body.topic, 200);
        if (!topic) return { error: "Topic cannot be empty." };
        patch.topic = topic;
    }
    if ("target" in body) {
        const target = cleanStr(body.target, 200);
        if (!target) return { error: "Target cannot be empty." };
        patch.target = target;
    }
    if ("time" in body) {
        const time = Number(body.time);
        if (!Number.isFinite(time) || time <= 0 || time > 24) {
            return { error: "Enter a planned time between 0.01 and 24 hours." };
        }
        patch.time = time;
    }
    if ("date" in body) {
        if (!isDateKey(body.date)) return { error: "Enter a valid date (YYYY-MM-DD)." };
        patch.date = body.date;
    }
    if ("completed" in body) {
        patch.completed = Boolean(body.completed);
    }

    if (Object.keys(patch).length === 0) {
        return { error: "No valid fields to update." };
    }
    return { value: patch };
}

// Client-editable profile fields only. Server owns xp, coins, badges, focusLog, missions, weeklyMissions.
function validateProfilePatch(body, currentProfile) {
    if (!body || typeof body !== "object" || Array.isArray(body)) {
        return { error: "Invalid profile update." };
    }

    const patch = {};
    const nextSubjects = "subjects" in body
        ? normalizeSubjects(body.subjects)
        : currentProfile.subjects;

    if ("subjects" in body) {
        patch.subjects = nextSubjects;
        patch.subjectColors = normalizeSubjectColors(
            "subjectColors" in body ? body.subjectColors : currentProfile.subjectColors,
            nextSubjects
        );
    } else if ("subjectColors" in body) {
        patch.subjectColors = normalizeSubjectColors(body.subjectColors, nextSubjects);
    }

    if ("target" in body) patch.target = clampInt(body.target, currentProfile.target, 1, 1000);
    if ("reward" in body) patch.reward = cleanStr(body.reward, 300) || defaultProfile().reward;
    if ("consequence" in body) patch.consequence = cleanStr(body.consequence, 300) || defaultProfile().consequence;

    if ("pomodoro" in body && body.pomodoro && typeof body.pomodoro === "object") {
        const p = body.pomodoro;
        patch.pomodoro = {
            focus: clampInt(p.focus, currentProfile.pomodoro.focus, 1, 180),
            break: clampInt(p.break, currentProfile.pomodoro.break, 1, 60),
            longBreak: clampInt(p.longBreak, currentProfile.pomodoro.longBreak, 1, 90),
            longEvery: clampInt(p.longEvery, currentProfile.pomodoro.longEvery, 1, 12)
        };
    }

    if ("prefs" in body && body.prefs && typeof body.prefs === "object") {
        patch.prefs = normalizePrefs({ ...currentProfile.prefs, ...body.prefs });
    }

    if ("exam" in body && EXAMS.includes(body.exam)) patch.exam = body.exam;
    if ("examName" in body) patch.examName = cleanStr(body.examName, 40) || (patch.exam || currentProfile.exam);
    if ("examDate" in body && isDateKey(body.examDate)) patch.examDate = body.examDate;

    if ("displayName" in body) {
        const name = cleanName(body.displayName);
        if (name && name.length < 2) return { error: "Name must be between 2 and 30 characters." };
        patch.displayName = name;
    }

    if ("photo" in body) {
        if (body.photo === "") {
            patch.photo = "";
        } else if (isSafePhotoDataUrl(body.photo)) {
            patch.photo = body.photo;
        } else {
            return { error: "Only JPEG, PNG, or WebP photos under 190 KB are allowed." };
        }
    }

    if ("challenge" in body) {
        if (body.challenge === null) {
            patch.challenge = null;
        } else {
            const preset = body.challenge && CHALLENGE_PRESETS[body.challenge.id];
            if (!preset) return { error: "Invalid challenge preset." };
            patch.challenge = {
                id: preset.id,
                title: preset.title,
                days: preset.days,
                startDate: isDateKey(body.challenge.startDate) ? body.challenge.startDate : todayKey()
            };
        }
    }

    if ("studyGoals" in body) patch.studyGoals = normalizeStudyGoals(body.studyGoals, nextSubjects);
    if ("revision" in body) patch.revision = normalizeRevision(body.revision, nextSubjects);
    if ("notes" in body) patch.notes = normalizeNotes(body.notes, nextSubjects);
    if ("notifRead" in body && Array.isArray(body.notifRead)) {
        patch.notifRead = Array.from(new Set(body.notifRead.filter((n) => typeof n === "string" && n.length <= 100))).slice(-100);
    }

    if (Object.keys(patch).length === 0) {
        return { error: "No valid profile fields to update." };
    }
    return { value: patch };
}

function missionPool(subjects) {
    const pool = [];
    for (const s of subjects) {
        for (const [target, xp, coins] of [[5, 20, 10], [10, 30, 15], [15, 40, 20], [20, 50, 25], [25, 60, 30]]) {
            pool.push({ title: `Solve ${target} ${s} questions`, type: "subject", subject: s, target, xp, coins });
        }
    }
    for (const [target, xp, coins] of [[25, 30, 15], [40, 50, 25], [50, 60, 30], [60, 70, 35], [80, 90, 45], [100, 110, 55]]) {
        pool.push({ title: `Solve ${target} questions in total`, type: "total", target, xp, coins });
    }
    for (const [target, xp, coins] of [[1, 40, 20], [2, 60, 30], [3, 80, 40], [4, 100, 50], [5, 120, 60]]) {
        pool.push({ title: `Finish ${target} Pomodoro focus session${target === 1 ? "" : "s"}`, type: "pomodoro", target, xp, coins });
    }
    return pool;
}

function missionsForDate(date, subjects) {
    const pool = missionPool(subjects);
    const dayNum = Math.floor(Date.parse(`${date}T00:00:00Z`) / 86400000);
    const start = (((dayNum * 5) % pool.length) + pool.length) % pool.length;
    const picked = [];
    const used = new Set();
    for (let offset = 0; picked.length < MISSIONS_PER_DAY && offset < pool.length; offset += 1) {
        const index = (start + offset * 3) % pool.length;
        if (used.has(index)) continue;
        used.add(index);
        picked.push({ ...pool[index], id: `${date}-${index}`, claimed: false });
    }
    return picked;
}

function weeklyMissionsFor(start) {
    return [
        { id: `${start}-wt`, title: "Solve 200 questions this week", type: "total", target: 200, xp: 120, coins: 60, claimed: false },
        { id: `${start}-wd`, title: "Hit your daily target on 5 days", type: "days", target: 5, xp: 150, coins: 70, claimed: false },
        { id: `${start}-wp`, title: "Finish 6 focus sessions", type: "pomodoro", target: 6, xp: 100, coins: 50, claimed: false }
    ];
}

function missionProgress(mission, log) {
    if (mission.type === "subject") return mission.subject ? ((log.subjects && log.subjects[mission.subject]) || 0) : 0;
    if (mission.type === "pomodoro") return log.pomodoros || 0;
    return log.total || 0;
}

function calcStreak(history, today) {
    const done = new Set(history.filter((h) => h.completed).map((h) => h.date));
    let n = 0;
    let cur = done.has(today) ? today : addDays(today, -1);
    while (done.has(cur)) {
        n += 1;
        cur = addDays(cur, -1);
    }
    return n;
}

function longestStreak(history) {
    const days = [...new Set(history.filter((h) => h.completed).map((h) => h.date))].sort();
    let best = 0;
    let run = 0;
    let prev = "";
    for (const d of days) {
        run = prev && dayDiff(prev, d) === 1 ? run + 1 : 1;
        if (run > best) best = run;
        prev = d;
    }
    return best;
}

function hasPerfectWeek(history, today) {
    const done = new Set(history.filter((h) => h.completed).map((h) => h.date));
    const thisWeekStart = startOfWeek(today);
    const weeks = new Set();
    done.forEach((d) => weeks.add(startOfWeek(d)));
    for (const w of weeks) {
        if (w > thisWeekStart) continue;
        let all = true;
        for (let i = 0; i < 7; i += 1) {
            if (!done.has(addDays(w, i))) { all = false; break; }
        }
        if (all) return true;
    }
    return false;
}

function computeEarnedBadges(history, focusLog, today) {
    const totalQuestions = history.reduce((sum, h) => sum + (h.total || 0), 0);
    const targetsReached = history.filter((h) => h.completed).length;
    const focusMinutes = (focusLog || []).reduce((sum, s) => sum + (s.minutes || 0), 0);
    const focusSessions = (focusLog || []).length;
    const streak = calcStreak(history, today);
    const longest = longestStreak(history);
    const perfectWeek = hasPerfectWeek(history, today);

    const out = [];
    if (targetsReached >= 1) out.push("first-target");
    if (totalQuestions >= 100) out.push("first-100");
    if (streak >= 3 || longest >= 3) out.push("streak-3");
    if (streak >= 7 || longest >= 7) out.push("streak-7");
    if (streak >= 30 || longest >= 30) out.push("streak-30");
    if (totalQuestions >= 1000) out.push("total-1000");
    if (focusMinutes >= 3000) out.push("hours-50");
    if (perfectWeek) out.push("perfect-week");
    if (focusSessions >= 25) out.push("focus-25");
    return out;
}

module.exports = {
    DEFAULT_SUBJECTS,
    MAX_FOCUS_LOG,
    FOCUS_XP,
    FOCUS_COINS,
    TARGET_XP,
    TARGET_COINS,
    MISSIONS_PER_DAY,
    todayKey,
    addDays,
    startOfWeek,
    isDateKey,
    isValidEmail,
    cleanStr,
    cleanName,
    clampInt,
    newId,
    defaultProfile,
    normalizeProfile,
    normalizeDay,
    serializeGoal,
    validateGoalCreate,
    validateGoalUpdate,
    validateProfilePatch,
    missionsForDate,
    weeklyMissionsFor,
    missionProgress,
    computeEarnedBadges
};

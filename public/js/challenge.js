// PreTrack workspace: study plan, focus timer, revision, notes, goals, analytics, profile.
// All auth and data operations run through our server (/api/*) with zero browser Firebase keys.
(function () {
    "use strict";

    /* ---------- Constants ---------- */
    const DEFAULT_SUBJECTS = ["Physics", "Chemistry", "Mathematics"];
    const DEFAULT_SUBJECT_COLORS = { Physics: "#f97316", Chemistry: "#56b892", Mathematics: "#dcb880" };
    const SUBJECT_COLOR_PALETTE = ["#f97316", "#fb923c", "#f59e0b", "#fbbf24", "#ea580c", "#56b892", "#d89a63", "#dd8590", "#fdba74", "#d97706"];
    let SUBJECTS = [...DEFAULT_SUBJECTS];
    let SUBJECT_COLORS = { ...DEFAULT_SUBJECT_COLORS };
    function subjectShort(name) { return String(name || "").slice(0, 3); }
    function subjectColorFor(name) {
        if (DEFAULT_SUBJECT_COLORS[name]) return DEFAULT_SUBJECT_COLORS[name];
        let hash = 0;
        for (let i = 0; i < String(name).length; i += 1) hash = (hash * 31 + String(name).charCodeAt(i)) % 9973;
        return SUBJECT_COLOR_PALETTE[hash % SUBJECT_COLOR_PALETTE.length];
    }
    const FOCUS_XP = 20;
    const FOCUS_COINS = 5;
    const TARGET_XP = 100;
    const TARGET_COINS = 50;
    const MISSIONS_PER_DAY = 4;
    const QUICK_AMOUNTS = [1, 5, 10, 20];
    const POMO_RADIUS = (172 - 12) / 2;
    const POMO_CIRCUMFERENCE = 2 * Math.PI * POMO_RADIUS;
    const EXAMS = ["JEE Main", "JEE Advanced", "WBJEE", "NEET", "CUET", "BITSAT", "School / Board", "Other"];
    const STUDY_GOAL_TYPES = {
        chapter: "Chapter progress",
        theory: "Theory completion",
        questions: "Question solving",
        revision: "Revision",
        custom: "Custom goal"
    };
    const REVISION_STEPS = [1, 3, 7, 14, 30, 60];
    const MAX_FOCUS_LOG = 500;
    const MAX_NOTES = 200;

    const VIEW_MOUNTS = {
        home: "chHomeMount",
        study: "chStudyMount",
        goals: "chGoalsMount",
        analytics: "chAnalyticsMount",
        profile: "chProfileMount"
    };
    const VIEWS = Object.keys(VIEW_MOUNTS);
    const TAB_TITLES = {
        home: "Home",
        study: "Study Plan",
        goals: "Goals",
        analytics: "Analytics",
        profile: "Profile"
    };
    const STUDY_TABS = ["plan", "timer", "revision", "notes"];
    const DASH_CARDS = [
        { id: "stats", label: "Stat strip", col: "full" },
        { id: "challenge", label: "100 Questions Challenge", col: "main" },
        { id: "subjects", label: "Subject-wise progress", col: "main" },
        { id: "activity", label: "Recent activity", col: "main" },
        { id: "missions", label: "Daily missions", col: "side" },
        { id: "upcoming", label: "Upcoming tasks and revision", col: "side" },
        { id: "quote", label: "Daily motivation", col: "side" }
    ];
    const NOTIF_ICONS = {
        exam: "fa-graduation-cap",
        mission: "fa-gift",
        target: "fa-circle-check",
        streak: "fa-fire",
        missed: "fa-triangle-exclamation",
        badge: "fa-award",
        revision: "fa-rotate"
    };

    /* ---------- Dates (all local, ISO keys "YYYY-MM-DD") ---------- */
    const pad = (n) => String(n).padStart(2, "0");
    const toKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const todayKey = () => toKey(new Date());
    const fromKey = (key) => {
        const [y, m, d] = String(key).split("-").map(Number);
        return new Date(y, m - 1, d, 12);
    };
    const addDays = (key, n) => {
        const d = fromKey(key);
        d.setDate(d.getDate() + n);
        return toKey(d);
    };
    const dayDiff = (a, b) => {
        const [ay, am, ad] = String(a).split("-").map(Number);
        const [by, bm, bd] = String(b).split("-").map(Number);
        return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
    };
    const startOfWeek = (key) => {
        const day = fromKey(key).getDay();
        return addDays(key, -((day + 6) % 7));
    };
    const isDateKey = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
    const isHexColor = (v) => typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);
    const SAFE_PHOTO_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
    const shortDate = (key) => fromKey(key).toLocaleDateString(undefined, { month: "short", day: "numeric" });
    const longDate = (key) => fromKey(key).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
    const rangeLabel = (start, end) => `${shortDate(start)} – ${shortDate(end)}`;
    const weekdayShort = (key) => fromKey(key).toLocaleDateString(undefined, { weekday: "short" });

    /* ---------- Small helpers ---------- */
    function esc(value) {
        return String(value === null || value === undefined ? "" : value)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }
    function byId(id) { return document.getElementById(id); }
    function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
    function formatClock(seconds) {
        const total = Math.max(0, Math.round(seconds));
        return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
    }
    function cleanName(value) { return String(value || "").trim().replace(/\s+/g, " ").slice(0, 30); }
    function cleanText(value, max) { return String(value === null || value === undefined ? "" : value).trim().slice(0, max || 200); }
    function newId() { return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`; }
    function num(value, fallback, lo, hi) {
        const n = Number(value);
        if (!Number.isFinite(n)) return fallback;
        return clamp(n, lo === undefined ? -1e9 : lo, hi === undefined ? 1e9 : hi);
    }
    function fmtNum(n) { return Number(n || 0).toLocaleString(); }
    function fmtHours(hours) {
        const h = Math.max(0, Number(hours) || 0);
        return h >= 10 ? String(Math.round(h * 10) / 10) : String(Math.round(h * 10) / 10);
    }
    function fmtMinutes(mins) {
        const m = Math.max(0, Math.round(Number(mins) || 0));
        if (m < 60) return `${m}m`;
        return `${Math.floor(m / 60)}h ${m % 60}m`;
    }

    /* ---------- Defaults ---------- */
    const emptyLog = (date, subjects = SUBJECTS) => {
        const subs = {};
        for (const s of subjects) subs[s] = 0;
        return { date, total: 0, subjects: subs, completed: false, pomodoros: 0 };
    };

    const defaultDashboard = () => DASH_CARDS.map((c) => c.id);

    const defaultPrefs = () => ({
        weeklyQuestions: 500,
        weeklyHours: 15,
        sound: true,
        spaced: true,
        reminders: true,
        dashboard: defaultDashboard(),
        hidden: []
    });

    const defaultProfile = () => ({
        subjects: [...DEFAULT_SUBJECTS],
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
        joinedDate: todayKey(),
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
    });

    function normalizeProfile(raw) {
        const base = defaultProfile();
        if (!raw || typeof raw !== "object") return base;

        const subjects = Array.isArray(raw.subjects)
            ? [...new Set(raw.subjects.map((s) => cleanText(s, 24)).filter(Boolean))]
            : [...DEFAULT_SUBJECTS];
        const safeSubjects = subjects.length ? subjects : [...DEFAULT_SUBJECTS];
        const rawColors = raw.subjectColors && typeof raw.subjectColors === "object" && !Array.isArray(raw.subjectColors)
            ? raw.subjectColors
            : {};
        const subjectColors = { ...DEFAULT_SUBJECT_COLORS };
        for (const [key, val] of Object.entries(rawColors)) {
            if (isHexColor(val)) subjectColors[key] = val.toLowerCase();
        }
        for (const s of safeSubjects) if (!isHexColor(subjectColors[s])) subjectColors[s] = subjectColorFor(s);

        const pomo = raw.pomodoro && typeof raw.pomodoro === "object" ? raw.pomodoro : {};
        const prefsRaw = raw.prefs && typeof raw.prefs === "object" ? raw.prefs : {};
        const allCardIds = defaultDashboard();
        const wanted = Array.isArray(prefsRaw.dashboard) ? prefsRaw.dashboard.filter((id) => allCardIds.includes(id)) : allCardIds;
        const order = Array.from(new Set([...wanted, ...allCardIds]));
        const hidden = Array.isArray(prefsRaw.hidden) ? prefsRaw.hidden.filter((id) => allCardIds.includes(id)) : [];

        const studyGoals = (Array.isArray(raw.studyGoals) ? raw.studyGoals : []).map((g) => {
            if (!g || typeof g !== "object") return null;
            const type = STUDY_GOAL_TYPES[g.type] ? g.type : "custom";
            const target = Math.max(1, Math.round(num(g.target, 1, 1, 100000)));
            return {
                id: cleanText(g.id, 40) || newId(),
                title: cleanText(g.title, 100) || "Study goal",
                subject: cleanText(g.subject, 24) || safeSubjects[0],
                type,
                target,
                current: clamp(Math.round(num(g.current, 0, 0, 100000)), 0, target),
                deadline: isDateKey(g.deadline) ? g.deadline : "",
                done: Boolean(g.done),
                createdAt: Number(g.createdAt) || Date.now()
            };
        }).filter(Boolean).slice(0, 300);

        const revision = (Array.isArray(raw.revision) ? raw.revision : []).map((r) => {
            if (!r || typeof r !== "object") return null;
            return {
                id: cleanText(r.id, 40) || newId(),
                topic: cleanText(r.topic, 100) || "Revision topic",
                subject: cleanText(r.subject, 24) || safeSubjects[0],
                due: isDateKey(r.due) ? r.due : todayKey(),
                step: clamp(Math.round(num(r.step, 0, 0, REVISION_STEPS.length - 1)), 0, REVISION_STEPS.length - 1),
                revisedCount: Math.max(0, Math.round(num(r.revisedCount, 0, 0, 10000))),
                lastRevised: isDateKey(r.lastRevised) ? r.lastRevised : "",
                createdAt: Number(r.createdAt) || Date.now()
            };
        }).filter(Boolean).slice(0, 300);

        const notes = (Array.isArray(raw.notes) ? raw.notes : []).map((n) => {
            if (!n || typeof n !== "object") return null;
            return {
                id: cleanText(n.id, 40) || newId(),
                title: cleanText(n.title, 80) || "Untitled note",
                subject: cleanText(n.subject, 24) || safeSubjects[0],
                body: cleanText(n.body, 4000),
                updatedAt: Number(n.updatedAt) || Date.now()
            };
        }).filter(Boolean).slice(-MAX_NOTES);

        const focusLog = (Array.isArray(raw.focusLog) ? raw.focusLog : []).map((f) => {
            if (!f || typeof f !== "object" || !isDateKey(f.date)) return null;
            const minutes = Math.round(num(f.minutes, 0, 0, 600));
            if (minutes <= 0) return null;
            return {
                id: cleanText(f.id, 40) || newId(),
                date: f.date,
                subject: cleanText(f.subject, 24) || safeSubjects[0],
                minutes,
                at: Number(f.at) || 0
            };
        }).filter(Boolean).slice(-MAX_FOCUS_LOG);

        const weeklyMissions = raw.weeklyMissions && typeof raw.weeklyMissions === "object" ? raw.weeklyMissions : {};

        const rawChallenge = raw.challenge && typeof raw.challenge === "object" && !Array.isArray(raw.challenge)
            ? raw.challenge
            : null;
        const challenge = rawChallenge && isDateKey(rawChallenge.startDate) && cleanText(rawChallenge.id, 30) && cleanText(rawChallenge.title, 60)
            ? {
                id: cleanText(rawChallenge.id, 30),
                title: cleanText(rawChallenge.title, 60),
                days: clamp(Math.round(num(rawChallenge.days, 7, 1, 365)), 1, 365),
                startDate: rawChallenge.startDate
            }
            : null;

        return {
            subjects: safeSubjects,
            subjectColors,
            target: Math.max(1, Math.round(num(raw.target, base.target, 1, 1000))),
            reward: cleanText(raw.reward, 300) || base.reward,
            consequence: cleanText(raw.consequence, 300) || base.consequence,
            xp: Math.max(0, Math.round(num(raw.xp, 0, 0, 1e9))),
            coins: Math.max(0, Math.round(num(raw.coins, 0, 0, 1e9))),
            badges: Array.isArray(raw.badges) ? raw.badges.filter((b) => typeof b === "string" && b.length <= 40) : [],
            missions: raw.missions && typeof raw.missions === "object" && !Array.isArray(raw.missions) ? raw.missions : {},
            weeklyMissions,
            challenge,
            pomodoro: {
                focus: Math.round(num(pomo.focus, base.pomodoro.focus, 1, 180)),
                break: Math.round(num(pomo.break, base.pomodoro.break, 1, 60)),
                longBreak: Math.round(num(pomo.longBreak, base.pomodoro.longBreak, 1, 90)),
                longEvery: Math.round(num(pomo.longEvery, base.pomodoro.longEvery, 1, 12))
            },
            prefs: {
                weeklyQuestions: Math.round(num(prefsRaw.weeklyQuestions, base.prefs.weeklyQuestions, 1, 100000)),
                weeklyHours: Math.round(num(prefsRaw.weeklyHours, base.prefs.weeklyHours, 1, 500)),
                sound: prefsRaw.sound !== false,
                spaced: prefsRaw.spaced !== false,
                reminders: prefsRaw.reminders !== false,
                dashboard: order,
                hidden
            },
            joinedDate: isDateKey(raw.joinedDate) ? raw.joinedDate : base.joinedDate,
            exam: EXAMS.includes(raw.exam) ? raw.exam : base.exam,
            examName: typeof raw.examName === "string" && raw.examName.trim()
                ? raw.examName.trim().slice(0, 40) : base.examName,
            examDate: isDateKey(raw.examDate) ? raw.examDate : base.examDate,
            displayName: cleanName(raw.displayName),
            photo: typeof raw.photo === "string" && raw.photo.length < 195000 && SAFE_PHOTO_RE.test(raw.photo) ? raw.photo : "",
            studyGoals,
            revision,
            notes,
            focusLog,
            notifRead: Array.isArray(raw.notifRead)
                ? raw.notifRead.filter((n) => typeof n === "string" && n.length <= 100).slice(-100) : []
        };
    }

    function syncSubjects() {
        const p = state.profile || defaultProfile();
        const list = Array.isArray(p.subjects) && p.subjects.length ? p.subjects : DEFAULT_SUBJECTS;
        const seen = new Set();
        const unique = [];
        for (const s of list) {
            const name = String(s || "").trim();
            if (!name || seen.has(name.toLowerCase())) continue;
            seen.add(name.toLowerCase());
            unique.push(name);
        }
        SUBJECTS = unique.length ? unique : [...DEFAULT_SUBJECTS];
        SUBJECT_COLORS = {};
        const colors = (p && p.subjectColors) || {};
        for (const s of SUBJECTS) SUBJECT_COLORS[s] = colors[s] || DEFAULT_SUBJECT_COLORS[s] || subjectColorFor(s);
        if (!SUBJECTS.includes(state.activeSubject)) state.activeSubject = SUBJECTS[0] || "Physics";
        if (state.timer && state.timer.subject && !SUBJECTS.includes(state.timer.subject)) state.timer.subject = state.activeSubject;
        ensureLogSubjects();
    }

    function ensureLogSubjects() {
        if (!state.log) state.log = emptyLog(todayKey());
        if (!state.log.subjects || typeof state.log.subjects !== "object") state.log.subjects = {};
        for (const s of SUBJECTS) if (!(s in state.log.subjects)) state.log.subjects[s] = 0;
    }

    // The day can change while the tab stays open. Always use today's log, never yesterday's.
    function currentLog() {
        const today = todayKey();
        if (!state.log || state.log.date !== today) {
            const row = state.history.find((h) => h.date === today);
            state.log = row ? { ...row } : emptyLog(today);
            ensureLogSubjects();
            if (!state.selectedDay || state.selectedDay < today) state.selectedDay = today;
            if (!state.heatMonth || state.heatMonth < today.slice(0, 7)) state.heatMonth = today.slice(0, 7);
            if (state.user && state.profileReady) ensureMissions();
        }
        return state.log;
    }

    function subjectNameValid(name) {
        const n = String(name || "").trim();
        if (!n || n.length > 24) return false;
        return !SUBJECTS.some((s) => s.toLowerCase() === n.toLowerCase());
    }

    async function addSubject() {
        if (!state.user) return;
        const raw = window.prompt("New subject name (for example Biology or English):");
        const name = raw ? cleanText(raw, 24) : "";
        if (!name) return;
        if (!subjectNameValid(name)) { toast("That subject already exists or is not valid."); return; }
        const nextSubjects = [...SUBJECTS, name];
        const nextColors = { ...SUBJECT_COLORS, [name]: subjectColorFor(name) };
        state.profile = { ...state.profile, subjects: nextSubjects, subjectColors: nextColors };
        syncSubjects();
        state.settingsRendered = false;
        refreshAll();
        await patchProfile({ subjects: nextSubjects, subjectColors: nextColors });
    }

    async function removeSubject(name) {
        if (!state.user) return;
        if (SUBJECTS.length <= 1) { toast("Keep at least one subject."); return; }
        if (!SUBJECTS.includes(name)) return;
        if (!window.confirm(`Remove "${name}"? Old counts stay in history, but it will not be tracked anymore.`)) return;
        const nextSubjects = SUBJECTS.filter((s) => s !== name);
        const nextColors = { ...SUBJECT_COLORS };
        delete nextColors[name];
        if (state.activeSubject === name) state.activeSubject = nextSubjects[0];
        state.profile = { ...state.profile, subjects: nextSubjects, subjectColors: nextColors };
        syncSubjects();
        state.settingsRendered = false;
        refreshAll();
        await patchProfile({ subjects: nextSubjects, subjectColors: nextColors });
    }

    /* ---------- Streak, levels, rewards ---------- */
    function calcStreak(history, today = todayKey()) {
        const done = new Set(history.filter((h) => h.completed).map((h) => h.date));
        let n = 0;
        let cur = today;
        if (!done.has(today)) cur = addDays(today, -1);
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

    const LEVEL_TITLES = ["Beginner", "Starter", "Builder", "Consistent", "Focused", "Achiever", "Scholar", "Master", "Legend"];

    function xpForLevel(level) {
        const n = Math.max(1, level) - 1;
        return 100 * n * (n + 1) / 2;
    }

    function levelInfo(xp) {
        let level = 1;
        while (xpForLevel(level + 1) <= xp) level += 1;
        const current = xpForLevel(level);
        const next = xpForLevel(level + 1);
        return {
            level,
            title: LEVEL_TITLES[Math.min(level - 1, LEVEL_TITLES.length - 1)],
            current,
            next,
            toNext: next - xp,
            progress: Math.max(0, Math.min(100, Math.round(((xp - current) / (next - current)) * 100)))
        };
    }

    function gainRewards(base, xp, coins) {
        const before = levelInfo(base.xp);
        const next = { ...base, xp: base.xp + xp, coins: base.coins + coins };
        const after = levelInfo(next.xp);
        return { next, leveledUp: after.level > before.level, level: after.level };
    }

    /* ---------- Daily and weekly missions ---------- */
    function missionPool() {
        const pool = [];
        for (const s of SUBJECTS) {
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

    function missionsForDate(date) {
        const pool = missionPool();
        const dayNum = Math.floor(Date.parse(`${date}T00:00:00Z`) / 86400000);
        const start = (((dayNum * 5) % pool.length) + pool.length) % pool.length;
        const picked = [];
        const used = new Set();
        for (let offset = 0; picked.length < MISSIONS_PER_DAY && offset < pool.length; offset += 1) {
            const index = (start + offset * 3) % pool.length;
            if (used.has(index)) continue;
            used.add(index);
            picked.push({ ...pool[index], id: `${date}-${index}`, claimed: false });
            // Prefer one mission of each type so the set stays varied.
            if (picked.length >= MISSIONS_PER_DAY) break;
        }
        return picked;
    }

    function missionDayFor(date, profile) {
        const stored = profile.missions && profile.missions[date];
        const fresh = missionsForDate(date);
        if (!stored || !Array.isArray(stored.missions) || stored.missions.length !== MISSIONS_PER_DAY) {
            return { date, missions: fresh };
        }
        const valid = stored.missions.every((m) => m && m.type && (m.type !== "subject" || (m.subject && SUBJECTS.includes(m.subject))));
        if (valid) return stored;
        const claimedIds = new Set(stored.missions.filter((m) => m && m.claimed).map((m) => m.id));
        return { date, missions: fresh.map((m) => ({ ...m, claimed: claimedIds.has(m.id) })) };
    }

    function missionProgress(mission, log) {
        if (mission.type === "subject") return mission.subject ? (log.subjects[mission.subject] || 0) : 0;
        if (mission.type === "pomodoro") return log.pomodoros || 0;
        return log.total;
    }

    function sameMissionDay(a, b) {
        const listA = (a && a.missions) || [];
        const listB = (b && b.missions) || [];
        if (listA.length !== listB.length) return false;
        return listA.every((m, i) => {
            const o = listB[i];
            return m.id === o.id && Boolean(m.claimed) === Boolean(o.claimed) &&
                m.target === o.target && m.type === o.type && m.title === o.title &&
                (m.subject || "") === (o.subject || "");
        });
    }

    function weeklyMissionsFor(start) {
        return [
            { id: `${start}-wt`, title: "Solve 200 questions this week", type: "total", target: 200, xp: 120, coins: 60, claimed: false },
            { id: `${start}-wd`, title: "Hit your daily target on 5 days", type: "days", target: 5, xp: 150, coins: 70, claimed: false },
            { id: `${start}-wp`, title: "Finish 6 focus sessions", type: "pomodoro", target: 6, xp: 100, coins: 50, claimed: false }
        ];
    }

    function weeklyDayFor(start, profile) {
        const stored = profile.weeklyMissions && profile.weeklyMissions[start];
        const fresh = weeklyMissionsFor(start);
        if (!stored || !Array.isArray(stored.missions)) return { start, missions: fresh };
        const claimed = new Set(stored.missions.filter((m) => m && m.claimed).map((m) => m.id));
        return { start, missions: fresh.map((m) => ({ ...m, claimed: claimed.has(m.id) })) };
    }

    function weeklyMissionProgress(mission, report) {
        if (mission.type === "days") return report.daysHit;
        if (mission.type === "pomodoro") return report.pomodoros;
        return report.total;
    }

    function sameWeeklyDay(a, b) {
        const listA = (a && a.missions) || [];
        const listB = (b && b.missions) || [];
        return listA.length === listB.length && listA.every((m, i) => m.id === listB[i].id && Boolean(m.claimed) === Boolean(listB[i].claimed));
    }

    /* ---------- Badges ---------- */
    const BADGES = [
        { id: "first-target", name: "First Target Hit", description: "Reach your daily question target for the first time.", test: (m) => m.targetsReached >= 1 },
        { id: "first-100", name: "First 100 Questions", description: "Solve 100 questions in total.", test: (m) => m.totalQuestions >= 100 },
        { id: "streak-3", name: "3-Day Streak", description: "Hit your daily target 3 days in a row.", test: (m) => m.streak >= 3 || m.longest >= 3 },
        { id: "streak-7", name: "Seven-Day Streak", description: "Hit your daily target 7 days in a row.", test: (m) => m.streak >= 7 || m.longest >= 7 },
        { id: "streak-30", name: "30-Day Streak", description: "Hit your daily target 30 days in a row.", test: (m) => m.streak >= 30 || m.longest >= 30 },
        { id: "total-1000", name: "1,000 Questions Solved", description: "Solve 1000 questions in total.", test: (m) => m.totalQuestions >= 1000 },
        { id: "hours-50", name: "50 Hours Studied", description: "Record 50 hours of focus time.", test: (m) => m.focusMinutes >= 3000 },
        { id: "perfect-week", name: "Perfect Weekly Goal", description: "Hit your target every day of a Monday–Sunday week.", test: (m) => m.perfectWeek },
        { id: "focus-25", name: "Deep Focus", description: "Finish 25 focus sessions.", test: (m) => m.focusSessions >= 25 }
    ];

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

    function studyMetrics(today = todayKey()) {
        const history = state.history;
        const log = state.profile.focusLog || [];
        return {
            totalQuestions: history.reduce((sum, h) => sum + h.total, 0),
            targetsReached: history.filter((h) => h.completed).length,
            focusMinutes: log.reduce((sum, s) => sum + s.minutes, 0),
            focusSessions: log.length,
            streak: calcStreak(history, today),
            longest: longestStreak(history),
            perfectWeek: hasPerfectWeek(history, today)
        };
    }

    function earnedBadges(metrics) {
        return BADGES.filter((b) => b.test(metrics)).map((b) => b.id);
    }

    /* ---------- Challenge presets ---------- */
    const CHALLENGE_PRESETS = [
        { id: "sprint-3", title: "3-Day Sprint", days: 3, description: "Three focused days to build momentum." },
        { id: "week-7", title: "7-Day Challenge", days: 7, description: "One full week of hitting your daily target." },
        { id: "kickstart-14", title: "14-Day Kickstart", days: 14, description: "Two weeks to lock in the habit." },
        { id: "mastery-30", title: "30-Day Mastery", days: 30, description: "A month of daily consistency." }
    ];

    function challengeProgress(challenge, history, today = todayKey()) {
        const done = new Set(history.filter((h) => h.completed).map((h) => h.date));
        let hit = 0;
        for (let i = 0; i < challenge.days; i += 1) {
            if (done.has(addDays(challenge.startDate, i))) hit += 1;
        }
        const rawElapsed = dayDiff(challenge.startDate, today) + 1;
        const elapsed = Math.max(0, Math.min(challenge.days, rawElapsed));
        const windowOver = rawElapsed > challenge.days;
        const complete = hit >= challenge.days;
        return {
            end: addDays(challenge.startDate, challenge.days - 1),
            hit,
            elapsed,
            remaining: Math.max(0, challenge.days - hit),
            percent: Math.round((hit / Math.max(1, challenge.days)) * 100),
            complete,
            failed: windowOver && !complete,
            dayNumber: Math.max(1, elapsed)
        };
    }

    function challengeHistoryDays(challenge, history, today = todayKey(), limit = 14) {
        const done = new Set(history.filter((h) => h.completed).map((h) => h.date));
        const out = [];
        for (let i = 0; i < challenge.days && out.length < limit; i += 1) {
            const day = addDays(challenge.startDate, i);
            if (day > today) break;
            out.push({ date: day, hit: done.has(day), today: day === today });
        }
        return out;
    }

    /* ---------- Missed days, averages, week reports ---------- */
    function getMissedDays(history, joinedDate, today = todayKey()) {
        const done = new Set(history.filter((h) => h.completed).map((h) => h.date));
        let cur = joinedDate || today;
        if (cur >= today) return [];
        const out = [];
        let guard = 0;
        while (cur < today && guard < 3660) {
            if (!done.has(cur)) out.push(cur);
            cur = addDays(cur, 1);
            guard += 1;
        }
        return out;
    }

    function recentAverage(history, today = todayKey(), days = 7) {
        const byDate = new Map(history.map((h) => [h.date, h]));
        let sum = 0;
        let count = 0;
        for (let i = 1; i <= days; i += 1) {
            const log = byDate.get(addDays(today, -i));
            if (log) {
                sum += log.total;
                count += 1;
            }
        }
        return count > 0 ? sum / count : null;
    }

    function buildWeekReport(history, start) {
        const byDate = new Map(history.map((h) => [h.date, h]));
        const subjects = {};
        for (const s of SUBJECTS) subjects[s] = 0;
        let total = 0;
        let daysHit = 0;
        let daysLogged = 0;
        let pomodoros = 0;
        let bestDay = null;
        for (let i = 0; i < 7; i += 1) {
            const log = byDate.get(addDays(start, i));
            if (!log) continue;
            daysLogged += 1;
            total += log.total;
            pomodoros += log.pomodoros || 0;
            if (log.completed) daysHit += 1;
            for (const s of SUBJECTS) subjects[s] += (log.subjects && log.subjects[s]) || 0;
            if (!bestDay || log.total > bestDay.total) bestDay = log;
        }
        let prevTotal = 0;
        const prevStart = addDays(start, -7);
        for (let i = 0; i < 7; i += 1) {
            const prev = byDate.get(addDays(prevStart, i));
            prevTotal += prev ? prev.total : 0;
        }
        const trend = prevTotal > 0 ? Math.round(((total - prevTotal) / prevTotal) * 100) : null;
        return { start, end: addDays(start, 6), total, subjects, daysHit, daysLogged, pomodoros, bestDay, prevTotal, trend };
    }

    function recentWeekStarts(count, today = todayKey()) {
        const current = startOfWeek(today);
        return Array.from({ length: count }, (_, i) => addDays(current, -7 * i));
    }

    /* ---------- Motivational quotes ---------- */
    const QUOTES = [
        { text: "It always seems impossible until it is done.", author: "Nelson Mandela" },
        { text: "The future belongs to those who prepare for it today.", author: "Malcolm X" },
        { text: "Genius is one percent inspiration and ninety-nine percent perspiration.", author: "Thomas Edison" },
        { text: "Nothing in life is to be feared, it is only to be understood.", author: "Marie Curie" },
        { text: "The secret of getting ahead is getting started.", author: "Mark Twain" },
        { text: "Well done is better than well said.", author: "Benjamin Franklin" },
        { text: "You do not rise to the level of your goals. You fall to the level of your systems.", author: "James Clear" },
        { text: "Do not watch the clock. Do what it does. Keep going.", author: "Sam Levenson" },
        { text: "Small daily improvements are the key to staggering long-term results.", author: "Robin Sharma" },
        { text: "Quality is not an act. It is a habit.", author: "Aristotle" },
        { text: "The only way to learn mathematics is to do mathematics.", author: "Paul Halmos" },
        { text: "Somewhere, something incredible is waiting to be known.", author: "Carl Sagan" },
        { text: "There are no shortcuts to any place worth going.", author: "Beverly Sills" },
        { text: "A year from now you may wish you had started today.", author: "Karen Lamb" },
        { text: "Success is the sum of small efforts, repeated day in and day out.", author: "Robert Collier" },
        { text: "The expert in anything was once a beginner.", author: "Helen Hayes" }
    ];

    function quoteForDate(date) {
        const dayNum = Math.floor(Date.parse(`${date}T00:00:00Z`) / 86400000);
        return QUOTES[((dayNum % QUOTES.length) + QUOTES.length) % QUOTES.length];
    }

    /* ---------- Exam countdown ---------- */
    function examTimer(examDate, now = Date.now()) {
        const empty = { days: 0, hours: 0, minutes: 0, seconds: 0, passed: false, isToday: false };
        if (!isDateKey(examDate)) return empty;
        const today = toKey(new Date(now));
        if (examDate === today) return { ...empty, isToday: true };
        const start = new Date(`${examDate}T00:00:00`).getTime();
        if (Number.isNaN(start)) return empty;
        const diff = start - now;
        const abs = Math.abs(diff);
        return {
            days: Math.floor(abs / 86400000),
            hours: Math.floor(abs / 3600000) % 24,
            minutes: Math.floor(abs / 60000) % 60,
            seconds: Math.floor(abs / 1000) % 60,
            passed: diff < 0,
            isToday: false
        };
    }

    /* ---------- State ---------- */
    const state = {
        user: null,
        log: emptyLog(todayKey()),
        history: [],
        profile: defaultProfile(),
        profileReady: false,
        activeSubject: "Physics",
        amount: 5,
        tab: "home",
        studyTab: "plan",
        goalsSubtab: "challenge",
        saving: false,
        selectedDay: todayKey(),
        goalDays: {},
        historySubject: "Physics",
        quoteOffset: 0,
        heatMonth: todayKey().slice(0, 7),
        timer: { mode: "focus", running: false, endAt: null, remaining: 25 * 60, total: 25 * 60, subject: null },
        notifOpen: false,
        notifications: [],
        lastHiddenAt: 0,
        timerTickId: null,
        clockId: null,
        toastTimer: null,
        settingsRendered: false,
        pendingSubtab: null,
        analytics: { range: 7, from: "", to: "" },
        studyGoalEditId: null,
        revEditId: null,
        noteEditId: null,
        charts: {},
        focusIndex: {},
        renderedProfilePhoto: ""
    };

    function displayName() {
        const name = (state.user && state.user.displayName) ||
            state.profile.displayName ||
            (state.user && state.user.email ? state.user.email.split("@")[0] : "") ||
            "Student";
        return String(name).trim() || "Student";
    }

    function toast(text) {
        const el = byId("chToast");
        if (!el) return;
        el.textContent = text;
        el.hidden = false;
        window.clearTimeout(state.toastTimer);
        state.toastTimer = window.setTimeout(() => { el.hidden = true; }, 5500);
    }

    function setSaving(value) {
        state.saving = value;
        const label = byId("chSaving");
        if (label) label.textContent = value ? "Saving…" : "Saves to your account";
    }

    /* ---------- Server API helpers ---------- */
    function patchProfile(patch) {
        if (!state.user || !window.pretrackApi) return Promise.resolve();
        return window.pretrackApi.patch("/api/profile", patch)
            .then((data) => {
                if (data && data.profile && state.user) {
                    state.profile = normalizeProfile(data.profile);
                    syncSubjects();
                }
            })
            .catch((error) => {
                console.error("Unable to save profile:", error);
                toast(error.message || "Could not save. Check your connection and try again.");
            });
    }

    async function saveDayToServer(date, subjects, isPastEdit) {
        if (!state.user || !window.pretrackApi) return null;
        setSaving(true);
        try {
            const data = await window.pretrackApi.put(`/api/days/${encodeURIComponent(date)}`, {
                subjects,
                clientDate: todayKey(),
                isPastEdit: Boolean(isPastEdit)
            });
            if (data && data.day) {
                const rest = state.history.filter((h) => h.date !== data.day.date);
                state.history = [data.day, ...rest].sort((a, b) => b.date.localeCompare(a.date));
                if (data.day.date === todayKey()) state.log = data.day;
            }
            if (typeof data?.xp === "number") state.profile.xp = data.xp;
            if (typeof data?.coins === "number") state.profile.coins = data.coins;
            return data;
        } catch (error) {
            console.error("Unable to save daily log:", error);
            toast(error.message || "Could not save. Check your connection and try again.");
            return null;
        } finally {
            setSaving(false);
        }
    }

    function rebuildFocusIndex() {
        const map = {};
        for (const s of (state.profile.focusLog || [])) {
            if (!map[s.date]) map[s.date] = { minutes: 0, sessions: 0, bySubject: {} };
            map[s.date].minutes += s.minutes;
            map[s.date].sessions += 1;
            map[s.date].bySubject[s.subject] = (map[s.date].bySubject[s.subject] || 0) + s.minutes;
        }
        state.focusIndex = map;
    }

    function focusFor(key) {
        return state.focusIndex[key] || { minutes: 0, sessions: 0, bySubject: {} };
    }

    function goalDateKey(goal) {
        if (goal && typeof goal.date === "string" && isDateKey(goal.date)) return goal.date;
        if (goal && goal.date && typeof goal.date.toDate === "function") {
            try { return toKey(goal.date.toDate()); } catch (error) { /* fall through */ }
        }
        return todayKey();
    }

    function dayStudyHours(key) {
        const g = state.goalDays[key];
        const goalHours = g && Number(g.hours) ? Number(g.hours) : 0;
        return goalHours + focusFor(key).minutes / 60;
    }

    function daySeries(from, to) {
        const byDate = new Map(state.history.map((h) => [h.date, h]));
        const out = [];
        let key = from;
        let guard = 0;
        while (key <= to && guard < 800) {
            const log = byDate.get(key);
            const focus = focusFor(key);
            const g = state.goalDays[key];
            out.push({
                date: key,
                questions: log ? log.total : 0,
                completed: Boolean(log && log.completed),
                pomodoros: log ? (log.pomodoros || 0) : 0,
                subjects: (log && log.subjects) || {},
                focusMinutes: focus.minutes,
                sessions: focus.sessions,
                goalHours: g && Number(g.hours) ? Number(g.hours) : 0,
                goalDone: g ? g.completed : 0,
                goalTotal: g ? g.total : 0,
                hours: dayStudyHours(key)
            });
            key = addDays(key, 1);
            guard += 1;
        }
        return out;
    }

    function cleanupSubscriptions() {
        stopTimerTick();
    }

    function normalizeHistoryRow(raw) {
        if (!raw || typeof raw !== "object" || !isDateKey(raw.date)) return null;
        const subjects = {};
        for (const s of SUBJECTS) subjects[s] = Math.max(0, Math.round(Number(raw.subjects && raw.subjects[s]) || 0));
        if (raw.subjects && typeof raw.subjects === "object") {
            for (const k of Object.keys(raw.subjects)) {
                if (!(k in subjects)) subjects[k] = Math.max(0, Math.round(Number(raw.subjects[k]) || 0));
            }
        }
        return {
            date: raw.date,
            total: Object.values(subjects).reduce((sum, n) => sum + n, 0),
            subjects,
            completed: Boolean(raw.completed),
            pomodoros: Math.max(0, Math.round(Number(raw.pomodoros) || 0)),
            updatedAt: Number(raw.updatedAt) || 0
        };
    }

    async function loadWorkspace() {
        if (!state.user || !window.pretrackApi) return;
        try {
            const data = await window.pretrackApi.get(`/api/workspace?clientDate=${encodeURIComponent(todayKey())}`);
            if (!state.user) return;
            state.profile = normalizeProfile(data.profile);
            syncSubjects();
            state.history = (Array.isArray(data.history) ? data.history : [])
                .map(normalizeHistoryRow)
                .filter(Boolean)
                .sort((a, b) => b.date.localeCompare(a.date));
            const todayRow = state.history.find((row) => row.date === todayKey());
            state.log = todayRow || emptyLog(todayKey());
            ensureLogSubjects();
            rebuildFocusIndex();
            state.profileReady = true;
            if (Array.isArray(data.unlockedBadges) && data.unlockedBadges.length) {
                const names = data.unlockedBadges.map((id) => (BADGES.find((b) => b.id === id) || {}).name).filter(Boolean).join(", ");
                if (names) toast(`Badge unlocked: ${names}!`);
            }
            refreshAll();
        } catch (error) {
            console.error("Unable to load workspace:", error);
            state.profileReady = true;
            toast(error.message || "Could not load your workspace. Check your connection and try again.");
            refreshAll();
        }
    }

    // Missions and badges are reconciled by the server on /api/workspace.
    function ensureMissions() {}
    function checkBadges() {}

    /* ---------- Timer ---------- */
    const TIMER_STORE_KEY = "pretrack_timer_v1";

    function timerTotalSeconds() {
        const stored = Number(state.timer.total);
        if (Number.isFinite(stored) && stored > 0) return Math.max(1, Math.round(stored));
        const minutes = state.timer.mode === "focus"
            ? state.profile.pomodoro.focus
            : state.profile.pomodoro.break;
        return Math.max(1, minutes) * 60;
    }

    function saveTimerState(uid) {
        const owner = uid || (state.user && state.user.uid);
        if (!owner) return;
        try {
            window.localStorage.setItem(TIMER_STORE_KEY, JSON.stringify({
                uid: owner,
                mode: state.timer.mode === "break" ? "break" : "focus",
                running: Boolean(state.timer.running),
                endAt: state.timer.endAt || 0,
                remaining: Math.max(0, Math.round(state.timer.remaining || 0)),
                total: timerTotalSeconds(),
                subject: state.timer.subject || ""
            }));
        } catch (error) {
            // Storage can be blocked or full. The timer still works for this page.
        }
    }

    function restoreTimerState(uid) {
        if (!uid) return;
        try {
            const raw = window.localStorage.getItem(TIMER_STORE_KEY);
            if (!raw) return;
            const data = JSON.parse(raw);
            if (!data || data.uid !== uid) { window.localStorage.removeItem(TIMER_STORE_KEY); return; }
            const mode = data.mode === "break" ? "break" : "focus";
            const fallback = mode === "focus" ? state.profile.pomodoro.focus : state.profile.pomodoro.break;
            const total = clamp(Math.round(Number(data.total) || fallback * 60), 60, 180 * 60);
            const remaining = clamp(Math.round(Number(data.remaining) || total), 0, total);
            const endAt = Number(data.endAt) || 0;
            const subject = SUBJECTS.includes(data.subject) ? data.subject : null;
            if (data.running && endAt > Date.now()) {
                const left = Math.min(total, Math.max(1, Math.ceil((endAt - Date.now()) / 1000)));
                state.timer = { mode, running: true, endAt, remaining: left, total, subject };
                startTimerTick();
                return;
            }
            if (!data.running && remaining > 0 && remaining < total) {
                state.timer = { mode, running: false, endAt: null, remaining, total, subject: subject || state.timer.subject };
            }
        } catch (error) {
            try { window.localStorage.removeItem(TIMER_STORE_KEY); } catch (e) { /* ignore */ }
        }
    }

    function stopTimerTick() {
        if (state.timerTickId) {
            window.clearInterval(state.timerTickId);
            state.timerTickId = null;
        }
    }

    function playChime() {
        if (!state.profile.prefs.sound) return;
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;
            const ctx = new AudioCtx();
            [0, 0.22, 0.44].forEach((delay, i) => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = "sine";
                osc.frequency.value = i === 2 ? 880 : 660;
                gain.gain.setValueAtTime(0.0001, ctx.currentTime + delay);
                gain.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + delay + 0.02);
                gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + delay + 0.2);
                osc.connect(gain).connect(ctx.destination);
                osc.start(ctx.currentTime + delay);
                osc.stop(ctx.currentTime + delay + 0.22);
            });
            window.setTimeout(() => { try { ctx.close(); } catch (error) { /* ignore */ } }, 1200);
        } catch (error) {
            // Sound is optional. The session still records.
        }
    }

    function startTimerTick() {
        stopTimerTick();
        state.timerTickId = window.setInterval(() => {
            if (!state.timer.running || !state.timer.endAt) return;
            const left = Math.max(0, Math.ceil((state.timer.endAt - Date.now()) / 1000));
            if (left <= 0) {
                const mode = state.timer.mode;
                state.timer.running = false;
                state.timer.endAt = null;
                state.timer.remaining = 0;
                stopTimerTick();
                completeTimer(mode);
            } else if (state.timer.remaining !== left) {
                state.timer.remaining = left;
                renderTimer();
            }
        }, 250);
    }

    async function completeTimer(mode) {
        if (!state.user) return;
        playChime();
        if (mode === "focus") {
            const minutes = state.profile.pomodoro.focus;
            const subject = state.timer.subject && SUBJECTS.includes(state.timer.subject) ? state.timer.subject : state.activeSubject;
            const baseLog = currentLog();
            const beforeLevel = levelInfo(state.profile.xp).level;
            const entry = { id: newId(), date: todayKey(), subject, minutes, at: Date.now() };
            const nextLog = { ...baseLog, date: todayKey(), pomodoros: (baseLog.pomodoros || 0) + 1 };
            const gain = gainRewards(state.profile, FOCUS_XP, FOCUS_COINS);
            const nextProfile = { ...gain.next, focusLog: [...(state.profile.focusLog || []), entry].slice(-MAX_FOCUS_LOG) };
            state.log = nextLog;
            state.profile = nextProfile;
            const todaySessions = nextProfile.focusLog.filter((s) => s.date === todayKey()).length;
            const longDue = todaySessions % Math.max(1, nextProfile.pomodoro.longEvery) === 0;
            const breakMinutes = longDue ? nextProfile.pomodoro.longBreak : nextProfile.pomodoro.break;
            state.timer = { mode: "break", running: false, endAt: null, remaining: breakMinutes * 60, total: breakMinutes * 60, subject };
            saveTimerState();
            try {
                window.dispatchEvent(new CustomEvent("pretrack:focuscomplete", { detail: { minutes } }));
            } catch (error) {
                // Focus time still counts for the tracker if PreTrack cannot record it.
            }
            toast(`Focus session saved: ${minutes} min of ${subject}. +${FOCUS_XP} XP and +${FOCUS_COINS} coins.${gain.leveledUp ? ` Level up! You reached level ${gain.level}.` : ""} Take a ${breakMinutes}-minute break.`);
            refreshAll();
            try {
                const data = await window.pretrackApi.post("/api/focus/complete", {
                    subject,
                    clientDate: todayKey()
                });
                if (data && Array.isArray(data.focusLog)) state.profile.focusLog = data.focusLog;
                if (typeof data?.xp === "number") state.profile.xp = data.xp;
                if (typeof data?.coins === "number") state.profile.coins = data.coins;
                if (data && data.day) {
                    const rest = state.history.filter((h) => h.date !== data.day.date);
                    state.history = [data.day, ...rest].sort((a, b) => b.date.localeCompare(a.date));
                    state.log = data.day;
                }
                if (levelInfo(state.profile.xp).level > beforeLevel && !gain.leveledUp) {
                    toast(`Level up! You reached level ${levelInfo(state.profile.xp).level}.`);
                }
                refreshAll();
            } catch (error) {
                console.error("Unable to save focus session:", error);
                toast(error.message || "Could not save focus session.");
                void loadWorkspace();
            }
        } else {
            const focusSeconds = state.profile.pomodoro.focus * 60;
            state.timer = {
                mode: "focus",
                running: false,
                endAt: null,
                remaining: focusSeconds,
                total: focusSeconds,
                subject: state.timer.subject
            };
            saveTimerState();
            toast("Break is over. Start your next focus session when you are ready.");
            refreshAll();
        }
    }

    function toggleTimer() {
        const t = state.timer;
        if (!t.subject || !SUBJECTS.includes(t.subject)) t.subject = state.activeSubject;
        if (t.running) {
            t.remaining = t.endAt ? Math.max(0, Math.ceil((t.endAt - Date.now()) / 1000)) : t.remaining;
            t.running = false;
            t.endAt = null;
            stopTimerTick();
        } else {
            t.total = timerTotalSeconds();
            if (t.remaining <= 0) t.remaining = t.total;
            t.running = true;
            t.endAt = Date.now() + Math.max(1, t.remaining) * 1000;
            startTimerTick();
        }
        saveTimerState();
        renderTimer();
        if (t.running) toast(`Focus timer started for ${t.mode === "focus" ? "focus" : "break"}.`);
    }

    function resetTimer() {
        stopTimerTick();
        state.timer.running = false;
        state.timer.endAt = null;
        state.timer.total = timerTotalSeconds();
        state.timer.remaining = state.timer.total;
        saveTimerState();
        renderTimer();
    }

    function isTimerScreen() {
        return state.tab === "study" && state.studyTab === "timer";
    }

    function setTimerFullscreen(open) {
        const next = Boolean(open) && isTimerScreen();
        document.body.classList.toggle("timer-fs-open", next);
        if (next) toast("Focus mode is on. Press Esc or Exit focus mode to close.");
    }

    function toggleTimerFullscreen() {
        if (!isTimerScreen()) return;
        setTimerFullscreen(!document.body.classList.contains("timer-fs-open"));
    }

    function switchTimerMode(mode) {
        if (mode !== "focus" && mode !== "break") return;
        stopTimerTick();
        const seconds = (mode === "focus" ? state.profile.pomodoro.focus : state.profile.pomodoro.break) * 60;
        state.timer = {
            mode,
            running: false,
            endAt: null,
            remaining: seconds,
            total: seconds,
            subject: state.timer.subject
        };
        saveTimerState();
        renderTimer();
        if (isTimerScreen()) refreshAll();
    }

    function renderTimer() {
        const timeEl = byId("chPomoTime");
        if (!timeEl) return;
        const t = state.timer;
        const total = timerTotalSeconds();
        const pct = clamp(((total - t.remaining) / Math.max(1, total)) * 100, 0, 100);
        timeEl.textContent = formatClock(t.remaining);

        const paused = !t.running && t.remaining < total && t.remaining > 0;
        const stateEl = byId("chPomoState");
        if (stateEl) stateEl.textContent = t.running ? "Running" : paused ? "Paused" : t.mode === "focus" ? "Focus" : "Break";

        const ring = byId("chPomoRing");
        if (ring) ring.style.strokeDashoffset = String(POMO_CIRCUMFERENCE * (1 - pct / 100));

        const chip = byId("chPomoChip");
        if (chip) {
            chip.className = `mode-chip ${t.mode}`;
            chip.innerHTML = `<i class="fas fa-mug-hot"></i> ${t.mode === "focus" ? "Focus" : "Break"}`;
        }

        const toggle = byId("chPomoToggle");
        if (toggle) {
            toggle.innerHTML = t.running
                ? '<i class="fas fa-pause"></i> Pause'
                : `<i class="fas fa-play"></i> ${paused ? "Resume" : "Start"}`;
        }

        const fsBtn = byId("chPomoFs");
        if (fsBtn) fsBtn.hidden = false;

        document.querySelectorAll("[data-action='timer-mode']").forEach((button) => {
            button.classList.toggle("active", button.dataset.mode === t.mode);
        });
    }
    /* ---------- Template helpers ---------- */
    function ringHtml(value, size, stroke, innerHtml, ringId, gradId) {
        const radius = (size - stroke) / 2;
        const circumference = 2 * Math.PI * radius;
        const pct = clamp(Number(value) || 0, 0, 100);
        const offset = circumference * (1 - pct / 100);
        return `<div class="ring-wrap" style="width:${size}px;height:${size}px">
            <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" class="ring" aria-hidden="true">
                <defs><linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stop-color="#fb923c"></stop><stop offset="100%" stop-color="#ea580c"></stop>
                </linearGradient></defs>
                <circle cx="${size / 2}" cy="${size / 2}" r="${radius}" stroke="rgba(249, 115, 22, .14)" stroke-width="${stroke}" fill="none"></circle>
                <circle ${ringId ? `id="${ringId}"` : ""} cx="${size / 2}" cy="${size / 2}" r="${radius}" stroke="url(#${gradId})" stroke-width="${stroke}" fill="none" stroke-linecap="round" stroke-dasharray="${circumference}" stroke-dashoffset="${offset}" transform="rotate(-90 ${size / 2} ${size / 2})" class="ring-bar"></circle>
            </svg>
            <div class="ring-center">${innerHtml}</div>
        </div>`;
    }

    function wsProgress(pct, color) {
        const w = clamp(Number(pct) || 0, 0, 100);
        return `<div class="ws-progress"><span style="width:${w}%${color ? `;background:${color}` : ""}"></span></div>`;
    }

    function subjectOptionsHtml(selected) {
        return SUBJECTS.map((s) => `<option value="${esc(s)}"${s === selected ? " selected" : ""}>${esc(s)}</option>`).join("");
    }

    function greetingText() {
        const hour = new Date().getHours();
        const hello = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
        const first = displayName().split(" ")[0] || "Student";
        return `${hello}, ${first}`;
    }

    function dueLabel(due, today) {
        if (!isDateKey(due)) return "No date";
        const diff = dayDiff(today, due);
        if (diff > 0) return diff === 1 ? "Due tomorrow" : `Due in ${diff} days`;
        if (diff === 0) return "Due today";
        return diff === -1 ? "Overdue by 1 day" : `Overdue by ${Math.abs(diff)} days`;
    }

    function quotePanelHtml() {
        const base = Math.max(0, QUOTES.findIndex((q) => q.text === quoteForDate(todayKey()).text));
        const quote = QUOTES[((base + state.quoteOffset) % QUOTES.length + QUOTES.length) % QUOTES.length];
        return `<section class="ws-panel" aria-label="Today's motivation">
            <div class="ws-panel-head">
                <div><h3><i class="fas fa-quote-left" style="color:var(--ws-orange-soft);margin-right:6px"></i>Daily motivation</h3></div>
                <button type="button" class="ws-btn ws-btn-sm" data-action="new-quote" aria-label="Show another quote"><i class="fas fa-rotate"></i></button>
            </div>
            <p style="margin:0;font-size:0.92rem;line-height:1.6;color:var(--ws-text)">&ldquo;${esc(quote.text)}&rdquo;</p>
            <p class="ws-muted" style="margin-top:8px">— ${esc(quote.author)}</p>
        </section>`;
    }

    /* ---------- Home ---------- */
    function homeStatsHtml() {
        const today = todayKey();
        const p = state.profile;
        const log = state.log;
        const streak = calcStreak(state.history, today);
        const level = levelInfo(p.xp);
        const focusMin = focusFor(today).minutes;
        const focusTotal = (p.focusLog || []).reduce((sum, s) => sum + s.minutes, 0);
        const studyMin = Math.round(dayStudyHours(today) * 60);
        const weekHours = daySeries(startOfWeek(today), today).reduce((sum, d) => sum + d.hours, 0);
        return `<div class="ws-kpi-strip" aria-label="Today at a glance">
            <article class="ws-kpi"><span class="ws-kpi-icon"><i class="fas fa-fire"></i></span><div><b>${streak} ${streak === 1 ? "day" : "days"}</b><small>Question streak</small></div></article>
            <article class="ws-kpi"><span class="ws-kpi-icon amber"><i class="fas fa-clock"></i></span><div><b>${fmtMinutes(studyMin)}</b><small>Today · ${fmtHours(weekHours)}h this week</small></div></article>
            <article class="ws-kpi"><span class="ws-kpi-icon green"><i class="fas fa-stopwatch"></i></span><div><b>${fmtMinutes(focusTotal)}</b><small>Focus time total${focusMin > 0 ? ` · ${fmtMinutes(focusMin)} today` : ""}</small></div></article>
            <article class="ws-kpi"><span class="ws-kpi-icon neutral"><i class="fas fa-star"></i></span><div><b>Level ${level.level}</b><small>${fmtNum(p.xp)} XP total</small></div></article>
        </div>`;
    }

    function homeChallengeCardHtml() {
        const today = todayKey();
        const p = state.profile;
        const c = p.challenge ? challengeProgress(p.challenge, state.history, today) : null;
        if (!c) {
            return `<section class="ws-panel" aria-label="100 Questions Challenge">
                <div class="ws-panel-head"><div><h3>No active challenge</h3><p>Pick a 3, 7, 14, or 30-day challenge. Each day you hit your target counts.</p></div></div>
                <button type="button" class="ws-btn ws-btn-soft ws-btn-sm" data-action="quick" data-target="challenge"><i class="fas fa-fire"></i> Choose a challenge</button>
            </section>`;
        }
        return `<section class="ws-panel" aria-label="100 Questions Challenge">
            <div class="ws-panel-head">
                <div><h3>${esc(p.challenge.title)}</h3><p>Day ${c.dayNumber} of ${p.challenge.days} · ends ${shortDate(c.end)}</p></div>
                <span class="ws-pill ${c.complete ? "green" : "orange"}">${c.complete ? "Complete" : `${c.hit}/${p.challenge.days} days hit`}</span>
            </div>
            ${wsProgress(c.percent)}
            <div class="ws-row" style="margin-top:12px;justify-content:space-between">
                <span class="ws-muted">${c.complete ? "You finished the challenge. Great work." : `${c.remaining} ${c.remaining === 1 ? "day" : "days"} left to hit your target.`}</span>
                <button type="button" class="ws-btn ws-btn-sm" data-action="quick" data-target="challenge">Open Goals</button>
            </div>
        </section>`;
    }

    function homeSubjectsCardHtml() {
        const log = state.log;
        const p = state.profile;
        const rows = SUBJECTS.map((s) => {
            const count = log.subjects[s] || 0;
            const share = log.total ? Math.round((count / log.total) * 100) : 0;
            return `<div class="ws-subject-row">
                <div class="ws-subject-row-top"><span><i class="ws-dot" style="background:${SUBJECT_COLORS[s]}"></i>${esc(s)}</span><span class="ws-subject-count"><b>${count}</b> <span style="color:var(--ws-text-3);font-weight:500">· ${share}%</span>${count > 0 ? ` <button type="button" class="ws-reset-link" data-action="reset-subject" data-subject="${esc(s)}" aria-label="Set ${esc(s)} to 0 for today">Reset</button>` : ""}</span></div>
                ${wsProgress(share, SUBJECT_COLORS[s])}
            </div>`;
        }).join("");
        return `<section class="ws-panel" aria-label="Subject-wise progress">
            <div class="ws-panel-head"><div><h3>Subject-wise progress</h3><p>Where today's ${log.total}/${p.target} questions went.</p></div>
            <button type="button" class="ws-btn ws-btn-sm" data-action="quick" data-target="tracker"><i class="fas fa-plus"></i> Log questions</button></div>
            <div class="ws-subject-bars">${rows}</div>
        </section>`;
    }

    function homeMissionsCardHtml() {
        const today = todayKey();
        const p = state.profile;
        const log = state.log;
        const missions = missionDayFor(today, p).missions;
        const rows = missions.map((m) => {
            const value = Math.min(missionProgress(m, log), m.target);
            const done = value >= m.target;
            const width = m.target ? (value / m.target) * 100 : 0;
            return `<div class="ws-mission${m.claimed ? " claimed" : done ? " done" : ""}">
                <div class="ws-mission-main">
                    <b>${esc(m.title)}</b>
                    <small>${value}/${m.target} · +${m.xp} XP · +${m.coins} coins</small>
                    ${wsProgress(width)}
                </div>
                ${m.claimed
                    ? '<span class="ws-pill green"><i class="fas fa-check"></i> Claimed</span>'
                    : `<button type="button" class="ws-btn ws-btn-sm${done ? " ws-btn-soft" : ""}" data-action="claim-mission" data-id="${esc(m.id)}" ${done ? "" : "disabled"}>${done ? "Claim" : "Locked"}</button>`}
            </div>`;
        }).join("");
        return `<section class="ws-panel" aria-label="Daily missions">
            <div class="ws-panel-head"><div><h3>Daily missions</h3><p>Extra XP and coins for real study work.</p></div>
            <button type="button" class="ws-btn ws-btn-sm" data-action="quick" data-target="challenge">All missions</button></div>
            <div class="ws-mission-list">${rows}</div>
        </section>`;
    }

    function homeUpcomingCardHtml() {
        const today = todayKey();
        const p = state.profile;
        const goals = (window.pretrackGetGoals ? window.pretrackGetGoals() : [])
            .filter((g) => !g.completed)
            .map((g) => ({ ...g, _date: goalDateKey(g) }))
            .filter((g) => g._date >= today)
            .sort((a, b) => a._date.localeCompare(b._date))
            .slice(0, 3);
        const revisions = [...p.revision].sort((a, b) => a.due.localeCompare(b.due)).slice(0, 3);
        const rows = [];
        goals.forEach((g) => {
            rows.push(`<div class="ws-row"><span class="ws-row-icon"><i class="fas fa-bullseye"></i></span><div class="ws-row-main"><b>${esc(g.topic || "Study goal")}</b><small>${esc(g.subject || "")} · ${g._date === today ? "Today" : shortDate(g._date)} · ${esc(g.target || "")}</small></div><span class="ws-pill">${g._date === today ? "Today" : shortDate(g._date)}</span></div>`);
        });
        revisions.forEach((r) => {
            const overdue = r.due < today;
            rows.push(`<div class="ws-row"><span class="ws-row-icon${overdue ? " rose" : " amber"}"><i class="fas fa-rotate"></i></span><div class="ws-row-main"><b>${esc(r.topic)}</b><small>${esc(r.subject)} · revision</small></div><span class="ws-pill ${overdue ? "rose" : ""}">${dueLabel(r.due, today)}</span></div>`);
        });
        return `<section class="ws-panel" aria-label="Upcoming tasks and revision">
            <div class="ws-panel-head"><div><h3>Upcoming</h3><p>Planned goals and revision dates.</p></div></div>
            <div class="ws-list">${rows.length ? rows.join("") : '<p class="ws-empty">Nothing planned yet. Add a study goal or a revision topic to fill this list.</p>'}</div>
        </section>`;
    }

    function homeActivityCardHtml() {
        const p = state.profile;
        const events = [];
        state.history.slice(0, 3).forEach((h) => {
            events.push({ at: h.date, icon: h.completed ? "fa-circle-check" : "fa-pen-to-square", tone: h.completed ? "green" : "", title: `Solved ${h.total} ${h.total === 1 ? "question" : "questions"}`, sub: h.date === todayKey() ? "Today" : `${weekdayShort(h.date)}, ${shortDate(h.date)}` });
        });
        [...p.focusLog].slice(-3).reverse().forEach((f) => {
            events.push({ at: f.date, icon: "fa-stopwatch", tone: "amber", title: `Focus session: ${f.minutes} min of ${f.subject}`, sub: f.date === todayKey() ? "Today" : shortDate(f.date) });
        });
        (window.pretrackGetGoals ? window.pretrackGetGoals() : []).filter((g) => g.completed).slice(0, 2).forEach((g) => {
            const gDate = goalDateKey(g);
            events.push({ at: gDate, icon: "fa-check", tone: "green", title: `Completed goal: ${cleanText(g.topic, 60)}`, sub: `${cleanText(g.subject, 24)} · ${gDate === todayKey() ? "Today" : shortDate(gDate)}` });
        });
        events.sort((a, b) => String(b.at).localeCompare(String(a.at)));
        const rows = events.slice(0, 6).map((e) => `<div class="ws-row"><span class="ws-row-icon ${e.tone}"><i class="fas ${e.icon}"></i></span><div class="ws-row-main"><b>${esc(e.title)}</b><small>${esc(e.sub)}</small></div></div>`).join("");
        return `<section class="ws-panel" aria-label="Recent activity">
            <div class="ws-panel-head"><div><h3>Recent activity</h3><p>Your latest study actions.</p></div></div>
            <div class="ws-list">${rows || '<p class="ws-empty">Your activity appears here after you log questions, finish a focus session, or complete a goal.</p>'}</div>
        </section>`;
    }

    function customizePanelHtml() {
        const p = state.profile;
        const hidden = p.prefs.hidden;
        const order = p.prefs.dashboard;
        const rows = order.map((id, index) => {
            const card = DASH_CARDS.find((c) => c.id === id);
            if (!card) return "";
            const isHidden = hidden.includes(id);
            return `<div class="ws-customize-row">
                <button type="button" class="ws-check${isHidden ? "" : " on"}" data-action="dash-toggle" data-id="${id}" aria-label="${isHidden ? "Show" : "Hide"} ${esc(card.label)}" aria-pressed="${isHidden ? "false" : "true"}"><i class="fas fa-check"></i></button>
                <span>${esc(card.label)}</span>
                <button type="button" class="ws-btn ws-btn-sm ws-btn-icon" data-action="dash-move" data-id="${id}" data-dir="-1" aria-label="Move ${esc(card.label)} up" ${index === 0 ? "disabled" : ""}><i class="fas fa-arrow-up"></i></button>
                <button type="button" class="ws-btn ws-btn-sm ws-btn-icon" data-action="dash-move" data-id="${id}" data-dir="1" aria-label="Move ${esc(card.label)} down" ${index === order.length - 1 ? "disabled" : ""}><i class="fas fa-arrow-down"></i></button>
            </div>`;
        }).join("");
        return `<section class="ws-panel" aria-label="Customize dashboard">
            <div class="ws-panel-head"><div><h3>Customize dashboard</h3><p>Hide cards you do not need. Move cards up to give them priority. Changes save to your account.</p></div>
            <button type="button" class="ws-btn ws-btn-sm" data-action="toggle-customize">Done</button></div>
            <div class="ws-customize">${rows}</div>
        </section>`;
    }

    function homeHtml() {
        const today = todayKey();
        const p = state.profile;
        const log = state.log;
        const progress = clamp(Math.round((log.total / Math.max(1, p.target)) * 100), 0, 100);
        const remaining = Math.max(0, p.target - log.total);
        const streak = calcStreak(state.history, today);
        const level = levelInfo(p.xp);
        const exam = examTimer(p.examDate, Date.now());
        const examChip = exam.isToday ? "Exam day today" : exam.passed ? `${esc(p.examName)} date passed` : `${exam.days} ${exam.days === 1 ? "day" : "days"} to ${esc(p.examName)}`;
        const hidden = p.prefs.hidden;
        const visible = p.prefs.dashboard.filter((id) => !hidden.includes(id));
        const renderCard = (id) => {
            if (id === "challenge") return homeChallengeCardHtml();
            if (id === "subjects") return homeSubjectsCardHtml();
            if (id === "activity") return homeActivityCardHtml();
            if (id === "missions") return homeMissionsCardHtml();
            if (id === "upcoming") return homeUpcomingCardHtml();
            if (id === "quote") return quotePanelHtml();
            return "";
        };
        const mainCards = visible.filter((id) => (DASH_CARDS.find((c) => c.id === id) || {}).col === "main").map(renderCard).join("");
        const sideCards = visible.filter((id) => (DASH_CARDS.find((c) => c.id === id) || {}).col === "side").map(renderCard).join("");
        const statsVisible = visible.includes("stats");

        return `<div class="ws-stack">
            <section class="ws-hero">
                <div class="ws-hero-copy">
                    <p class="eyebrow" id="todayLabel">${longDate(today)}</p>
                    <h1 id="greeting">${esc(greetingText())}</h1>
                    <p class="hero-sub" id="heroTip">${remaining === 0
                        ? "You hit today's question target. Keep the streak alive with a quick revision."
                        : `${remaining} ${remaining === 1 ? "question" : "questions"} left to reach today's target of ${p.target}.`}</p>
                    <div class="ws-hero-chips">
                        <span class="ws-pill orange"><i class="fas fa-fire"></i> ${streak}-day streak</span>
                        <span class="ws-pill"><i class="fas fa-graduation-cap"></i> ${examChip}</span>
                        <span class="ws-pill"><i class="fas fa-star"></i> Level ${level.level} · ${level.title}</span>
                        <span class="ws-pill"><i class="fas fa-coins"></i> ${fmtNum(p.coins)} coins</span>
                    </div>
                    <div class="ws-quick-grid" style="margin-top:16px">
                        <button type="button" class="ws-btn ws-btn-primary" data-action="quick" data-target="add-goal"><i class="fas fa-plus"></i> Add study goal</button>
                        <button type="button" class="ws-btn" data-action="quick" data-target="timer"><i class="fas fa-stopwatch"></i> Start focus timer</button>
                        <button type="button" class="ws-btn" data-action="quick" data-target="tracker"><i class="fas fa-pen-to-square"></i> Log questions</button>
                        <button type="button" class="ws-btn" data-action="quick" data-target="revision"><i class="fas fa-rotate"></i> Add revision</button>
                        <button type="button" class="ws-btn" data-action="quick" data-target="note"><i class="fas fa-note-sticky"></i> New note</button>
                        <button type="button" class="ws-btn" data-action="toggle-customize"><i class="fas fa-sliders"></i> Customize</button>
                    </div>
                </div>
                <div class="ws-hero-ring">
                    ${ringHtml(progress, 128, 10, `<b>${log.total}</b><small>of ${p.target} questions</small>`, "", "ringGradHome")}
                    <span class="ws-hero-ring-cap">Today's question target</span>
                </div>
            </section>
            ${statsVisible ? homeStatsHtml() : ""}
            ${state.customizeOpen ? customizePanelHtml() : ""}
            ${(mainCards || sideCards) ? `<div class="ws-home-grid">
                <div class="ws-col">${mainCards || '<p class="ws-empty">All main cards are hidden. Use Customize to show them again.</p>'}</div>
                <div class="ws-col">${sideCards}</div>
            </div>` : '<p class="ws-empty">All dashboard cards are hidden. Use Customize to show them again.</p>'}
        </div>`;
    }

    /* ---------- Study Plan: plan ---------- */
    function studyGoalFormHtml() {
        const editing = state.studyGoalEditId ? state.profile.studyGoals.find((g) => g.id === state.studyGoalEditId) : null;
        const types = Object.keys(STUDY_GOAL_TYPES).map((t) => `<option value="${t}"${editing && editing.type === t ? " selected" : ""}>${STUDY_GOAL_TYPES[t]}</option>`).join("");
        return `<details class="ws-panel ws-add-box"${editing ? " open" : ""}>
            <summary><i class="fas fa-plus"></i> ${editing ? "Edit study goal" : "Add a custom study goal"}</summary>
            <form data-form="study-goal" style="margin-top:14px" novalidate>
                <div class="ws-form-grid">
                    <label class="ws-field ws-span-2"><span>Goal title</span><input class="ws-input" name="title" maxlength="100" required placeholder="e.g., Finish Thermodynamics chapters" value="${editing ? esc(editing.title) : ""}"></label>
                    <label class="ws-field"><span>Subject</span><select class="ws-select" name="subject">${subjectOptionsHtml(editing ? editing.subject : state.activeSubject)}</select></label>
                    <label class="ws-field"><span>Goal type</span><select class="ws-select" name="type">${types}</select></label>
                    <label class="ws-field"><span>Target amount</span><input class="ws-input" type="number" name="target" min="1" max="100000" step="1" required value="${editing ? editing.target : 6}"></label>
                    <label class="ws-field"><span>Current progress</span><input class="ws-input" type="number" name="current" min="0" max="100000" step="1" value="${editing ? editing.current : 0}"></label>
                    <label class="ws-field ws-span-2"><span>Deadline (optional)</span><input class="ws-input" type="date" name="deadline" value="${editing ? esc(editing.deadline) : ""}"></label>
                </div>
                <div class="ws-form-actions">
                    <button type="submit" class="ws-btn ws-btn-primary"><i class="fas fa-check"></i> ${editing ? "Save goal" : "Add goal"}</button>
                    ${editing ? '<button type="button" class="ws-btn" data-action="sg-cancel">Cancel</button>' : ""}
                </div>
            </form>
        </details>`;
    }

    function studyGoalRowHtml(g, today) {
        const pct = g.done ? 100 : Math.round((g.current / Math.max(1, g.target)) * 100);
        const overdue = !g.done && g.deadline && g.deadline < today;
        return `<article class="ws-goal-card${g.done ? " done" : ""}">
            <div class="ws-goal-top">
                <b>${esc(g.title)}</b>
                <span class="ws-pill${g.done ? " green" : overdue ? " rose" : ""}">${g.done ? "Done" : STUDY_GOAL_TYPES[g.type]}</span>
            </div>
            <div class="ws-goal-meta">
                <span><i class="ws-dot" style="display:inline-block;width:7px;height:7px;border-radius:50%;margin-right:5px;background:${SUBJECT_COLORS[g.subject] || "#f97316"}"></i>${esc(g.subject)}</span>
                <span>${g.current}/${g.target} · ${pct}%</span>
                ${g.deadline ? `<span>${overdue ? "Overdue: " : "Due "}${shortDate(g.deadline)}${g.deadline === today ? " (today)" : ""}</span>` : ""}
            </div>
            ${wsProgress(pct, SUBJECT_COLORS[g.subject])}
            <div class="ws-goal-actions">
                ${g.done
                    ? `<button type="button" class="ws-btn ws-btn-sm" data-action="sg-step" data-id="${esc(g.id)}" data-delta="0"><i class="fas fa-rotate-left"></i> Reopen</button>`
                    : `<button type="button" class="ws-btn ws-btn-sm" data-action="sg-step" data-id="${esc(g.id)}" data-delta="1"><i class="fas fa-plus"></i> Add 1</button>
                       <button type="button" class="ws-btn ws-btn-sm ws-btn-soft" data-action="sg-complete" data-id="${esc(g.id)}"><i class="fas fa-check"></i> Complete</button>`}
                <button type="button" class="ws-btn ws-btn-sm" data-action="sg-edit" data-id="${esc(g.id)}"><i class="fas fa-pen"></i> Edit</button>
                <button type="button" class="ws-btn ws-btn-sm ws-btn-danger" data-action="sg-delete" data-id="${esc(g.id)}"><i class="fas fa-trash"></i> Delete</button>
            </div>
        </article>`;
    }

    function planHtml() {
        const p = state.profile;
        const today = todayKey();
        const weekStart = startOfWeek(today);
        const week = buildWeekReport(state.history, weekStart);
        const weekDays = daySeries(weekStart, today);
        const weekHours = weekDays.reduce((sum, d) => sum + d.hours, 0);
        const weekQTarget = p.prefs.weeklyQuestions;
        const weekHTarget = p.prefs.weeklyHours;
        const weekGoalDone = weekDays.reduce((sum, d) => sum + d.goalDone, 0);
        const weekGoalTotal = weekDays.reduce((sum, d) => sum + d.goalTotal, 0);

        const pending = p.studyGoals.filter((g) => !g.done).sort((a, b) => (a.deadline || "9999").localeCompare(b.deadline || "9999"));
        const done = p.studyGoals.filter((g) => g.done);
        const chapters = p.studyGoals.filter((g) => g.type === "chapter");
        const chapterRows = chapters.length
            ? chapters.map((g) => {
                const pct = g.done ? 100 : Math.round((g.current / Math.max(1, g.target)) * 100);
                return `<div class="ws-subject-row">
                    <div class="ws-subject-row-top"><span>${esc(g.title)}</span><b>${g.current}/${g.target} · ${pct}%</b></div>
                    ${wsProgress(pct, SUBJECT_COLORS[g.subject])}
                </div>`;
            }).join("")
            : '<p class="ws-empty">No chapter goals yet. Add a study goal and choose the "Chapter progress" type.</p>';

        return `<div class="ws-stack">
            <section class="ws-panel" aria-label="Weekly targets">
                <div class="ws-panel-head">
                    <div><h3>This week's targets</h3><p>${rangeLabel(weekStart, addDays(weekStart, 6))} · Monday to Sunday</p></div>
                    <button type="button" class="ws-btn ws-btn-sm" data-action="quick" data-target="settings"><i class="fas fa-gear"></i> Edit targets</button>
                </div>
                <div class="ws-grid-2">
                    <div class="ws-subject-row">
                        <div class="ws-subject-row-top"><span>Questions this week</span><b>${fmtNum(week.total)} / ${fmtNum(weekQTarget)}</b></div>
                        ${wsProgress((week.total / Math.max(1, weekQTarget)) * 100)}
                        <small class="ws-muted">Days target hit: ${week.daysHit} of ${Math.max(1, dayDiff(weekStart, today) + 1)} so far</small>
                    </div>
                    <div class="ws-subject-row">
                        <div class="ws-subject-row-top"><span>Study hours this week</span><b>${fmtHours(weekHours)} / ${weekHTarget}h</b></div>
                        ${wsProgress((weekHours / Math.max(1, weekHTarget)) * 100)}
                        <small class="ws-muted">${weekGoalTotal ? `Goals completed: ${weekGoalDone} of ${weekGoalTotal} planned` : "Study time counts completed goals and focus sessions."}</small>
                    </div>
                </div>
            </section>

            ${studyGoalFormHtml()}

            <section class="ws-panel" aria-label="Custom study goals">
                <div class="ws-panel-head">
                    <div><h3>Study goals</h3><p>Plan chapters, theory, question practice and revision. Update progress as you go.</p></div>
                    <span class="ws-pill orange">${pending.length} pending · ${done.length} done</span>
                </div>
                <div class="ws-card-list">
                    ${pending.length || done.length
                        ? [...pending, ...done].map((g) => studyGoalRowHtml(g, today)).join("")
                        : '<p class="ws-empty">No custom study goals yet. Use the form above to plan your next chapter or revision block.</p>'}
                </div>
            </section>

            <div class="ws-grid-2">
                <section class="ws-panel" aria-label="Chapter-wise progress">
                    <div class="ws-panel-head"><div><h3>Chapter-wise progress</h3><p>Progress on your chapter goals.</p></div></div>
                    <div class="ws-subject-bars">${chapterRows}</div>
                </section>
                <section class="ws-panel" aria-label="Study history summary">
                    <div class="ws-panel-head"><div><h3>Missed days and history</h3><p>Missed days are data, not failure. The calendar and heatmap live in Analytics.</p></div></div>
                    <div class="ws-record-grid">
                        <div class="ws-record"><b>${getMissedDays(state.history, p.joinedDate, today).length}</b><small>Missed days since you joined</small></div>
                        <div class="ws-record"><b>${state.history.filter((h) => h.completed).length}</b><small>Days target reached</small></div>
                    </div>
                    <div class="ws-form-actions">
                        <button type="button" class="ws-btn ws-btn-sm" data-action="quick" data-target="calendar"><i class="fas fa-calendar-days"></i> Open calendar</button>
                    </div>
                </section>
            </div>
        </div>`;
    }

    /* ---------- Study Plan: focus timer ---------- */
    function timerHtml() {
        const p = state.profile;
        const today = todayKey();
        const t = state.timer;
        const total = timerTotalSeconds();
        const pct = clamp(((total - t.remaining) / Math.max(1, total)) * 100, 0, 100);
        const paused = !t.running && t.remaining < total && t.remaining > 0;
        const todayFocus = focusFor(today);
        const weekStart = startOfWeek(today);
        const weekMinutes = daySeries(weekStart, today).reduce((sum, d) => sum + d.focusMinutes, 0);
        const allMinutes = (p.focusLog || []).reduce((sum, s) => sum + s.minutes, 0);
        const sessions = [...(p.focusLog || [])].slice(-14).reverse();
        const sessionRows = sessions.length
            ? sessions.map((s) => `<div class="ws-row">
                <span class="ws-row-icon amber"><i class="fas fa-stopwatch"></i></span>
                <div class="ws-row-main"><b>${s.minutes} min · ${esc(s.subject)}</b><small>${s.date === today ? "Today" : shortDate(s.date)}</small></div>
              </div>`).join("")
            : '<p class="ws-empty">No focus sessions yet. Start the timer and finish one session to record it here.</p>';
        const subject = t.subject && SUBJECTS.includes(t.subject) ? t.subject : state.activeSubject;

        return `<div class="ws-stack">
            <section class="ws-panel ws-timer-panel" aria-label="Focus timer">
                <div class="ws-panel-head">
                    <div><h3>Focus timer</h3><p>Finish a focus session to earn +${FOCUS_XP} XP, +${FOCUS_COINS} coins and record the time in your history.</p></div>
                    <div class="ws-head-tools">
                        <button type="button" id="chPomoFs" class="ws-btn ws-btn-sm" data-action="timer-fullscreen"><i class="fas fa-expand"></i><span>Focus mode</span></button>
                        <div class="mode-chip ${t.mode}" id="chPomoChip"><i class="fas fa-mug-hot"></i> ${t.mode === "focus" ? "Focus" : "Break"}</div>
                    </div>
                </div>
                <div class="ws-timer-layout">
                    <div class="ws-timer-main">
                        <div class="ws-timer-modes" role="group" aria-label="Timer mode">
                            <button type="button" class="${t.mode === "focus" ? "active" : ""}" data-action="timer-mode" data-mode="focus">Focus · ${p.pomodoro.focus} min</button>
                            <button type="button" class="${t.mode === "break" ? "active" : ""}" data-action="timer-mode" data-mode="break">Break · ${p.pomodoro.break} min</button>
                        </div>
                        <div class="pomo-ring">
                            ${ringHtml(pct, 172, 12, `<b class="pomo-time" id="chPomoTime">${formatClock(t.remaining)}</b><small id="chPomoState">${t.running ? "Running" : paused ? "Paused" : t.mode === "focus" ? "Focus" : "Break"}</small>`, "chPomoRing", "ringGradPomo")}
                        </div>
                        <div class="ws-timer-actions">
                            <button type="button" class="ws-btn ws-btn-primary" id="chPomoToggle" data-action="timer-toggle">${t.running ? '<i class="fas fa-pause"></i> Pause' : `<i class="fas fa-play"></i> ${paused ? "Resume" : "Start"}`}</button>
                            <button type="button" class="ws-btn" data-action="timer-reset"><i class="fas fa-rotate-left"></i> Reset</button>
                        </div>
                        <button type="button" class="ws-btn fs-exit" data-action="timer-fullscreen"><i class="fas fa-compress"></i> Exit focus mode</button>
                        <p class="ws-muted" style="text-align:center">Sound is ${p.prefs.sound ? "on" : "off"}. A long break of ${p.pomodoro.longBreak} min comes after every ${p.pomodoro.longEvery} sessions. Change these in Profile → Settings.</p>
                    </div>
                    <div class="ws-timer-side">
                        <label class="ws-field"><span>Subject for this session</span>
                            <select class="ws-select" id="chTimerSubject">${subjectOptionsHtml(subject)}</select>
                        </label>
                        <div class="ws-timer-stat-row">
                            <div class="ws-timer-stat"><b>${fmtMinutes(todayFocus.minutes)}</b><small>Focus today</small></div>
                            <div class="ws-timer-stat"><b>${todayFocus.sessions}</b><small>Sessions today</small></div>
                            <div class="ws-timer-stat"><b>${fmtMinutes(weekMinutes)}</b><small>Focus this week</small></div>
                            <div class="ws-timer-stat"><b>${fmtMinutes(allMinutes)}</b><small>Focus all time</small></div>
                        </div>
                        <div>
                            <div class="ws-panel-head" style="margin-bottom:8px"><div><h3>Session history</h3><p>Latest focus sessions</p></div></div>
                            <div class="ws-session-list">${sessionRows}</div>
                        </div>
                    </div>
                </div>
            </section>
        </div>`;
    }

    /* ---------- Study Plan: revision ---------- */
    function revisionHtml() {
        const p = state.profile;
        const today = todayKey();
        const editing = state.revEditId ? p.revision.find((r) => r.id === state.revEditId) : null;
        const items = [...p.revision].sort((a, b) => a.due.localeCompare(b.due));
        const overdue = items.filter((r) => r.due < today);
        const dueToday = items.filter((r) => r.due === today);
        const upcoming = items.filter((r) => r.due > today);
        const totalRevisions = items.reduce((sum, r) => sum + r.revisedCount, 0);

        const rowHtml = (r) => {
            const isOverdue = r.due < today;
            return `<article class="ws-goal-card">
                <div class="ws-goal-top">
                    <b>${esc(r.topic)}</b>
                    <span class="ws-pill${isOverdue ? " rose" : r.due === today ? " amber" : ""}">${dueLabel(r.due, today)}</span>
                </div>
                <div class="ws-goal-meta">
                    <span><i class="ws-dot" style="display:inline-block;width:7px;height:7px;border-radius:50%;margin-right:5px;background:${SUBJECT_COLORS[r.subject] || "#fb923c"}"></i>${esc(r.subject)}</span>
                    <span>Revised ${r.revisedCount} ${r.revisedCount === 1 ? "time" : "times"}</span>
                    <span>Next gap: ${p.prefs.spaced ? REVISION_STEPS[Math.min(r.step, REVISION_STEPS.length - 1)] : 7} days</span>
                </div>
                <div class="ws-goal-actions">
                    <button type="button" class="ws-btn ws-btn-sm ws-btn-soft" data-action="rev-revise" data-id="${esc(r.id)}"><i class="fas fa-check"></i> Mark revised</button>
                    <button type="button" class="ws-btn ws-btn-sm" data-action="rev-edit" data-id="${esc(r.id)}"><i class="fas fa-pen"></i> Edit</button>
                    <button type="button" class="ws-btn ws-btn-sm ws-btn-danger" data-action="rev-delete" data-id="${esc(r.id)}"><i class="fas fa-trash"></i> Delete</button>
                </div>
            </article>`;
        };

        const group = (title, list) => list.length ? `<div><h4 class="ws-group-title">${title} (${list.length})</h4><div class="ws-card-list">${list.map(rowHtml).join("")}</div></div>` : "";

        return `<div class="ws-stack">
            <section class="ws-panel" aria-label="Revision summary">
                <div class="ws-panel-head">
                    <div><h3>Revision planner</h3><p>${p.prefs.spaced ? "Spaced repetition is on. Each revision pushes the next date further out: 1, 3, 7, 14, 30, then 60 days." : "Spaced repetition is off. A revised topic comes back after 7 days."}</p></div>
                    <button type="button" class="ws-btn ws-btn-sm" data-action="quick" data-target="settings"><i class="fas fa-gear"></i> Reminder settings</button>
                </div>
                <div class="ws-kpi-strip">
                    <article class="ws-kpi"><span class="ws-kpi-icon rose"><i class="fas fa-triangle-exclamation"></i></span><div><b>${overdue.length}</b><small>Overdue topics</small></div></article>
                    <article class="ws-kpi"><span class="ws-kpi-icon amber"><i class="fas fa-calendar-day"></i></span><div><b>${dueToday.length}</b><small>Due today</small></div></article>
                    <article class="ws-kpi"><span class="ws-kpi-icon"><i class="fas fa-calendar-plus"></i></span><div><b>${upcoming.length}</b><small>Upcoming</small></div></article>
                    <article class="ws-kpi"><span class="ws-kpi-icon green"><i class="fas fa-rotate"></i></span><div><b>${totalRevisions}</b><small>Total revisions done</small></div></article>
                </div>
            </section>

            <details class="ws-panel ws-add-box"${editing ? " open" : ""}>
                <summary><i class="fas fa-plus"></i> ${editing ? "Edit revision topic" : "Add a topic for revision"}</summary>
                <form data-form="revision-save" style="margin-top:14px" novalidate>
                    <div class="ws-form-grid">
                        <label class="ws-field ws-span-2"><span>Topic</span><input class="ws-input" name="topic" maxlength="100" required placeholder="e.g., Rotational motion formulas" value="${editing ? esc(editing.topic) : ""}"></label>
                        <label class="ws-field"><span>Subject</span><select class="ws-select" name="subject">${subjectOptionsHtml(editing ? editing.subject : state.activeSubject)}</select></label>
                        <label class="ws-field"><span>First revision date</span><input class="ws-input" type="date" name="due" required value="${editing ? esc(editing.due) : addDays(today, 1)}"></label>
                    </div>
                    <div class="ws-form-actions">
                        <button type="submit" class="ws-btn ws-btn-primary"><i class="fas fa-check"></i> ${editing ? "Save topic" : "Add topic"}</button>
                        ${editing ? '<button type="button" class="ws-btn" data-action="rev-cancel">Cancel</button>' : ""}
                    </div>
                </form>
            </details>

            <section class="ws-panel" aria-label="Revision list">
                <div class="ws-panel-head"><div><h3>Your revision list</h3><p>Select "Mark revised" when you finish a revision. The next date is set for you.</p></div></div>
                ${items.length
                    ? `<div class="ws-stack">${group("Overdue", overdue)}${group("Due today", dueToday)}${group("Upcoming", upcoming)}</div>`
                    : '<p class="ws-empty">No revision topics yet. Add a topic above and set its first revision date.</p>'}
            </section>
        </div>`;
    }

    /* ---------- Study Plan: notes ---------- */
    function notesHtml() {
        const p = state.profile;
        const editing = state.noteEditId ? p.notes.find((n) => n.id === state.noteEditId) : null;
        const notes = [...p.notes].sort((a, b) => b.updatedAt - a.updatedAt);
        const rows = notes.map((n) => `<article class="ws-goal-card" data-note-item data-search="${esc(`${n.title} ${n.subject} ${n.body}`.toLowerCase())}">
            <div class="ws-goal-top">
                <b>${esc(n.title)}</b>
                <span class="ws-pill">${esc(n.subject)}</span>
            </div>
            <div class="ws-goal-meta"><span>Updated ${shortDate(toKey(new Date(n.updatedAt)))}</span></div>
            ${n.body ? `<p class="ws-note-body">${esc(n.body)}</p>` : ""}
            <div class="ws-goal-actions">
                <button type="button" class="ws-btn ws-btn-sm" data-action="note-edit" data-id="${esc(n.id)}"><i class="fas fa-pen"></i> Edit</button>
                <button type="button" class="ws-btn ws-btn-sm ws-btn-danger" data-action="note-delete" data-id="${esc(n.id)}"><i class="fas fa-trash"></i> Delete</button>
            </div>
        </article>`).join("");

        return `<div class="ws-stack">
            <details class="ws-panel ws-add-box"${editing ? " open" : ""}>
                <summary><i class="fas fa-plus"></i> ${editing ? "Edit note" : "Write a study note"}</summary>
                <form data-form="note-save" style="margin-top:14px" novalidate>
                    <div class="ws-form-grid">
                        <label class="ws-field"><span>Title</span><input class="ws-input" name="title" maxlength="80" required placeholder="e.g., Electrostatics formula sheet" value="${editing ? esc(editing.title) : ""}"></label>
                        <label class="ws-field"><span>Subject</span><select class="ws-select" name="subject">${subjectOptionsHtml(editing ? editing.subject : state.activeSubject)}</select></label>
                        <label class="ws-field ws-span-2"><span>Note</span><textarea class="ws-textarea" name="body" maxlength="4000" rows="5" placeholder="Write formulas, doubts, or a short summary.">${editing ? esc(editing.body) : ""}</textarea></label>
                    </div>
                    <div class="ws-form-actions">
                        <button type="submit" class="ws-btn ws-btn-primary"><i class="fas fa-check"></i> ${editing ? "Save note" : "Save note"}</button>
                        ${editing ? '<button type="button" class="ws-btn" data-action="note-cancel">Cancel</button>' : ""}
                    </div>
                </form>
            </details>

            <section class="ws-panel" aria-label="Study notes">
                <div class="ws-panel-head"><div><h3>Personal study notes</h3><p>Short notes for formulas, doubts and key points. Notes stay private in your account.</p></div><span class="ws-pill">${notes.length} ${notes.length === 1 ? "note" : "notes"}</span></div>
                <div class="ws-search-row">
                    <input class="ws-input" type="search" id="wsNoteSearch" placeholder="Search notes by title, subject or text" aria-label="Search notes">
                    <select class="ws-select" id="wsNoteSubjectFilter" style="max-width:180px" aria-label="Filter notes by subject">
                        <option value="">All subjects</option>${SUBJECTS.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join("")}
                    </select>
                </div>
                ${notes.length ? `<div class="ws-card-list" id="wsNoteList">${rows}</div><p class="ws-muted" id="wsNoteNoMatch" hidden style="margin-top:10px">No notes match your search.</p>` : '<p class="ws-empty">No notes yet. Write your first note above.</p>'}
            </section>
        </div>`;
    }

    function studyHtml() {
        if (state.studyTab === "timer") return timerHtml();
        if (state.studyTab === "revision") return revisionHtml();
        if (state.studyTab === "notes") return notesHtml();
        return planHtml();
    }
    /* ---------- Goals: 100 Questions Challenge, missions, achievements ---------- */
    function trackerPanelHtml() {
        const p = state.profile;
        const log = state.log;
        const progress = clamp(Math.round((log.total / Math.max(1, p.target)) * 100), 0, 100);
        const remaining = Math.max(0, p.target - log.total);
        const currentCount = log.subjects[state.activeSubject] || 0;
        const stepLabel = `${state.amount} ${state.amount === 1 ? "question" : "questions"}`;
        const subjectTabs = SUBJECTS.map((s) => `<button type="button" class="subject${state.activeSubject === s ? " active" : ""}" data-action="pick-subject" data-subject="${esc(s)}">${esc(s)}<b>${log.subjects[s] || 0}</b></button>`).join("");
        const quickButtons = QUICK_AMOUNTS.map((n) => `<button type="button" class="quick${state.amount === n ? " active" : ""}" data-action="set-amount" data-amount="${n}">+${n}</button>`).join("");
        return `<section class="ws-panel tracker-panel" id="secTracker">
            <div class="section-heading">
                <div><h3>Question tracker</h3><p class="ch-muted small">Pick a subject, then add the questions you solved today.</p></div>
                <span class="pill ${remaining === 0 ? "green" : "amber"}">${remaining === 0 ? "Target reached" : `${remaining} to go`}</span>
            </div>
            <div class="tracker-progress">
                <div class="tracker-progress-top"><span>Daily target</span><b>${log.total} / ${p.target} questions</b></div>
                <div class="progress-track" role="progressbar" aria-label="Daily question target" aria-valuemin="0" aria-valuemax="${p.target}" aria-valuenow="${log.total}"><div style="width:${progress}%"></div></div>
            </div>
            <div class="subject-tabs">${subjectTabs}</div>
            <div class="counter-area">
                <div><span class="counter-label">${esc(state.activeSubject)} · questions solved today</span><h2 class="counter-count" id="chSubjectCount">${currentCount}</h2><p class="ch-muted">Press + to add ${stepLabel}. Press − to remove ${stepLabel}.</p></div>
                <div class="counter-controls">
                    <button type="button" class="counter-btn" data-action="count-minus" aria-label="Remove ${state.amount} questions from ${esc(state.activeSubject)}" ${currentCount === 0 ? "disabled" : ""}><i class="fas fa-minus"></i></button>
                    <div class="amount ws-step"><small>Step</small><b>${state.amount}</b></div>
                    <button type="button" class="counter-btn add" data-action="count-plus" aria-label="Add ${state.amount} questions to ${esc(state.activeSubject)}"><i class="fas fa-plus"></i></button>
                </div>
            </div>
            <div class="quick-add">
                <span>Amount per click</span>${quickButtons}
                <span class="ws-quick-custom"><input type="number" id="chCustomAmount" min="1" max="500" step="1" placeholder="Custom" aria-label="Custom number of questions"><button type="button" class="ws-btn ws-btn-sm" data-action="count-custom"><i class="fas fa-plus"></i> Add</button></span>
                ${currentCount > 0 ? `<button type="button" class="ws-btn ws-btn-sm" data-action="count-reset"><i class="fas fa-rotate-left"></i> Set ${esc(state.activeSubject)} to 0</button>` : ""}
                <span class="saving" id="chSaving">${state.saving ? "Saving…" : "Saves to your account"}</span>
            </div>
        </section>`;
    }

    function missionsPanelHtml() {
        const today = todayKey();
        const p = state.profile;
        const log = state.log;
        const weekStart = startOfWeek(today);
        const weekReport = buildWeekReport(state.history, weekStart);
        const daily = missionDayFor(today, p).missions;
        const weekly = weeklyDayFor(weekStart, p).missions;

        const dailyRows = daily.map((m) => {
            const value = Math.min(missionProgress(m, log), m.target);
            const done = value >= m.target;
            const width = m.target ? (value / m.target) * 100 : 0;
            return `<div class="ws-mission${m.claimed ? " claimed" : done ? " done" : ""}">
                <div class="ws-mission-main">
                    <b>${esc(m.title)}</b>
                    <small>${value}/${m.target} · +${m.xp} XP · +${m.coins} coins</small>
                    ${wsProgress(width)}
                </div>
                ${m.claimed
                    ? '<span class="ws-pill green"><i class="fas fa-check"></i> Claimed</span>'
                    : `<button type="button" class="ws-btn ws-btn-sm${done ? " ws-btn-soft" : ""}" data-action="claim-mission" data-id="${esc(m.id)}" ${done ? "" : "disabled"}>${done ? "Claim" : "Locked"}</button>`}
            </div>`;
        }).join("");

        const weeklyRows = weekly.map((m) => {
            const value = Math.min(weeklyMissionProgress(m, weekReport), m.target);
            const done = value >= m.target;
            const width = m.target ? (value / m.target) * 100 : 0;
            const unit = m.type === "days" ? "days" : m.type === "pomodoro" ? "sessions" : "questions";
            return `<div class="ws-mission${m.claimed ? " claimed" : done ? " done" : ""}">
                <div class="ws-mission-main">
                    <b>${esc(m.title)}</b>
                    <small>${value}/${m.target} ${unit} · +${m.xp} XP · +${m.coins} coins</small>
                    ${wsProgress(width)}
                </div>
                ${m.claimed
                    ? '<span class="ws-pill green"><i class="fas fa-check"></i> Claimed</span>'
                    : `<button type="button" class="ws-btn ws-btn-sm${done ? " ws-btn-soft" : ""}" data-action="claim-weekly" data-id="${esc(m.id)}" ${done ? "" : "disabled"}>${done ? "Claim" : "Locked"}</button>`}
            </div>`;
        }).join("");

        return `<section class="ws-panel" aria-label="Daily and weekly missions">
            <div class="ws-panel-head"><div><h3>Missions</h3><p>Complete real study tasks, then claim your bonus XP and coins. Daily missions reset each day. Weekly missions reset on Monday.</p></div></div>
            <div class="ws-grid-2">
                <div>
                    <h4 class="ws-group-title">Today's missions (${daily.filter((m) => m.claimed).length}/${daily.length} claimed)</h4>
                    <div class="ws-mission-list">${dailyRows}</div>
                </div>
                <div>
                    <h4 class="ws-group-title">This week's missions (ends ${shortDate(addDays(weekStart, 6))})</h4>
                    <div class="ws-mission-list">${weeklyRows}</div>
                </div>
            </div>
        </section>`;
    }

    function weeklyReportPanelHtml() {
        const today = todayKey();
        const p = state.profile;
        const weekStart = startOfWeek(today);
        const report = buildWeekReport(state.history, weekStart);
        const days = daySeries(weekStart, today);
        const weekHours = days.reduce((sum, d) => sum + d.hours, 0);
        const trendText = report.trend === null
            ? (report.total > 0 ? "First week with data" : "No data yet")
            : report.trend >= 0 ? `${report.trend}% ahead of last week` : `${Math.abs(report.trend)}% behind last week`;
        const subjectRows = SUBJECTS.map((s) => {
            const value = report.subjects[s] || 0;
            const pct = report.total ? Math.round((value / report.total) * 100) : 0;
            return `<div class="ws-subject-row">
                <div class="ws-subject-row-top"><span><i class="ws-dot" style="background:${SUBJECT_COLORS[s]}"></i>${esc(s)}</span><b>${value} · ${pct}%</b></div>
                ${wsProgress(pct, SUBJECT_COLORS[s])}
            </div>`;
        }).join("");
        return `<section class="ws-panel" aria-label="Weekly challenge report">
            <div class="ws-panel-head">
                <div><h3>Weekly report</h3><p>${rangeLabel(weekStart, addDays(weekStart, 6))} · Monday to Sunday</p></div>
                <span class="ws-pill ${report.daysHit >= 7 ? "green" : "orange"}">${report.daysHit}/7 days target hit</span>
            </div>
            <div class="ws-kpi-strip">
                <article class="ws-kpi"><span class="ws-kpi-icon"><i class="fas fa-pen-to-square"></i></span><div><b>${fmtNum(report.total)}</b><small>Questions vs weekly target ${fmtNum(p.prefs.weeklyQuestions)}</small></div></article>
                <article class="ws-kpi"><span class="ws-kpi-icon amber"><i class="fas fa-clock"></i></span><div><b>${fmtHours(weekHours)}h</b><small>Study time vs ${p.prefs.weeklyHours}h target</small></div></article>
                <article class="ws-kpi"><span class="ws-kpi-icon green"><i class="fas fa-fire"></i></span><div><b>${report.bestDay ? report.bestDay.total : 0}</b><small>Best day${report.bestDay ? ` · ${shortDate(report.bestDay.date)}` : ""}</small></div></article>
                <article class="ws-kpi"><span class="ws-kpi-icon neutral"><i class="fas fa-arrow-trend-up"></i></span><div><b>${report.trend === null ? "—" : `${report.trend >= 0 ? "+" : ""}${report.trend}%`}</b><small>${esc(trendText)}</small></div></article>
            </div>
            <div class="ws-subject-bars" style="margin-top:14px">${subjectRows}</div>
        </section>`;
    }

    function challengePanelHtml() {
        const p = state.profile;
        const today = todayKey();
        const info = p.challenge ? challengeProgress(p.challenge, state.history, today) : null;
        const active = p.challenge && info
            ? `<div class="active-challenge">
                <div class="active-head">
                    <div><b>${esc(p.challenge.title)}</b><small>Started ${shortDate(p.challenge.startDate)} · ends ${shortDate(info.end)}</small></div>
                    <span class="pill ${info.complete ? "green" : "amber"}">${info.complete ? "Complete" : `Day ${info.dayNumber} of ${p.challenge.days}`}</span>
                </div>
                <div class="progress-track"><div style="width:${info.percent}%"></div></div>
                <div class="progress-foot"><span>${info.hit} of ${p.challenge.days} ${p.challenge.days === 1 ? "day" : "days"} hit</span><span>${info.complete ? "You finished the challenge." : `${info.remaining} more days to hit`}</span></div>
                <div class="ws-day-dots" style="margin-top:12px" aria-label="Challenge day history">
                    ${challengeHistoryDays(p.challenge, state.history, today).map((d) => `<span class="ws-day-dot ${d.hit ? "hit" : (d.date < today ? "miss" : "")}${d.today ? " today" : ""}" title="${d.date}: ${d.hit ? "target hit" : d.date < today ? "missed" : "today"}">${Number(d.date.slice(8, 10))}</span>`).join("")}
                </div>
                <button type="button" class="ghost-btn" data-action="cancel-challenge" style="margin-top:12px"><i class="fas fa-trash"></i> Cancel challenge</button>
            </div>`
            : '<p class="ws-empty" style="margin-bottom:14px">No active challenge. Choose a preset below. A challenge counts the days you hit your daily target.</p>';
        const presets = CHALLENGE_PRESETS.map((preset) => {
            const isActive = p.challenge && p.challenge.id === preset.id;
            return `<div class="ws-goal-card${isActive ? " done" : ""}">
                <div class="ws-goal-top"><b>${esc(preset.title)}</b><span class="ws-pill">${preset.days} days</span></div>
                <div class="ws-goal-meta"><span>${esc(preset.description)} Starts today.</span></div>
                <div class="ws-goal-actions">
                    <button type="button" class="ws-btn ws-btn-sm${isActive ? "" : " ws-btn-soft"}" data-action="start-challenge" data-id="${preset.id}" ${isActive ? "disabled" : ""}>${isActive ? "Active" : p.challenge ? "Switch to this" : "Start challenge"}</button>
                </div>
            </div>`;
        }).join("");
        const missed = getMissedDays(state.history, p.joinedDate, today);
        return `<section class="ws-panel" aria-label="Challenges">
            <div class="ws-panel-head"><div><h3>Challenge presets</h3><p>Pick a 3, 7, 14, or 30-day challenge. Each day you hit your target counts. Daily progress and missed days stay in your history.</p></div></div>
            ${active}
            <div class="ws-grid-2" style="margin-top:14px">${presets}</div>
            <p class="ws-muted" style="margin-top:12px">Missed days since you joined: <b style="color:var(--ws-text)">${missed.length}</b>. Keep going. One small session restarts the habit.</p>
        </section>`;
    }

    function badgesHtml() {
        const p = state.profile;
        const metrics = studyMetrics();
        const earned = earnedBadges(metrics);
        const rows = BADGES.map((b) => {
            const unlocked = earned.includes(b.id) || p.badges.includes(b.id);
            return `<div class="ws-badge${unlocked ? " unlocked" : ""}">
                <div class="ws-badge-icon"><i class="fas ${unlocked ? "fa-award" : "fa-lock"}"></i></div>
                <div><b>${esc(b.name)}</b><small>${esc(b.description)}</small><span class="ws-pill ${unlocked ? "green" : ""}">${unlocked ? "Unlocked" : "Locked"}</span></div>
            </div>`;
        }).join("");
        return `<section class="ws-panel" id="secAchievements" aria-label="Achievements">
            <div class="ws-panel-head"><div><h3>Achievements</h3><p>Badges unlock from real study work and sync across devices. Questions solved: ${fmtNum(metrics.totalQuestions)} · Focus hours: ${fmtHours(metrics.focusMinutes / 60)} · Target days: ${metrics.targetsReached}</p></div>
            <span class="ws-pill orange">${earned.length}/${BADGES.length} unlocked</span></div>
            <div class="ws-badge-grid">${rows}</div>
        </section>`;
    }

    function goalsHtml() {
        const today = todayKey();
        const p = state.profile;
        const log = state.log;
        const progress = clamp(Math.round((log.total / Math.max(1, p.target)) * 100), 0, 100);
        const remaining = Math.max(0, p.target - log.total);
        return `<div class="ws-stack">
            <section class="ws-challenge-hero" id="secChallenge">
                <div class="ws-challenge-hero-copy">
                    <span class="eyebrow">100 Questions Challenge</span>
                    <h3>${log.total} / ${p.target} questions today</h3>
                    <p>${remaining === 0
                        ? "Target reached. Every extra question adds to your weekly report."
                        : `Solve ${remaining} more ${remaining === 1 ? "question" : "questions"} to hit today's target and protect your streak.`}</p>
                    <div class="ws-form-actions">
                        <button type="button" class="ws-btn ws-btn-primary" data-action="quick" data-target="quick-add"><i class="fas fa-plus"></i> Quick add questions</button>
                        <button type="button" class="ws-btn" data-action="quick" data-target="settings"><i class="fas fa-bullseye"></i> Change daily target</button>
                    </div>
                </div>
                ${ringHtml(progress, 132, 10, `<b>${progress}%</b><small>${log.total}/${p.target}</small>`, "", "ringGradGoals")}
            </section>
            ${trackerPanelHtml()}
            ${weeklyReportPanelHtml()}
            ${missionsPanelHtml()}
            ${challengePanelHtml()}
            ${badgesHtml()}
        </div>`;
    }

    /* ---------- Analytics ---------- */
    function analyticsRange() {
        const today = todayKey();
        const a = state.analytics;
        let from;
        let to;
        if (a.range === "custom" && isDateKey(a.from) && isDateKey(a.to)) {
            from = a.from <= a.to ? a.from : a.to;
            to = a.from <= a.to ? a.to : a.from;
        } else {
            const days = [7, 30, 90].includes(Number(a.range)) ? Number(a.range) : 7;
            to = today;
            from = addDays(today, -(days - 1));
        }
        if (from > today) from = today;
        if (to > today) to = today;
        if (dayDiff(from, to) > 366) from = addDays(to, -366);
        return { from, to, days: dayDiff(from, to) + 1 };
    }

    function streakRuns(history) {
        const days = [...new Set(history.filter((h) => h.completed).map((h) => h.date))].sort();
        const runs = [];
        let run = [];
        for (const d of days) {
            if (run.length && dayDiff(run[run.length - 1], d) !== 1) {
                runs.push({ start: run[0], end: run[run.length - 1], len: run.length });
                run = [];
            }
            run.push(d);
        }
        if (run.length) runs.push({ start: run[0], end: run[run.length - 1], len: run.length });
        return runs.sort((a, b) => b.len - a.len || b.end.localeCompare(a.end));
    }

    function recordsData() {
        const history = state.history;
        const best = history.reduce((top, h) => (!top || h.total > top.total ? h : top), null);
        const weeks = {};
        history.forEach((h) => {
            const w = startOfWeek(h.date);
            weeks[w] = (weeks[w] || 0) + h.total;
        });
        const weekKeys = Object.keys(weeks).sort();
        const bestWeekKey = weekKeys.reduce((top, w) => (top === "" || weeks[w] > weeks[top] ? w : top), "");
        const focusDays = Object.keys(state.focusIndex);
        const bestFocusKey = focusDays.reduce((top, d) => (top === "" || state.focusIndex[d].minutes > state.focusIndex[top].minutes ? d : top), "");
        const runs = streakRuns(history);
        return {
            best,
            bestWeekKey,
            bestWeekTotal: bestWeekKey ? weeks[bestWeekKey] : 0,
            longest: runs.length ? runs[0].len : 0,
            runs,
            bestFocusKey,
            bestFocusMinutes: bestFocusKey ? state.focusIndex[bestFocusKey].minutes : 0
        };
    }

    function analyticsHtml() {
        const today = todayKey();
        const p = state.profile;
        const range = analyticsRange();
        const series = daySeries(range.from, range.to);
        const elapsed = Math.max(1, series.length);
        const totals = series.reduce((acc, d) => {
            acc.questions += d.questions;
            acc.hours += d.hours;
            acc.focusMinutes += d.focusMinutes;
            acc.sessions += d.sessions;
            acc.completed += d.completed ? 1 : 0;
            acc.active += (d.questions > 0 || d.hours > 0) ? 1 : 0;
            return acc;
        }, { questions: 0, hours: 0, focusMinutes: 0, sessions: 0, completed: 0, active: 0 });
        const goalPct = Math.round((totals.completed / elapsed) * 100);
        const consistency = Math.min(100, Math.round((totals.active / elapsed) * 100));
        const hasData = totals.questions > 0 || totals.hours > 0 || totals.focusMinutes > 0;
        const subjectTotals = SUBJECTS.map((s) => ({
            name: s,
            value: series.reduce((sum, d) => sum + (d.subjects[s] || 0), 0)
        })).filter((x) => x.value > 0);
        const subjectSum = subjectTotals.reduce((sum, x) => sum + x.value, 0);
        const records = recordsData();
        const a = state.analytics;
        const rangeButtons = [7, 30, 90].map((n) => `<button type="button" class="ws-range${Number(a.range) === n ? " active" : ""}" data-action="set-range" data-range="${n}">Last ${n} days</button>`).join("");
        const customOpen = a.range === "custom";
        const missed = getMissedDays(state.history, p.joinedDate, today);
        const limit = state.historyLimit || 30;
        const rows = state.history.slice(0, limit).map((h) => `<div class="history-item">
            <div class="ch-history-date"><b>${weekdayShort(h.date)}</b><small>${esc(h.date)}</small></div>
            <div class="history-bar"><div style="width:${Math.min(100, (h.total / Math.max(1, p.target)) * 100)}%"></div></div>
            <b>${h.total}/${p.target}</b>
            <span class="${h.completed ? "status done" : "status"}">${h.completed ? "Completed" : "Missed"}</span>
            ${h.date === today
                ? "<span></span>"
                : `<button type="button" class="edit-day-btn" data-action="edit-day" data-date="${esc(h.date)}"><i class="fas fa-pen"></i> Edit</button>`}
        </div>`).join("");

        const subjectDonut = subjectTotals.length
            ? `<div class="ws-donut-wrap">
                <div class="ws-donut-box"><canvas id="wsSubjectChart" aria-label="Questions by subject"></canvas></div>
                <div class="ws-subject-bars">
                    ${subjectTotals.map((x) => `<div class="ws-subject-row">
                        <div class="ws-subject-row-top"><span><i class="ws-dot" style="background:${SUBJECT_COLORS[x.name]}"></i>${esc(x.name)}</span><b>${fmtNum(x.value)} · ${subjectSum ? Math.round((x.value / subjectSum) * 100) : 0}%</b></div>
                        ${wsProgress(subjectSum ? (x.value / subjectSum) * 100 : 0, SUBJECT_COLORS[x.name])}
                    </div>`).join("")}
                </div>
            </div>`
            : '<p class="ws-empty">No subject data in this range yet. Log questions to see subject performance.</p>';

        return `<div class="ws-stack">
            <section class="ws-panel">
                <div class="ws-analytics-head">
                    <div><h3 style="margin:0;font-size:1.05rem;font-weight:700">Study analytics</h3><p class="ws-muted" style="margin-top:3px">${rangeLabel(range.from, range.to)} · ${range.days} ${range.days === 1 ? "day" : "days"}</p></div>
                    <div class="ws-range-tabs">
                        ${rangeButtons}
                        <button type="button" class="ws-range${customOpen ? " active" : ""}" data-action="set-range" data-range="custom">Custom range</button>
                    </div>
                </div>
                ${customOpen ? `<form data-form="custom-range" class="ws-range-custom" style="margin-top:12px">
                    <label class="ws-field"><span>From</span><input class="ws-input" type="date" id="wsRangeFrom" value="${esc(a.from || addDays(today, -13))}" max="${today}"></label>
                    <label class="ws-field"><span>To</span><input class="ws-input" type="date" id="wsRangeTo" value="${esc(a.to || today)}" max="${today}"></label>
                    <button type="submit" class="ws-btn ws-btn-sm ws-btn-soft"><i class="fas fa-filter"></i> Apply range</button>
                </form>` : ""}
                <div class="ws-kpi-strip" style="margin-top:16px">
                    <article class="ws-kpi"><span class="ws-kpi-icon"><i class="fas fa-pen-to-square"></i></span><div><b>${fmtNum(totals.questions)}</b><small>Questions solved</small></div></article>
                    <article class="ws-kpi"><span class="ws-kpi-icon amber"><i class="fas fa-clock"></i></span><div><b>${fmtHours(totals.hours)}h</b><small>Study time (${fmtMinutes(totals.focusMinutes)} focus)</small></div></article>
                    <article class="ws-kpi"><span class="ws-kpi-icon green"><i class="fas fa-bullseye"></i></span><div><b>${goalPct}%</b><small>Goal completion (${totals.completed}/${elapsed} days)</small></div></article>
                    <article class="ws-kpi"><span class="ws-kpi-icon neutral"><i class="fas fa-chart-line"></i></span><div><b>${consistency}%</b><small>Consistency (${totals.active}/${elapsed} active days)</small></div></article>
                </div>
            </section>

            <div class="ws-grid-2">
                <section class="ws-panel">
                    <div class="ws-panel-head"><div><h3>Daily activity</h3><p>Questions solved each day against your target of ${p.target}</p></div></div>
                    ${hasData ? '<div class="ws-chart-box"><canvas id="wsQuestionsChart" aria-label="Daily questions chart"></canvas></div>' : '<p class="ws-empty">No questions logged in this range yet. Log questions in Goals to build this chart.</p>'}
                </section>
                <section class="ws-panel">
                    <div class="ws-panel-head"><div><h3>Daily study time</h3><p>Completed goal hours plus focus sessions, in hours</p></div></div>
                    ${hasData ? '<div class="ws-chart-box"><canvas id="wsHoursChart" aria-label="Daily study hours chart"></canvas></div>' : '<p class="ws-empty">No study time in this range yet. Complete a goal or finish a focus session.</p>'}
                </section>
                <section class="ws-panel">
                    <div class="ws-panel-head"><div><h3>Subject-wise performance</h3><p>Share of questions solved in this range</p></div></div>
                    ${subjectDonut}
                </section>
                <section class="ws-panel">
                    <div class="ws-panel-head"><div><h3>Weekly questions</h3><p>Totals for the last 8 weeks</p></div></div>
                    ${state.history.length ? '<div class="ws-chart-box"><canvas id="wsWeeklyChart" aria-label="Weekly questions chart"></canvas></div>' : '<p class="ws-empty">Weekly totals appear after your first logged day.</p>'}
                </section>
                <section class="ws-panel">
                    <div class="ws-panel-head"><div><h3>Monthly progress</h3><p>Questions solved in the last 6 months</p></div></div>
                    ${state.history.length ? '<div class="ws-chart-box"><canvas id="wsMonthlyChart" aria-label="Monthly questions chart"></canvas></div>' : '<p class="ws-empty">Monthly totals appear after your first logged day.</p>'}
                </section>
                <section class="ws-panel">
                    <div class="ws-panel-head"><div><h3>Personal records</h3><p>Your best results so far</p></div></div>
                    <div class="ws-record-grid">
                        <div class="ws-record"><b>${records.best ? fmtNum(records.best.total) : "—"}</b><small>Best day${records.best ? ` · ${shortDate(records.best.date)}` : ""}</small></div>
                        <div class="ws-record"><b>${records.bestWeekTotal ? fmtNum(records.bestWeekTotal) : "—"}</b><small>Best week${records.bestWeekKey ? ` · from ${shortDate(records.bestWeekKey)}` : ""}</small></div>
                        <div class="ws-record"><b>${records.longest} ${records.longest === 1 ? "day" : "days"}</b><small>Longest streak</small></div>
                        <div class="ws-record"><b>${records.bestFocusMinutes ? fmtMinutes(records.bestFocusMinutes) : "—"}</b><small>Best focus day${records.bestFocusKey ? ` · ${shortDate(records.bestFocusKey)}` : ""}</small></div>
                        <div class="ws-record"><b>${fmtMinutes(totals.focusMinutes)}</b><small>Focus time in range</small></div>
                        <div class="ws-record"><b>${totals.sessions}</b><small>Focus sessions in range</small></div>
                    </div>
                    <h4 class="ws-group-title" style="margin-top:14px">Streak history</h4>
                    <div class="ws-list">
                        ${records.runs.length
                            ? records.runs.slice(0, 5).map((r) => `<div class="ws-row"><span class="ws-row-icon amber"><i class="fas fa-fire"></i></span><div class="ws-row-main"><b>${r.len} ${r.len === 1 ? "day" : "days"}</b><small>${shortDate(r.start)}${r.start === r.end ? "" : ` – ${shortDate(r.end)}`}</small></div></div>`).join("")
                            : '<p class="ws-muted">No streaks yet. Hit your daily target to start one.</p>'}
                    </div>
                </section>
            </div>

            <section class="ws-panel" id="secCalendar">
                <div class="section-heading"><div><h3>Combined calendar</h3><p class="ch-muted small">Study goals and question practice in one calendar. Darker days mean more progress. Select a day to see its goals and questions, or edit questions.</p></div></div>
                ${heatmapHtml(today)}
            </section>

            <section class="ws-panel">
                <div class="section-heading"><div><h3>Daily question log</h3><p class="ch-muted small">Each day shows your total, target status and an Edit button for past days.</p></div></div>
                ${state.history.length === 0
                    ? '<p class="ch-muted">Your daily history will appear here after your first entry.</p>'
                    : `<div class="history-col-head"><span>Date</span><span>Progress</span><span>Score</span><span class="status-col">Status</span><span></span></div>
                       <div class="history-list">${rows}</div>
                       ${state.history.length > limit ? `<div class="ws-form-actions"><button type="button" class="ws-btn ws-btn-sm" data-action="history-more"><i class="fas fa-chevron-down"></i> Show more (${state.history.length - limit} older)</button></div>` : ""}`}
            </section>

            <section class="ws-panel">
                <div class="section-heading"><div><h3>Missed days</h3><p class="ch-muted small">Missed days are data, not failure. One small session restarts the habit.</p></div></div>
                ${missed.length === 0
                    ? '<p class="ch-muted small">No missed days since you started. Keep going.</p>'
                    : `<div class="missed-callout"><b>${missed.length} missed ${missed.length === 1 ? "day" : "days"}</b><p>One small session gets you back. Pick one subject and solve 5 questions today. That is enough to restart the habit.</p></div>
                       <div class="date-chips" style="margin-top:10px">${missed.slice(-14).reverse().map((d) => `<span class="date-chip">${shortDate(d)}</span>`).join("")}</div>
                       ${missed.length > 14 ? '<p class="tiny" style="margin-top:8px">Showing the 14 most recent missed days.</p>' : ""}`}
            </section>

            <section class="ws-panel">
                <div class="ws-panel-head"><div><h3>Export your data</h3><p>Download your personal statistics as a CSV file, or export all your PreTrack data as JSON.</p></div></div>
                <div class="ws-form-actions">
                    <button type="button" class="ws-btn ws-btn-soft" data-action="export-stats"><i class="fas fa-file-csv"></i> Export statistics (CSV)</button>
                    <button type="button" class="ws-btn" data-action="export-json"><i class="fas fa-file-code"></i> Export all data (JSON)</button>
                </div>
            </section>
        </div>`;
    }

    function chartBaseOptions(extra) {
        const tickColor = "#92929b";
        const base = {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: "index", intersect: false },
            plugins: {
                legend: { display: false },
                tooltip: {
                    backgroundColor: "rgba(9,10,12,0.96)", borderColor: "#3a3d44", borderWidth: 1,
                    titleColor: "#f5f5f5", bodyColor: "#d4d4d8", padding: 10, cornerRadius: 8, displayColors: false
                }
            },
            scales: {
                x: {
                    grid: { display: false },
                    ticks: { color: tickColor, font: { size: 11 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 8 },
                    border: { display: false }
                },
                y: {
                    beginAtZero: true,
                    grid: { color: "rgba(255,255,255,0.06)", drawTicks: false },
                    ticks: { color: tickColor, font: { size: 11 }, precision: 0 },
                    border: { display: false }
                }
            }
        };
        return Object.assign(base, extra || {});
    }

    function drawChart(key, canvasId, config) {
        if (state.charts[key]) {
            try { state.charts[key].destroy(); } catch (error) { /* ignore */ }
            delete state.charts[key];
        }
        const canvas = byId(canvasId);
        if (!canvas || typeof window.Chart !== "function") return;
        try {
            state.charts[key] = new window.Chart(canvas.getContext("2d"), config);
        } catch (error) {
            console.error("Unable to draw chart:", error);
        }
    }

    function renderAnalyticsCharts() {
        if (typeof window.Chart !== "function") return;
        const today = todayKey();
        const p = state.profile;
        const range = analyticsRange();
        const series = daySeries(range.from, range.to);
        const labels = series.map((d) => shortDate(d.date));

        if (byId("wsQuestionsChart")) {
            drawChart("questions", "wsQuestionsChart", {
                type: "bar",
                data: {
                    labels,
                    datasets: [
                        {
                            label: "Questions", data: series.map((d) => d.questions),
                            backgroundColor: "rgba(249, 115, 22, 0.62)", hoverBackgroundColor: "#fb923c",
                            borderRadius: 6, borderSkipped: false, maxBarThickness: 28, order: 2
                        },
                        {
                            label: "Target", data: series.map(() => p.target), type: "line",
                            borderColor: "#56b892", borderWidth: 1.5, borderDash: [5, 4], pointRadius: 0, tension: 0, order: 1
                        }
                    ]
                },
                options: chartBaseOptions()
            });
        }

        if (byId("wsHoursChart")) {
            drawChart("hours", "wsHoursChart", {
                type: "bar",
                data: {
                    labels,
                    datasets: [{
                        label: "Study hours", data: series.map((d) => Math.round(d.hours * 100) / 100),
                        backgroundColor: "rgba(251, 146, 60, 0.55)", hoverBackgroundColor: "#fdba74",
                        borderRadius: 6, borderSkipped: false, maxBarThickness: 28
                    }]
                },
                options: chartBaseOptions({
                    scales: {
                        x: { grid: { display: false }, ticks: { color: "#92929b", font: { size: 11 }, maxRotation: 0, autoSkip: true, maxTicksLimit: 8 }, border: { display: false } },
                        y: { beginAtZero: true, grid: { color: "rgba(255,255,255,0.06)", drawTicks: false }, ticks: { color: "#92929b", font: { size: 11 } }, border: { display: false } }
                    }
                })
            });
        }

        if (byId("wsSubjectChart")) {
            const totals = SUBJECTS.map((s) => ({
                name: s,
                value: series.reduce((sum, d) => sum + (d.subjects[s] || 0), 0)
            })).filter((x) => x.value > 0);
            drawChart("subject", "wsSubjectChart", {
                type: "doughnut",
                data: {
                    labels: totals.map((x) => x.name),
                    datasets: [{
                        data: totals.map((x) => x.value),
                        backgroundColor: totals.map((x) => SUBJECT_COLORS[x.name]),
                        borderColor: "#15171b", borderWidth: 2, hoverOffset: 4
                    }]
                },
                options: {
                    responsive: true, maintainAspectRatio: false, cutout: "68%",
                    plugins: {
                        legend: { display: false },
                        tooltip: {
                            backgroundColor: "rgba(9,10,12,0.96)", borderColor: "#3a3d44", borderWidth: 1,
                            titleColor: "#f5f5f5", bodyColor: "#d4d4d8", padding: 10, cornerRadius: 8, displayColors: true
                        }
                    }
                }
            });
        }

        if (byId("wsWeeklyChart")) {
            const weeks = recentWeekStarts(8, today).reverse();
            drawChart("weekly", "wsWeeklyChart", {
                type: "bar",
                data: {
                    labels: weeks.map((s) => shortDate(s)),
                    datasets: [{
                        label: "Questions", data: weeks.map((s) => buildWeekReport(state.history, s).total),
                        backgroundColor: "rgba(249, 115, 22, 0.55)", hoverBackgroundColor: "#fb923c",
                        borderRadius: 6, borderSkipped: false, maxBarThickness: 30
                    }]
                },
                options: chartBaseOptions()
            });
        }

        if (byId("wsMonthlyChart")) {
            const now = fromKey(today);
            const months = [];
            for (let i = 5; i >= 0; i -= 1) {
                const d = new Date(now.getFullYear(), now.getMonth() - i, 1, 12);
                const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
                months.push({ key, label: d.toLocaleDateString(undefined, { month: "short" }) });
            }
            const monthTotals = state.history.reduce((acc, h) => {
                const key = h.date.slice(0, 7);
                acc[key] = (acc[key] || 0) + h.total;
                return acc;
            }, {});
            drawChart("monthly", "wsMonthlyChart", {
                type: "bar",
                data: {
                    labels: months.map((m) => m.label),
                    datasets: [{
                        label: "Questions", data: months.map((m) => monthTotals[m.key] || 0),
                        backgroundColor: "rgba(251, 146, 60, 0.5)", hoverBackgroundColor: "#fdba74",
                        borderRadius: 6, borderSkipped: false, maxBarThickness: 34
                    }]
                },
                options: chartBaseOptions()
            });
        }
    }

    /* ---------- Reports mount (inside Analytics) ---------- */
    function reportsHtml() {
        const today = todayKey();
        const mainReport = buildWeekReport(state.history, startOfWeek(today));
        const reports = recentWeekStarts(6, today).map((s) => buildWeekReport(state.history, s));
        const pastWeeks = reports.slice(1).map((r) => `<div class="week-item">
            <div>
                <b>${rangeLabel(r.start, r.end)}</b>
                <small>${r.daysHit} of 7 days hit · Best day: ${r.bestDay ? `${r.bestDay.total} (${shortDate(r.bestDay.date)})` : "—"}</small>
                <small>${SUBJECTS.map((s) => `${esc(subjectShort(s))} ${r.subjects[s]}`).join(" · ")}</small>
            </div>
            <b class="week-total">${r.total}</b>
            <span class="trend ${r.trend !== null && r.trend < 0 ? "down" : "up"}">${r.trend === null ? (r.total > 0 ? "New" : "—") : `${r.trend >= 0 ? "▲" : "▼"} ${Math.abs(r.trend)}%`}</span>
        </div>`).join("");
        return `<section class="ws-panel" style="height:100%">
            <div class="ws-panel-head"><div><h3>Past weeks</h3><p>Weekly question totals from the last six weeks</p></div><span class="ws-pill">${rangeLabel(mainReport.start, mainReport.end)}</span></div>
            <div class="week-list">${pastWeeks}</div>
            <p class="tiny" style="margin-top:12px">Weeks run Monday to Sunday. Nothing is emailed. All reports stay in your account.</p>
        </section>`;
    }

    /* ---------- Profile and settings ---------- */
    function settingsHtml() {
        const p = state.profile;
        const exams = EXAMS.map((e) => `<option value="${esc(e)}"${p.exam === e ? " selected" : ""}>${esc(e)}</option>`).join("");
        return `<section class="ws-panel settings-panel" id="secSettings">
            <div class="section-heading"><div><h3>Study preferences</h3><p class="ch-muted small">These values control your daily target, weekly targets, focus timer, exam countdown and rewards.</p></div></div>
            <form id="settingsForm" data-form="settings" novalidate>
                <div class="settings-group">
                    <h4>Daily and weekly targets</h4>
                    <div class="setting-row">
                        <div><label for="setTarget">Questions per day</label><input class="setting-input" id="setTarget" type="number" min="1" max="1000" value="${p.target}"></div>
                        <div><label for="setWeeklyQ">Questions per week</label><input class="setting-input" id="setWeeklyQ" type="number" min="1" max="100000" value="${p.prefs.weeklyQuestions}"></div>
                    </div>
                    <div class="setting-row">
                        <div><label for="setWeeklyH">Study hours per week</label><input class="setting-input" id="setWeeklyH" type="number" min="1" max="500" value="${p.prefs.weeklyHours}"></div>
                    </div>
                </div>

                <div class="settings-group">
                    <h4>Focus timer</h4>
                    <div class="setting-row">
                        <div><label for="setFocus">Focus length (minutes)</label><input class="setting-input" id="setFocus" type="number" min="1" max="180" value="${p.pomodoro.focus}"></div>
                        <div><label for="setBreak">Break length (minutes)</label><input class="setting-input" id="setBreak" type="number" min="1" max="60" value="${p.pomodoro.break}"></div>
                    </div>
                    <div class="setting-row">
                        <div><label for="setLongBreak">Long break (minutes)</label><input class="setting-input" id="setLongBreak" type="number" min="1" max="90" value="${p.pomodoro.longBreak}"></div>
                        <div><label for="setLongEvery">Long break after how many sessions</label><input class="setting-input" id="setLongEvery" type="number" min="1" max="12" value="${p.pomodoro.longEvery}"></div>
                    </div>
                    <p class="tiny">Saving resets a paused timer to the new lengths.</p>
                </div>

                <div class="settings-group">
                    <h4>Examination</h4>
                    <div class="setting-row">
                        <div><label for="setExam">Your exam</label><select class="setting-input" id="setExam">${exams}</select></div>
                        <div><label for="setExamName">Exam name for countdown</label><input class="setting-input" id="setExamName" type="text" maxlength="40" value="${esc(p.examName)}" placeholder="JEE Main 2027"></div>
                    </div>
                    <div class="setting-row">
                        <div><label for="setExamDate">Exam date</label><input class="setting-input" id="setExamDate" type="date" value="${esc(p.examDate)}"></div>
                    </div>
                    <p class="tiny">Check the official exam date and keep it up to date. Subjects and targets work for any exam.</p>
                </div>

                <div class="settings-group">
                    <h4>Reward and consequence</h4>
                    <label for="setReward">Reward when you complete the target</label>
                    <textarea id="setReward">${esc(p.reward)}</textarea>
                    <label for="setConsequence">Consequence when you miss the target</label>
                    <textarea id="setConsequence">${esc(p.consequence)}</textarea>
                    <p class="tiny">Choose consequences that are safe and constructive. The app tracks your commitment. It does not enforce punishments.</p>
                </div>

                <div class="settings-group">
                    <h4>Subjects</h4>
                    <p class="tiny">Track any subjects you study. Add or remove them here.</p>
                    <div class="subject-manage-list">
                        ${SUBJECTS.map((s) => `<div class="subject-manage-row"><span><i class="dot" style="background:${SUBJECT_COLORS[s]}"></i>${esc(s)}</span><button type="button" class="ghost-btn small-btn danger-ghost" data-action="remove-subject" data-subject="${esc(s)}"><i class="fas fa-trash"></i> Remove</button></div>`).join("")}
                    </div>
                    <button type="button" class="ghost-btn" data-action="add-subject"><i class="fas fa-plus"></i> Add subject</button>
                </div>

                <div class="settings-actions">
                    <button type="submit" class="primary"><i class="fas fa-check"></i> Save settings</button>
                </div>
            </form>

            <div class="settings-group" style="margin-top:20px">
                <h4>Notifications and reminders</h4>
                <div class="ws-toggle-row">
                    <div><b>Timer sound</b><small>Play a short chime when a focus session or break ends.</small></div>
                    <button type="button" class="ws-switch${p.prefs.sound ? " on" : ""}" data-action="toggle-pref" data-pref="sound" role="switch" aria-checked="${p.prefs.sound ? "true" : "false"}" aria-label="Timer sound"></button>
                </div>
                <div class="ws-toggle-row">
                    <div><b>Spaced repetition</b><small>Move revised topics to 1, 3, 7, 14, 30, then 60 days.</small></div>
                    <button type="button" class="ws-switch${p.prefs.spaced ? " on" : ""}" data-action="toggle-pref" data-pref="spaced" role="switch" aria-checked="${p.prefs.spaced ? "true" : "false"}" aria-label="Spaced repetition"></button>
                </div>
                <div class="ws-toggle-row">
                    <div><b>In-app reminders</b><small>Show overdue revision and upcoming exam notes in the notification bell.</small></div>
                    <button type="button" class="ws-switch${p.prefs.reminders ? " on" : ""}" data-action="toggle-pref" data-pref="reminders" role="switch" aria-checked="${p.prefs.reminders ? "true" : "false"}" aria-label="In-app reminders"></button>
                </div>
                <p class="tiny" style="margin-top:8px">PreTrack shows reminders inside the app. It does not send emails or push messages.</p>
            </div>
        </section>`;
    }

    function profileHtml() {
        const p = state.profile;
        const today = todayKey();
        const level = levelInfo(p.xp);
        const metrics = studyMetrics(today);
        const email = (state.user && state.user.email) || "";
        const initials = displayName().split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase() || "S";
        const earned = earnedBadges(metrics);
        const avatar = p.photo ? `<img src="${esc(p.photo)}" alt="Profile photo">` : esc(initials);
        const badges = BADGES.map((b) => {
            const unlocked = earned.includes(b.id) || p.badges.includes(b.id);
            return `<div class="ws-badge${unlocked ? " unlocked" : ""}">
                <div class="ws-badge-icon"><i class="fas ${unlocked ? "fa-award" : "fa-lock"}"></i></div>
                <div><b>${esc(b.name)}</b><small>${esc(b.description)}</small></div>
            </div>`;
        }).join("");
        const exam = examTimer(p.examDate);
        const examLine = exam.isToday ? "Exam day is today" : exam.passed ? "Exam date has passed" : `${exam.days} ${exam.days === 1 ? "day" : "days"} left`;
        return `<div class="ws-stack">
            <section class="ws-panel">
                <div class="ws-profile-head">
                    <div class="ws-avatar-wrap">
                        <div class="ws-avatar">${avatar}</div>
                        <label class="ws-avatar-edit" title="Change profile photo">
                            <i class="fas fa-camera"></i>
                            <input type="file" id="wsPhotoInput" accept="image/*" aria-label="Change profile photo">
                        </label>
                    </div>
                    <div class="ws-profile-id">
                        <h3>${esc(displayName())}</h3>
                        <p>${esc(email)}</p>
                        <div class="ws-hero-chips">
                            <span class="ws-pill orange"><i class="fas fa-star"></i> Level ${level.level} · ${level.title}</span>
                            <span class="ws-pill"><i class="fas fa-bolt"></i> ${fmtNum(p.xp)} XP</span>
                            <span class="ws-pill"><i class="fas fa-coins"></i> ${fmtNum(p.coins)} coins</span>
                            <span class="ws-pill"><i class="fas fa-graduation-cap"></i> ${esc(p.exam)}</span>
                        </div>
                    </div>
                    <div class="ws-row-side">
                        ${p.photo ? '<button type="button" class="ws-btn ws-btn-sm" data-action="remove-photo">Remove photo</button>' : ""}
                        <button type="button" class="ws-btn ws-btn-sm ws-btn-soft" data-action="quick" data-target="settings"><i class="fas fa-gear"></i> Settings</button>
                    </div>
                </div>
                <div class="ws-kpi-strip" style="margin-top:16px">
                    <article class="ws-kpi"><span class="ws-kpi-icon"><i class="fas fa-pen-to-square"></i></span><div><b>${fmtNum(metrics.totalQuestions)}</b><small>Questions solved</small></div></article>
                    <article class="ws-kpi"><span class="ws-kpi-icon amber"><i class="fas fa-clock"></i></span><div><b>${fmtHours(metrics.focusMinutes / 60)}h</b><small>Focus time recorded</small></div></article>
                    <article class="ws-kpi"><span class="ws-kpi-icon green"><i class="fas fa-fire"></i></span><div><b>${metrics.streak} ${metrics.streak === 1 ? "day" : "days"}</b><small>Current streak · best ${metrics.longest}</small></div></article>
                    <article class="ws-kpi"><span class="ws-kpi-icon neutral"><i class="fas fa-graduation-cap"></i></span><div><b>${esc(p.exam)}</b><small>${esc(examLine)} · ${shortDate(p.examDate)}</small></div></article>
                </div>
            </section>

            <div class="ws-grid-2">
                <section class="ws-panel">
                    <div class="ws-panel-head"><div><h3>Level progress</h3><p>${fmtNum(p.xp)} XP total · ${level.toNext} XP to level ${level.level + 1}</p></div><span class="ws-pill orange">Level ${level.level}</span></div>
                    ${wsProgress(level.progress)}
                    <div class="progress-foot" style="margin-top:8px"><span>${level.current} XP</span><span>${level.next} XP</span></div>
                    <p class="ws-muted" style="margin-top:10px">Earn XP when you hit your daily target (+${TARGET_XP} XP and +${TARGET_COINS} coins), finish focus sessions (+${FOCUS_XP} XP and +${FOCUS_COINS} coins), and claim missions.</p>
                </section>
                <section class="ws-panel">
                    <div class="ws-panel-head"><div><h3>Study preferences</h3><p>Your selected exam, target and timer setup.</p></div></div>
                    <div class="ws-record-grid">
                        <div class="ws-record"><b>${p.subjects.length}</b><small>Subjects tracked</small></div>
                        <div class="ws-record"><b>${p.target} / day</b><small>Daily question target</small></div>
                        <div class="ws-record"><b>${fmtNum(p.prefs.weeklyQuestions)} / ${p.prefs.weeklyHours}h</b><small>Weekly questions and study hours</small></div>
                        <div class="ws-record"><b>${p.pomodoro.focus} / ${p.pomodoro.break} min</b><small>Focus and break length</small></div>
                    </div>
                    <div class="ws-hero-chips" style="margin-top:12px">${p.subjects.map((s) => `<span class="ws-pill"><i class="ws-dot" style="display:inline-block;width:7px;height:7px;border-radius:50%;background:${SUBJECT_COLORS[s]}"></i>${esc(s)}</span>`).join("")}</div>
                </section>
            </div>

            <section class="ws-panel">
                <div class="ws-panel-head"><div><h3>Achievement collection</h3><p>${earned.length} of ${BADGES.length} badges unlocked. Full list is in Goals → Achievements.</p></div>
                <button type="button" class="ws-btn ws-btn-sm" data-action="quick" data-target="achievements">Open Goals</button></div>
                <div class="ws-badge-grid">${badges}</div>
            </section>
        </div>`;
    }
    /* ---------- Combined calendar heatmap ---------- */
    function heatmapHtml(today) {
        const target = state.profile.target;
        const month = state.heatMonth;
        const parts = month.split("-").map(Number);
        const y = parts[0];
        const m = parts[1];
        const byDate = new Map(state.history.map((h) => [h.date, h]));
        const goalDays = state.goalDays || {};
        const first = new Date(y, m - 1, 1, 12);
        const daysInMonth = new Date(y, m, 0).getDate();
        const offset = (first.getDay() + 6) % 7;
        const cells = [];
        for (let i = 0; i < offset; i += 1) cells.push(null);
        for (let d = 1; d <= daysInMonth; d += 1) cells.push(`${y}-${pad(m)}-${pad(d)}`);
        while (cells.length % 7 !== 0) cells.push(null);
        const currentMonth = today.slice(0, 7);

        const levelFor = (key) => {
            if (key > today) return 0;
            const l = byDate.get(key);
            const g = goalDays[key];
            const qRatio = l && l.total > 0
                ? (l.completed || l.total >= target ? 1 : l.total / Math.max(1, target))
                : 0;
            const gRatio = g && g.total > 0 ? g.completed / g.total : 0;
            const ratio = Math.max(qRatio, gRatio);
            if (ratio >= 1) return 4;
            if (ratio >= 0.67) return 3;
            if (ratio >= 0.34) return 2;
            if (ratio > 0) return 1;
            return 0;
        };

        const heatClass = (key) => {
            if (key > today) return "heat future";
            const level = levelFor(key);
            const g = goalDays[key];
            let cls = level > 0 ? `heat l${level}` : "heat";
            if (g && g.total > 0) cls += g.completed >= g.total ? " gdone" : " gopen";
            return cls;
        };

        const cellLabel = (key) => {
            const l = byDate.get(key);
            const g = goalDays[key];
            const questions = l && l.total > 0 ? `${l.total} questions` : "no questions";
            const goals = g && g.total > 0 ? `${g.completed}/${g.total} study goals done` : "no study goals";
            return `${key}: ${questions}, ${goals}`;
        };

        const dayCells = cells.map((key) => {
            if (key === null) return '<span aria-hidden="true"></span>';
            const classes = `${heatClass(key)}${state.selectedDay === key ? " sel" : ""}${key === today ? " today" : ""}`;
            const label = cellLabel(key);
            return `<button type="button" class="${classes}" data-action="heat-day" data-date="${key}" ${key > today ? "disabled" : ""} title="${label}" aria-label="${label}">${Number(key.slice(8, 10))}</button>`;
        }).join("");

        const selected = state.selectedDay;
        const selectedLog = selected ? byDate.get(selected) : null;
        const selectedGoals = selected ? goalDays[selected] : null;
        let detail = "";
        if (selected) {
            const qTotal = selectedLog ? selectedLog.total : 0;
            const questionSummary = qTotal > 0
                ? `${qTotal} questions${selectedLog.pomodoros ? ` · ${selectedLog.pomodoros} focus` : ""}`
                : "No questions logged";
            const goalSummary = selectedGoals && selectedGoals.total > 0
                ? `${selectedGoals.completed}/${selectedGoals.total} goals done${selectedGoals.hours ? ` · ${Number(selectedGoals.hours.toFixed(1))}h` : ""}`
                : "No goals planned";
            const rows = qTotal > 0
                ? SUBJECTS.map((s) => {
                    const count = (selectedLog.subjects && selectedLog.subjects[s]) || 0;
                    return `<div class="break-row"><div><span>${esc(s)}</span><b>${count}</b></div><div class="break-track"><div style="width:${(count / selectedLog.total) * 100}%;background:${SUBJECT_COLORS[s]}"></div></div></div>`;
                }).join("")
                : '<p class="tiny">No questions logged for this day.</p>';
            detail = `<div class="heat-detail">
                <div class="heat-detail-head"><b>${longDate(selected)}</b><span>${goalSummary} · ${questionSummary}</span></div>
                <div class="day-detail-grid">
                    <div class="day-detail-block">
                        <h4><i class="fas fa-bullseye"></i> Study goals</h4>
                        <div id="chDayGoals" class="day-goals"></div>
                    </div>
                    <div class="day-detail-block">
                        <h4><i class="fas fa-pen-to-square"></i> Question practice</h4>
                        ${rows}
                        ${selected === today ? "" : `<div class="heat-detail-actions"><button type="button" class="pill-link" data-action="edit-day" data-date="${selected}"><i class="fas fa-pen"></i> Edit questions</button></div>`}
                    </div>
                </div>
            </div>`;
        }

        return `<div class="heatmap-wrap">
            <div class="heat-head">
                <button type="button" class="icon-btn" data-action="heat-prev" aria-label="Previous month"><i class="fas fa-chevron-left"></i></button>
                <b>${first.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</b>
                <button type="button" class="icon-btn" data-action="heat-next" aria-label="Next month" ${month >= currentMonth ? "disabled" : ""}><i class="fas fa-chevron-right"></i></button>
            </div>
            <div class="heat-grid">
                <span class="heat-dow">M</span><span class="heat-dow">T</span><span class="heat-dow">W</span><span class="heat-dow">T</span><span class="heat-dow">F</span><span class="heat-dow">S</span><span class="heat-dow">S</span>
                ${dayCells}
            </div>
            <div class="heat-legend"><span>Less</span><i class="heat l1"></i><i class="heat l2"></i><i class="heat l3"></i><i class="heat l4"></i><span>More</span><span class="legend-goal"><i class="gd"></i> Goals done</span><span class="legend-goal"><i class="go"></i> Goals pending</span></div>
            ${detail}
        </div>`;
    }

    function shiftHeatMonth(delta) {
        const parts = state.heatMonth.split("-").map(Number);
        let y = parts[0];
        let m = parts[1] + delta;
        if (m < 1) { m = 12; y -= 1; }
        if (m > 12) { m = 1; y += 1; }
        const next = `${y}-${pad(m)}`;
        if (next > todayKey().slice(0, 7)) return;
        state.heatMonth = next;
        refreshAll();
    }

    /* ---------- Notifications ---------- */
    function getNotifications() {
        const today = todayKey();
        const p = state.profile;
        const log = state.log;
        const exam = examTimer(p.examDate, Date.now());
        const examLabel = p.examName || p.exam || "Exam";
        const streak = calcStreak(state.history, today);
        const missed = getMissedDays(state.history, p.joinedDate, today);
        const todayMissions = missionDayFor(today, p).missions;
        const list = [];

        if (exam.isToday) {
            list.push({ id: `exam-${today}`, kind: "exam", title: "Exam day is here", body: `${examLabel} is today. Stay calm and do your best.`, tab: "home" });
        } else if (!exam.passed) {
            list.push({
                id: `exam-${today}`, kind: "exam",
                title: exam.days <= 7 ? `Only ${exam.days} ${exam.days === 1 ? "day" : "days"} left` : "Exam countdown",
                body: `${exam.days} ${exam.days === 1 ? "day" : "days"} left for ${examLabel}. Keep your daily pace.`,
                tab: "home"
            });
        }

        const readyMissions = todayMissions.filter((m) => !m.claimed && missionProgress(m, log) >= m.target).length;
        if (readyMissions > 0) {
            list.push({ id: `missions-${today}`, kind: "mission", title: `${readyMissions} ${readyMissions === 1 ? "mission is" : "missions are"} ready to claim`, body: "Open Goals and collect your bonus XP and coins.", tab: "goals", subtab: "challenge" });
        }

        if (log.completed) {
            list.push({ id: `target-${today}`, kind: "target", title: "Daily target complete", body: `You solved ${log.total} questions today. Claim your reward: ${p.reward}`, tab: "goals", subtab: "challenge" });
        }

        if (streak >= 2) {
            list.push({ id: `streak-${streak}`, kind: "streak", title: `${streak}-day streak`, body: "Log questions today to keep your streak alive.", tab: "home" });
        }

        if (p.prefs.reminders) {
            const overdue = p.revision.filter((r) => isDateKey(r.due) && r.due < today);
            const dueToday = p.revision.filter((r) => isDateKey(r.due) && r.due === today);
            if (overdue.length > 0 || dueToday.length > 0) {
                list.push({
                    id: `revision-${overdue.length}-${dueToday.length}-${today}`, kind: "revision",
                    title: `${overdue.length + dueToday.length} revision ${overdue.length + dueToday.length === 1 ? "topic needs" : "topics need"} attention`,
                    body: `${overdue.length} overdue and ${dueToday.length} due today. Mark them revised in Study Plan.`,
                    tab: "study", subtab: "revision"
                });
            }
        }

        if (missed.length > 0) {
            list.push({
                id: `missed-${missed.length}-${missed[missed.length - 1]}`, kind: "missed",
                title: `${missed.length} missed ${missed.length === 1 ? "day" : "days"}`,
                body: "One small session gets you back on track. Try 5 questions today.", tab: "analytics", subtab: "calendar"
            });
        }

        p.badges.forEach((id) => {
            const badge = BADGES.find((b) => b.id === id);
            if (badge) {
                list.push({ id: `badge-${id}`, kind: "badge", title: `Badge unlocked: ${badge.name}`, body: badge.description, tab: "goals", subtab: "achievements" });
            }
        });

        return list;
    }

    function notifPopHtml() {
        const notifications = state.notifications;
        const read = state.profile.notifRead;
        const unread = notifications.filter((n) => !read.includes(n.id));
        const head = `<div class="notif-head"><b>Notifications</b>${unread.length > 0
            ? '<button type="button" class="link-btn" data-action="mark-all-read">Mark all read</button>'
            : '<span class="tiny">All caught up</span>'}</div>`;
        if (!notifications.length) {
            return `${head}<p class="tiny notif-empty">No notifications yet. Start solving to see updates here.</p>`;
        }
        const items = notifications.map((n, i) => {
            const isUnread = unread.some((u) => u.id === n.id);
            return `<button type="button" class="notif-item${isUnread ? " unread" : ""}" data-action="open-notif" data-index="${i}">
                <span class="notif-icon"><i class="fas ${NOTIF_ICONS[n.kind] || "fa-bell"}"></i></span>
                <span class="notif-text"><b>${esc(n.title)}</b><small>${esc(n.body)}</small></span>
                ${isUnread ? '<i class="notif-dot"></i>' : ""}
            </button>`;
        }).join("");
        return `${head}<div class="notif-list">${items}</div>`;
    }

    function updateNotifPop() {
        const pop = byId("chNotifPop");
        const btn = byId("chNotifBtn");
        if (pop) {
            pop.hidden = !state.notifOpen;
            if (state.notifOpen) pop.innerHTML = notifPopHtml();
        }
        if (btn) btn.setAttribute("aria-expanded", String(state.notifOpen));
    }

    async function markNotificationsRead(ids) {
        if (!ids.length) return;
        const merged = Array.from(new Set([...state.profile.notifRead, ...ids])).slice(-100);
        state.profile = { ...state.profile, notifRead: merged };
        refreshChrome();
        await patchProfile({ notifRead: merged });
    }

    function openNotification(index) {
        const item = state.notifications[index];
        if (!item) return;
        void markNotificationsRead([item.id]);
        goView(item.tab, item.subtab || null);
    }

    /* ---------- Question count, missions, challenge ---------- */
    async function changeCount(delta) {
        if (!state.user) return;
        currentLog();
        const current = state.log.subjects[state.activeSubject] || 0;
        if (delta < 0 && current <= 0) return;
        if (delta > 500) { toast("Add 500 questions or fewer at one time."); return; }
        const value = Math.max(0, current + delta);
        const subjects = {};
        for (const s of SUBJECTS) subjects[s] = state.log.subjects[s] || 0;
        subjects[state.activeSubject] = value;
        const total = SUBJECTS.reduce((sum, s) => sum + (subjects[s] || 0), 0);
        // Completed is sticky for the day, so XP and coins are awarded only once.
        const completed = Boolean(state.log.completed || total >= state.profile.target);
        const next = { ...state.log, subjects, total, completed };
        let nextProfile;
        let message = delta > 0 ? `Added ${delta} ${delta === 1 ? "question" : "questions"} to ${state.activeSubject}.` : "Progress updated.";
        if (completed && !state.log.completed) {
            const gain = gainRewards(state.profile, TARGET_XP, TARGET_COINS);
            nextProfile = gain.next;
            message = `Target completed! +${TARGET_XP} XP and +${TARGET_COINS} coins.${gain.leveledUp ? ` Level up! You reached level ${gain.level}.` : ""} Claim your reward.`;
        }
        state.log = next;
        if (nextProfile) state.profile = nextProfile;
        setSaving(true);
        toast(message);
        refreshAll();
        const saved = await saveDayToServer(next.date, subjects, false);
        if (saved) refreshAll();
    }

    async function resetSubjectCount(name) {
        if (!state.user) return;
        currentLog();
        const subject = SUBJECTS.includes(name) ? name : state.activeSubject;
        const current = state.log.subjects[subject] || 0;
        if (current <= 0) { toast(`${subject} is already at 0.`); return; }
        if (!window.confirm(`Set ${subject} to 0 questions for today? This changes the saved count for every view.`)) return;
        const subjects = {};
        for (const s of SUBJECTS) subjects[s] = state.log.subjects[s] || 0;
        subjects[subject] = 0;
        const total = SUBJECTS.reduce((sum, s) => sum + (subjects[s] || 0), 0);
        // Keep the completed flag as it is. XP and coins are awarded only once per day.
        const next = { ...state.log, subjects, total, completed: Boolean(state.log.completed) };
        state.log = next;
        toast(`${subject} set to 0 questions.`);
        refreshAll();
        const saved = await saveDayToServer(next.date, subjects, false);
        if (saved) refreshAll();
    }

    async function claimMission(missionId) {
        if (!state.user || !window.pretrackApi) return;
        const key = todayKey();
        const day = missionDayFor(key, state.profile);
        const mission = day.missions.find((m) => m.id === missionId);
        if (!mission || mission.claimed) return;
        if (missionProgress(mission, currentLog()) < mission.target) return;
        const beforeLevel = levelInfo(state.profile.xp).level;
        try {
            const data = await window.pretrackApi.post("/api/missions/claim", {
                missionId,
                clientDate: key
            });
            state.profile = {
                ...state.profile,
                xp: typeof data.xp === "number" ? data.xp : state.profile.xp,
                coins: typeof data.coins === "number" ? data.coins : state.profile.coins,
                missions: { ...state.profile.missions, [key]: data.missionDay || day }
            };
            const afterLevel = levelInfo(state.profile.xp).level;
            toast(`Mission claimed! +${mission.xp} XP and +${mission.coins} coins.${afterLevel > beforeLevel ? ` Level up! You reached level ${afterLevel}.` : ""}`);
            refreshAll();
        } catch (error) {
            toast(error.message || "Could not claim mission.");
            void loadWorkspace();
        }
    }

    async function claimWeeklyMission(missionId) {
        if (!state.user || !window.pretrackApi) return;
        const key = startOfWeek(todayKey());
        const day = weeklyDayFor(key, state.profile);
        const mission = day.missions.find((m) => m.id === missionId);
        if (!mission || mission.claimed) return;
        const report = buildWeekReport(state.history, key);
        if (weeklyMissionProgress(mission, report) < mission.target) return;
        const beforeLevel = levelInfo(state.profile.xp).level;
        try {
            const data = await window.pretrackApi.post("/api/weekly-missions/claim", {
                missionId,
                clientDate: todayKey()
            });
            state.profile = {
                ...state.profile,
                xp: typeof data.xp === "number" ? data.xp : state.profile.xp,
                coins: typeof data.coins === "number" ? data.coins : state.profile.coins,
                weeklyMissions: { ...state.profile.weeklyMissions, [key]: data.weeklyDay || day }
            };
            const afterLevel = levelInfo(state.profile.xp).level;
            toast(`Weekly mission claimed! +${mission.xp} XP and +${mission.coins} coins.${afterLevel > beforeLevel ? ` Level up! You reached level ${afterLevel}.` : ""}`);
            refreshAll();
        } catch (error) {
            toast(error.message || "Could not claim weekly mission.");
            void loadWorkspace();
        }
    }

    function startChallenge(presetId) {
        const preset = CHALLENGE_PRESETS.find((p) => p.id === presetId);
        if (!preset || !state.user) return;
        if (state.profile.challenge && state.profile.challenge.id !== presetId
            && !window.confirm("Switch to a new challenge? Progress in the current challenge will be replaced.")) return;
        const challenge = { id: preset.id, title: preset.title, days: preset.days, startDate: todayKey() };
        state.profile = { ...state.profile, challenge };
        toast(`${preset.title} started. Day 1 begins today.`);
        refreshAll();
        void patchProfile({ challenge });
    }

    function cancelChallenge() {
        if (!state.user) return;
        if (!state.profile.challenge) return;
        if (!window.confirm("Cancel the active challenge? Your daily history stays.")) return;
        state.profile = { ...state.profile, challenge: null };
        toast("Challenge cancelled.");
        refreshAll();
        void patchProfile({ challenge: null });
    }

    /* ---------- Study goals, revision, notes ---------- */
    function saveStudyGoalList(list, message) {
        state.profile = { ...state.profile, studyGoals: list };
        state.studyGoalEditId = null;
        toast(message);
        refreshAll();
        return patchProfile({ studyGoals: list });
    }

    function saveStudyGoalForm(form) {
        if (!state.user) return;
        const fd = new FormData(form);
        const title = cleanText(fd.get("title"), 100);
        if (!title) { toast("Add a title for the study goal."); return; }
        const subject = SUBJECTS.includes(String(fd.get("subject"))) ? String(fd.get("subject")) : SUBJECTS[0];
        const type = STUDY_GOAL_TYPES[fd.get("type")] ? String(fd.get("type")) : "custom";
        const target = clamp(Math.round(num(fd.get("target"), 1, 1, 100000)), 1, 100000);
        const current = clamp(Math.round(num(fd.get("current"), 0, 0, 100000)), 0, target);
        const deadline = isDateKey(fd.get("deadline")) ? String(fd.get("deadline")) : "";
        const list = state.profile.studyGoals.slice();
        const id = state.studyGoalEditId;
        const index = id ? list.findIndex((g) => g.id === id) : -1;
        if (index >= 0) {
            list[index] = { ...list[index], title, subject, type, target, current, deadline, done: current >= target };
            void saveStudyGoalList(list, "Study goal updated.");
        } else {
            list.push({ id: newId(), title, subject, type, target, current, deadline, done: current >= target, createdAt: Date.now() });
            void saveStudyGoalList(list, "Study goal added.");
        }
    }

    function updateStudyGoal(id, update) {
        const list = state.profile.studyGoals.map((g) => (g.id === id ? update(g) : g));
        void saveStudyGoalList(list, "Study goal updated.");
    }

    function saveRevisionForm(form) {
        if (!state.user) return;
        const fd = new FormData(form);
        const topic = cleanText(fd.get("topic"), 100);
        if (!topic) { toast("Add a topic for revision."); return; }
        const subject = SUBJECTS.includes(String(fd.get("subject"))) ? String(fd.get("subject")) : SUBJECTS[0];
        const due = isDateKey(fd.get("due")) ? String(fd.get("due")) : todayKey();
        const list = state.profile.revision.slice();
        const id = state.revEditId;
        const index = id ? list.findIndex((r) => r.id === id) : -1;
        if (index >= 0) {
            list[index] = { ...list[index], topic, subject, due };
            toast("Revision topic updated.");
        } else {
            list.push({ id: newId(), topic, subject, due, step: 0, revisedCount: 0, lastRevised: "", createdAt: Date.now() });
            toast("Revision topic added.");
        }
        state.profile = { ...state.profile, revision: list };
        state.revEditId = null;
        refreshAll();
        void patchProfile({ revision: list });
    }

    function reviseTopic(id) {
        const today = todayKey();
        const spaced = state.profile.prefs.spaced;
        let changed = null;
        const list = state.profile.revision.map((r) => {
            if (r.id !== id) return r;
            const gap = spaced ? REVISION_STEPS[Math.min(r.step, REVISION_STEPS.length - 1)] : 7;
            changed = { ...r, step: Math.min(r.step + 1, REVISION_STEPS.length - 1), revisedCount: r.revisedCount + 1, lastRevised: today, due: addDays(today, gap) };
            return changed;
        });
        if (!changed) return;
        state.profile = { ...state.profile, revision: list };
        toast(`Revised "${changed.topic}". Next revision: ${shortDate(changed.due)}.`);
        refreshAll();
        void patchProfile({ revision: list });
    }

    function saveNoteForm(form) {
        if (!state.user) return;
        const fd = new FormData(form);
        const title = cleanText(fd.get("title"), 80);
        if (!title) { toast("Add a title for the note."); return; }
        const subject = SUBJECTS.includes(String(fd.get("subject"))) ? String(fd.get("subject")) : SUBJECTS[0];
        const body = cleanText(fd.get("body"), 4000);
        let list = state.profile.notes.slice();
        const id = state.noteEditId;
        const index = id ? list.findIndex((n) => n.id === id) : -1;
        if (index >= 0) {
            list[index] = { ...list[index], title, subject, body, updatedAt: Date.now() };
            toast("Note updated.");
        } else {
            list.push({ id: newId(), title, subject, body, updatedAt: Date.now() });
            toast("Note saved.");
        }
        if (list.length > MAX_NOTES) list = list.slice(-MAX_NOTES);
        state.profile = { ...state.profile, notes: list };
        state.noteEditId = null;
        refreshAll();
        void patchProfile({ notes: list });
    }

    function filterNotes() {
        const search = (byId("wsNoteSearch") ? byId("wsNoteSearch").value : "").trim().toLowerCase();
        const subject = byId("wsNoteSubjectFilter") ? byId("wsNoteSubjectFilter").value : "";
        let visible = 0;
        document.querySelectorAll("[data-note-item]").forEach((item) => {
            const pill = item.querySelector(".ws-pill");
            const itemSubject = pill ? pill.textContent.trim() : "";
            const matchesText = !search || (item.dataset.search || "").includes(search);
            const matchesSubject = !subject || itemSubject === subject;
            const show = matchesText && matchesSubject;
            item.hidden = !show;
            if (show) visible += 1;
        });
        const none = byId("wsNoteNoMatch");
        if (none) none.hidden = visible > 0 || !document.querySelector("[data-note-item]");
    }

    /* ---------- Settings ---------- */
    async function saveSettings() {
        if (!state.user) return;
        const val = (id, fallback) => (byId(id) ? byId(id).value : fallback);
        const target = clamp(Math.round(Number(val("setTarget", 1)) || 1), 1, 1000);
        const weeklyQuestions = clamp(Math.round(Number(val("setWeeklyQ", 1)) || 1), 1, 100000);
        const weeklyHours = clamp(Math.round(Number(val("setWeeklyH", 1)) || 1), 1, 500);
        const focus = clamp(Math.round(Number(val("setFocus", 25)) || 25), 1, 180);
        const brk = clamp(Math.round(Number(val("setBreak", 5)) || 5), 1, 60);
        const longBreak = clamp(Math.round(Number(val("setLongBreak", 15)) || 15), 1, 90);
        const longEvery = clamp(Math.round(Number(val("setLongEvery", 4)) || 4), 1, 12);
        const exam = EXAMS.includes(val("setExam", state.profile.exam)) ? val("setExam", state.profile.exam) : state.profile.exam;
        const examName = cleanText(val("setExamName", ""), 40) || exam;
        const examDateRaw = val("setExamDate", "");
        const examDate = isDateKey(examDateRaw) ? examDateRaw : state.profile.examDate;
        const reward = cleanText(val("setReward", ""), 300) || defaultProfile().reward;
        const consequence = cleanText(val("setConsequence", ""), 300) || defaultProfile().consequence;

        const next = {
            ...state.profile,
            target,
            reward,
            consequence,
            exam,
            examName,
            examDate,
            pomodoro: { focus, break: brk, longBreak, longEvery },
            prefs: { ...state.profile.prefs, weeklyQuestions, weeklyHours }
        };
        state.profile = next;
        try {
            const data = await window.pretrackApi.patch("/api/profile", {
                target: next.target,
                reward: next.reward,
                consequence: next.consequence,
                exam: next.exam,
                examName: next.examName,
                examDate: next.examDate,
                pomodoro: next.pomodoro,
                prefs: next.prefs
            });
            if (data && data.profile) state.profile = normalizeProfile(data.profile);
            toast("Settings saved.");
        } catch (error) {
            console.error("Unable to save settings:", error);
            toast(error.message || "Could not save. Check your connection and try again.");
        }
        if (!state.timer.running) {
            const seconds = next.pomodoro.focus * 60;
            state.timer = { mode: "focus", running: false, endAt: null, remaining: seconds, total: seconds, subject: state.timer.subject };
            saveTimerState();
        }
        state.settingsRendered = false;
        refreshAll();
    }

    function togglePref(pref, button) {
        if (!["sound", "spaced", "reminders"].includes(pref) || !state.user) return;
        const next = !state.profile.prefs[pref];
        const prefs = { ...state.profile.prefs, [pref]: next };
        state.profile = { ...state.profile, prefs };
        if (button) {
            button.classList.toggle("on", next);
            button.setAttribute("aria-checked", String(next));
        }
        void patchProfile({ prefs });
        toast(`${pref === "sound" ? "Timer sound" : pref === "spaced" ? "Spaced repetition" : "In-app reminders"} ${next ? "on" : "off"}.`);
    }

    /* ---------- Edit past day ---------- */
    function updateEditDayTotal() {
        const hint = byId("editDayHint");
        if (!hint) return;
        let total = 0;
        document.querySelectorAll("#editDaySubjects input[data-edit-subject]").forEach((input) => {
            total += Math.max(0, Math.round(Number(input.value) || 0));
        });
        hint.textContent = `Total: ${total} ${total === 1 ? "question" : "questions"}`;
    }

    function openEditDay(date) {
        const modal = byId("editDayModal");
        if (!modal || !date) return;
        const existing = state.history.find((h) => h.date === date) || null;
        const log = existing || emptyLog(date);
        const dateInput = byId("editDayDate");
        if (dateInput) dateInput.value = date;
        const label = byId("editDayLabel");
        if (label) label.textContent = longDate(date);
        const box = byId("editDaySubjects");
        const subs = log.subjects || {};
        if (box) {
            box.innerHTML = SUBJECTS.map((s, i) => `<div class="form-group">
                <label for="editDaySubject${i}">${esc(s)} questions</label>
                <input type="number" id="editDaySubject${i}" data-edit-subject="${esc(s)}" min="0" max="10000" step="1" value="${Math.round(Number(subs[s]) || 0)}" required>
            </div>`).join("");
        }
        updateEditDayTotal();
        modal.classList.add("show");
        document.body.style.overflow = "hidden";
    }

    function closeEditDay() {
        const modal = byId("editDayModal");
        if (!modal) return;
        modal.classList.remove("show");
        document.body.style.overflow = "";
    }

    async function saveEditDay() {
        if (!state.user) return;
        const date = byId("editDayDate") ? byId("editDayDate").value : "";
        if (!date) return;
        const existing = state.history.find((h) => h.date === date) || null;
        const old = existing || emptyLog(date);
        const subjects = {};
        if (old.subjects && typeof old.subjects === "object") {
            for (const k of Object.keys(old.subjects)) subjects[k] = Math.round(Number(old.subjects[k]) || 0);
        }
        document.querySelectorAll("#editDaySubjects input[data-edit-subject]").forEach((input) => {
            subjects[input.dataset.editSubject] = clamp(Math.round(Number(input.value) || 0), 0, 10000);
        });
        const total = Object.values(subjects).reduce((sum, n) => sum + (Number(n) || 0), 0);
        const saved = await saveDayToServer(date, subjects, true);
        if (!saved) return;
        closeEditDay();
        toast(`Updated ${shortDate(date)}: ${saved.day ? saved.day.total : total} ${(saved.day ? saved.day.total : total) === 1 ? "question" : "questions"}.`);
        refreshAll();
    }

    /* ---------- Exports and profile photo ---------- */
    function csvCell(value) {
        let text = String(value === null || value === undefined ? "" : value);
        // Prevent spreadsheet formula injection (Excel / Google Sheets).
        if (/^[=+\-@\t\r]/.test(text)) {
            text = `'${text}`;
        }
        return `"${text.replace(/"/g, '""')}"`;
    }

    function downloadFile(name, content, type) {
        const blob = new Blob([content], { type });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = name;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
    }

    function exportStatsCsv() {
        const range = analyticsRange();
        const series = daySeries(range.from, range.to);
        const header = ["Date", "Questions", "Daily target", "Target hit", ...SUBJECTS, "Pomodoros", "Focus minutes", "Goal hours", "Goals completed", "Goals planned", "Study hours"];
        const rows = [header];
        series.forEach((d) => {
            rows.push([
                d.date, d.questions, state.profile.target, d.completed ? "yes" : "no",
                ...SUBJECTS.map((s) => d.subjects[s] || 0),
                d.pomodoros, d.focusMinutes, Math.round(d.goalHours * 100) / 100, d.goalDone, d.goalTotal, Math.round(d.hours * 100) / 100
            ]);
        });
        const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
        downloadFile(`pretrack-stats-${todayKey()}.csv`, `\uFEFF${csv}`, "text/csv;charset=utf-8;");
        toast(`Statistics exported: ${rangeLabel(range.from, range.to)}.`);
    }

    function exportAllJson() {
        const profile = { ...state.profile, photo: state.profile.photo ? "[photo omitted]" : "" };
        const payload = {
            exportedAt: new Date().toISOString(),
            account: { email: (state.user && state.user.email) || "", name: displayName() },
            profile,
            dailyLogs: state.history,
            studyGoals: window.pretrackGetGoals ? window.pretrackGetGoals() : []
        };
        downloadFile(`pretrack-data-${todayKey()}.json`, JSON.stringify(payload, null, 2), "application/json");
        toast("All data exported as JSON.");
    }

    function handlePhoto(file) {
        if (!file) return;
        if (!file.type || !file.type.startsWith("image/")) { toast("Pick an image file for your photo."); return; }
        if (file.size > 8 * 1024 * 1024) { toast("Use an image smaller than 8 MB."); return; }
        const reader = new FileReader();
        reader.onload = () => {
            const img = new Image();
            img.onload = () => {
                try {
                    const size = 192;
                    const canvas = document.createElement("canvas");
                    canvas.width = size;
                    canvas.height = size;
                    const ctx = canvas.getContext("2d");
                    const side = Math.min(img.width, img.height);
                    ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
                    const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
                    if (dataUrl.length > 180000) { toast("That image is too heavy. Try a smaller photo."); return; }
                    state.profile = { ...state.profile, photo: dataUrl };
                    toast("Profile photo saved.");
                    refreshAll();
                    void patchProfile({ photo: dataUrl });
                } catch (error) {
                    toast("Could not process that image.");
                }
            };
            img.onerror = () => toast("Could not read that image.");
            img.src = reader.result;
        };
        reader.onerror = () => toast("Could not read that file.");
        reader.readAsDataURL(file);
    }

    /* ---------- Navigation and rendering ---------- */
    function isVisible() {
        return Boolean(state.user && byId("appMain"));
    }

    function renderChrome() {
        if (!isVisible()) return;
        const level = levelInfo(state.profile.xp);
        const levelBadge = byId("chLevelBadge");
        if (levelBadge) levelBadge.textContent = String(level.level);
        const dateEl = byId("chDate");
        if (dateEl) dateEl.textContent = longDate(todayKey());
        const heading = byId("chHeading");
        if (heading) heading.textContent = TAB_TITLES[state.tab] || "Home";
        document.title = `${TAB_TITLES[state.tab] || "Home"} | PreTrack`;
        const sideStreak = byId("wsSideStreak");
        if (sideStreak) sideStreak.textContent = String(calcStreak(state.history, todayKey()));

        const photo = state.profile.photo;
        const acc = byId("accountIcon");
        if (acc) {
            const nextKey = photo || "";
            if (nextKey !== state.renderedProfilePhoto) {
                acc.innerHTML = photo ? `<img src="${esc(photo)}" alt="">` : '<i class="fas fa-user"></i>';
                state.renderedProfilePhoto = nextKey;
            }
        }

        state.notifications = getNotifications();
        const unread = state.notifications.filter((n) => !state.profile.notifRead.includes(n.id));
        const count = byId("chNotifCount");
        if (count) {
            count.hidden = unread.length === 0;
            count.textContent = unread.length > 9 ? "9+" : String(unread.length);
        }
        updateNotifPop();
    }

    function renderReports() {
        const rep = byId("chReportsMount");
        if (rep) rep.innerHTML = reportsHtml();
    }

    function renderView() {
        if (!isVisible()) return;
        currentLog();
        if (!isTimerScreen()) document.body.classList.remove("timer-fs-open");

        const goalsCard = byId("todayGoalsCard");
        if (goalsCard) goalsCard.hidden = !(state.tab === "study" && state.studyTab === "plan");
        const bulkCard = byId("bulkGoalsCard");
        if (bulkCard && goalsCard) bulkCard.hidden = goalsCard.hidden;
        document.querySelectorAll(".ws-subtab[data-tab]").forEach((button) => {
            button.classList.toggle("active", button.dataset.tab === state.studyTab);
        });

        const mount = byId(VIEW_MOUNTS[state.tab]);
        if (!mount) return;
        if (!state.profileReady) {
            mount.innerHTML = '<div class="ch-loading"><div class="loader"></div><p>Loading your workspace…</p></div>';
            return;
        }
        if (state.tab === "home") {
            mount.innerHTML = homeHtml();
        } else if (state.tab === "study") {
            mount.innerHTML = studyHtml();
            if (state.studyTab === "timer") renderTimer();
        } else if (state.tab === "goals") {
            mount.innerHTML = goalsHtml();
        } else if (state.tab === "analytics") {
            mount.innerHTML = analyticsHtml();
            renderReports();
            renderAnalyticsCharts();
            window.dispatchEvent(new CustomEvent("pretrack:historyday", { detail: { date: state.selectedDay } }));
        } else if (state.tab === "profile") {
            mount.innerHTML = profileHtml();
            if (!state.settingsRendered) {
                const sm = byId("chSettingsMount");
                if (sm) {
                    sm.innerHTML = settingsHtml();
                    state.settingsRendered = true;
                }
            }
        }
    }

    function refreshChrome() {
        renderChrome();
    }

    function refreshAll() {
        if (!isVisible()) return;
        currentLog();
        syncSubjects();
        ensureLogSubjects();
        rebuildFocusIndex();
        renderChrome();
        renderView();
        // Settings are re-rendered from fresh data the next time Profile opens.
        if (state.tab !== "profile") state.settingsRendered = false;
    }

    function setNotifOpen(open) {
        state.notifOpen = Boolean(open);
        updateNotifPop();
    }

    function switchStudyTab(tab) {
        if (!STUDY_TABS.includes(tab)) return;
        state.studyTab = tab;
        state.studyGoalEditId = null;
        state.revEditId = null;
        state.noteEditId = null;
        document.body.classList.remove("timer-fs-open");
        refreshAll();
    }

    function applyView(detail) {
        const parts = (window.location.hash || "").replace("#", "").split("/");
        const hashSub = parts[1] || "";
        const view = (detail && detail.view) || parts[0];
        if (!VIEWS.includes(view)) return;
        const sub = (detail && detail.subtab) || state.pendingSubtab || hashSub || null;
        state.pendingSubtab = null;
        if (view !== state.tab) state.settingsRendered = false;
        state.tab = view;
        if (view === "study" && STUDY_TABS.includes(sub)) state.studyTab = sub;
        state.notifOpen = false;
        document.body.classList.remove("timer-fs-open");
        updateNotifPop();
        openChallengeView();

        const anchors = {
            "goals:challenge": "secChallenge",
            "goals:tracker": "secTracker",
            "goals:achievements": "secAchievements",
            "analytics:calendar": "secCalendar",
            "profile:settings": "secSettings",
            "profile:overview": "chProfileMount"
        };
        const anchor = (view === "profile" && sub === "settings") ? "secSettings" : anchors[`${view}:${sub}`];
        if (anchor) {
            window.setTimeout(() => {
                const el = byId(anchor);
                if (el && !el.hidden) el.scrollIntoView({ behavior: "smooth", block: "start" });
            }, 90);
        }
    }

    function goView(view, subtab) {
        if (!VIEWS.includes(view)) return;
        const target = subtab ? `#${view}/${subtab}` : `#${view}`;
        if (window.location.hash === target) {
            applyView({ view, subtab: subtab || null });
            return;
        }
        window.location.hash = target;
    }

    function quickAction(target) {
        switch (target) {
            case "add-goal": {
                const btn = byId("addGoalBtn");
                if (btn) btn.click();
                break;
            }
            case "tracker":
            case "quick-add":
                goView("goals", "tracker");
                break;
            case "timer":
                goView("study", "timer");
                break;
            case "revision":
                goView("study", "revision");
                break;
            case "note":
                goView("study", "notes");
                break;
            case "challenge":
                goView("goals", "challenge");
                break;
            case "calendar":
                goView("analytics", "calendar");
                break;
            case "settings":
                goView("profile", "settings");
                break;
            case "achievements":
                goView("goals", "achievements");
                break;
            default:
                break;
        }
    }

    function updateDashboardPrefs(patch) {
        const prefs = { ...state.profile.prefs, ...patch };
        state.profile = { ...state.profile, prefs };
        refreshAll();
        void patchProfile({ prefs });
    }

    function runAction(action, el) {
        switch (action) {
            case "sign-out":
                if (window.pretrackApi) {
                    window.pretrackApi.post("/api/auth/logout")
                        .then(() => {
                            window.dispatchEvent(new CustomEvent("pretrack:authchange", { detail: { user: null } }));
                        })
                        .catch((error) => {
                            console.error("Unable to sign out:", error);
                            toast("Unable to sign out. Please try again.");
                        });
                }
                break;
            case "quick":
                quickAction(el.dataset.target);
                break;
            case "study-tab":
                switchStudyTab(el.dataset.tab);
                break;
            case "open-notif":
                openNotification(Number(el.dataset.index));
                break;
            case "mark-all-read":
                void markNotificationsRead(state.notifications.map((n) => n.id));
                break;
            case "new-quote":
                state.quoteOffset += 1;
                refreshAll();
                break;
            case "pick-subject":
                if (SUBJECTS.includes(el.dataset.subject)) {
                    state.activeSubject = el.dataset.subject;
                    refreshAll();
                }
                break;
            case "set-amount": {
                const value = Number(el.dataset.amount);
                if (QUICK_AMOUNTS.includes(value)) {
                    state.amount = value;
                    refreshAll();
                }
                break;
            }
            case "count-plus":
                void changeCount(state.amount);
                break;
            case "count-minus":
                void changeCount(-state.amount);
                break;
            case "count-custom": {
                const input = byId("chCustomAmount");
                const value = clamp(Math.round(Number(input ? input.value : 0) || 0), 0, 500);
                if (value <= 0) { toast("Enter a number from 1 to 500."); return; }
                void changeCount(value);
                break;
            }
            case "count-reset":
                void resetSubjectCount();
                break;
            case "reset-subject":
                void resetSubjectCount(el.dataset.subject);
                break;
            case "claim-mission":
                void claimMission(el.dataset.id);
                break;
            case "claim-weekly":
                void claimWeeklyMission(el.dataset.id);
                break;
            case "timer-toggle":
                toggleTimer();
                break;
            case "timer-reset":
                resetTimer();
                break;
            case "timer-fullscreen":
                toggleTimerFullscreen();
                break;
            case "timer-mode":
                switchTimerMode(el.dataset.mode);
                break;
            case "add-subject":
                void addSubject();
                break;
            case "remove-subject":
                if (el.dataset.subject) void removeSubject(el.dataset.subject);
                break;
            case "toggle-pref":
                togglePref(el.dataset.pref, el);
                break;
            case "toggle-customize":
                state.customizeOpen = !state.customizeOpen;
                if (state.tab !== "home") goView("home");
                else refreshAll();
                break;
            case "dash-toggle": {
                const id = el.dataset.id;
                const hidden = state.profile.prefs.hidden.includes(id)
                    ? state.profile.prefs.hidden.filter((x) => x !== id)
                    : [...state.profile.prefs.hidden, id];
                updateDashboardPrefs({ hidden });
                break;
            }
            case "dash-move": {
                const id = el.dataset.id;
                const dir = Number(el.dataset.dir);
                const order = state.profile.prefs.dashboard.slice();
                const index = order.indexOf(id);
                const swap = index + dir;
                if (index < 0 || swap < 0 || swap >= order.length) return;
                [order[index], order[swap]] = [order[swap], order[index]];
                updateDashboardPrefs({ dashboard: order });
                break;
            }
            case "sg-step": {
                const delta = Number(el.dataset.delta);
                updateStudyGoal(el.dataset.id, (g) => {
                    if (delta === 0) return { ...g, done: false, current: Math.min(g.current, Math.max(0, g.target - 1)) };
                    const current = clamp(g.current + delta, 0, g.target);
                    return { ...g, current, done: current >= g.target };
                });
                break;
            }
            case "sg-complete":
                updateStudyGoal(el.dataset.id, (g) => ({ ...g, current: g.target, done: true }));
                break;
            case "sg-edit":
                state.studyGoalEditId = el.dataset.id;
                refreshAll();
                window.setTimeout(() => { const box = document.querySelector(".ws-add-box[open]"); if (box) box.scrollIntoView({ behavior: "smooth", block: "start" }); }, 60);
                break;
            case "sg-cancel":
                state.studyGoalEditId = null;
                refreshAll();
                break;
            case "sg-delete": {
                const goal = state.profile.studyGoals.find((g) => g.id === el.dataset.id);
                if (!goal || !window.confirm(`Delete study goal "${goal.title}"?`)) return;
                void saveStudyGoalList(state.profile.studyGoals.filter((g) => g.id !== goal.id), "Study goal deleted.");
                break;
            }
            case "rev-revise":
                reviseTopic(el.dataset.id);
                break;
            case "rev-edit":
                state.revEditId = el.dataset.id;
                refreshAll();
                window.setTimeout(() => { const box = document.querySelector(".ws-add-box[open]"); if (box) box.scrollIntoView({ behavior: "smooth", block: "start" }); }, 60);
                break;
            case "rev-cancel":
                state.revEditId = null;
                refreshAll();
                break;
            case "rev-delete": {
                const rev = state.profile.revision.find((r) => r.id === el.dataset.id);
                if (!rev || !window.confirm(`Delete revision topic "${rev.topic}"?`)) return;
                const list = state.profile.revision.filter((r) => r.id !== rev.id);
                state.profile = { ...state.profile, revision: list };
                toast("Revision topic deleted.");
                refreshAll();
                void patchProfile({ revision: list });
                break;
            }
            case "note-edit":
                state.noteEditId = el.dataset.id;
                refreshAll();
                window.setTimeout(() => { const box = document.querySelector(".ws-add-box[open]"); if (box) box.scrollIntoView({ behavior: "smooth", block: "start" }); }, 60);
                break;
            case "note-cancel":
                state.noteEditId = null;
                refreshAll();
                break;
            case "note-delete": {
                const note = state.profile.notes.find((n) => n.id === el.dataset.id);
                if (!note || !window.confirm(`Delete note "${note.title}"?`)) return;
                const list = state.profile.notes.filter((n) => n.id !== note.id);
                state.profile = { ...state.profile, notes: list };
                toast("Note deleted.");
                refreshAll();
                void patchProfile({ notes: list });
                break;
            }
            case "set-range": {
                const value = el.dataset.range;
                if (value === "custom") {
                    const today = todayKey();
                    state.analytics = {
                        range: "custom",
                        from: state.analytics.from || addDays(today, -13),
                        to: state.analytics.to || today
                    };
                } else if ([7, 30, 90].includes(Number(value))) {
                    state.analytics = { ...state.analytics, range: Number(value) };
                }
                state.historyLimit = 30;
                refreshAll();
                break;
            }
            case "history-more":
                state.historyLimit = (state.historyLimit || 30) + 30;
                refreshAll();
                break;
            case "heat-prev":
                shiftHeatMonth(-1);
                break;
            case "heat-next":
                shiftHeatMonth(1);
                break;
            case "heat-day":
                if (el.dataset.date) {
                    state.selectedDay = el.dataset.date;
                    refreshAll();
                }
                break;
            case "start-challenge":
                startChallenge(el.dataset.id);
                break;
            case "cancel-challenge":
                cancelChallenge();
                break;
            case "edit-day":
                if (el.dataset.date) openEditDay(el.dataset.date);
                break;
            case "export-stats":
                exportStatsCsv();
                break;
            case "export-json":
                exportAllJson();
                break;
            case "remove-photo":
                if (!state.profile.photo || !window.confirm("Remove your profile photo?")) return;
                state.profile = { ...state.profile, photo: "" };
                toast("Profile photo removed.");
                refreshAll();
                void patchProfile({ photo: "" });
                break;
            default:
                break;
        }
    }

    /* ---------- Events ---------- */
    function bindEvents() {
        document.addEventListener("click", (event) => {
            const viewLink = event.target.closest("a[data-view]");
            if (viewLink) {
                event.preventDefault();
                goView(viewLink.dataset.view, viewLink.dataset.subtab || null);
                const mobileOpen = document.getElementById("accountDropdown");
                if (mobileOpen) mobileOpen.classList.remove("open");
                return;
            }

            const actionEl = event.target.closest("[data-action]");
            if (actionEl) {
                const action = actionEl.dataset.action;
                if (actionEl.tagName === "A" && actionEl.getAttribute("href") === "#") event.preventDefault();
                if (action === "sign-out" || action === "open-notif" || action === "mark-all-read") event.preventDefault();
                runAction(action, actionEl);
                if (!event.target.closest(".pop-wrap")) setNotifOpen(false);
                return;
            }

            if (!event.target.closest(".pop-wrap")) setNotifOpen(false);
        });

        document.addEventListener("change", (event) => {
            const target = event.target;
            if (!target) return;
            if (target.id === "chTimerSubject") {
                if (SUBJECTS.includes(target.value)) {
                    state.timer.subject = target.value;
                    state.activeSubject = target.value;
                    saveTimerState();
                }
            } else if (target.id === "wsPhotoInput") {
                handlePhoto(target.files && target.files[0]);
            } else if (target.id === "wsNoteSubjectFilter") {
                filterNotes();
            }
        });

        document.addEventListener("input", (event) => {
            if (event.target && event.target.id === "wsNoteSearch") filterNotes();
            if (event.target && event.target.closest && event.target.closest("#editDaySubjects")) updateEditDayTotal();
        });

        const notifBtn = byId("chNotifBtn");
        if (notifBtn) {
            notifBtn.addEventListener("click", (event) => {
                event.stopPropagation();
                setNotifOpen(!state.notifOpen);
            });
        }

        byId("closeEditDayModal")?.addEventListener("click", closeEditDay);
        byId("cancelEditDay")?.addEventListener("click", closeEditDay);

        document.addEventListener("submit", (event) => {
            const form = event.target;
            if (!form) return;
            if (form.id === "editDayForm") {
                event.preventDefault();
                void saveEditDay();
                return;
            }
            if (!form.dataset || !form.dataset.form) return;
            event.preventDefault();
            const kind = form.dataset.form;
            if (kind === "study-goal") saveStudyGoalForm(form);
            else if (kind === "revision-save") saveRevisionForm(form);
            else if (kind === "note-save") saveNoteForm(form);
            else if (kind === "settings") void saveSettings();
            else if (kind === "custom-range") {
                const from = byId("wsRangeFrom") ? byId("wsRangeFrom").value : "";
                const to = byId("wsRangeTo") ? byId("wsRangeTo").value : "";
                if (!isDateKey(from) || !isDateKey(to)) { toast("Pick a start date and an end date."); return; }
                state.analytics = { range: "custom", from, to };
                state.historyLimit = 30;
                refreshAll();
            }
        });

        let keyPrefix = "";
        document.addEventListener("keydown", (event) => {
            if (event.key === "Escape" && state.notifOpen) {
                state.notifOpen = false;
                updateNotifPop();
            }
            if (event.key === "Escape" && document.body.classList.contains("timer-fs-open")) {
                setTimerFullscreen(false);
            }
            const target = event.target;
            const tag = target && target.tagName ? target.tagName : "";
            if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag) || (target && target.isContentEditable)) return;
            if (event.ctrlKey || event.metaKey || event.altKey) return;
            if (document.querySelector(".modal.show")) return;
            if (!isVisible()) return;

            const key = event.key.toLowerCase();
            if (keyPrefix === "g") {
                keyPrefix = "";
                const map = { h: "home", s: "study", g: "goals", a: "analytics", p: "profile" };
                if (map[key]) {
                    event.preventDefault();
                    goView(map[key]);
                }
                return;
            }
            if (key === "g") {
                keyPrefix = "g";
                window.setTimeout(() => { keyPrefix = ""; }, 900);
                return;
            }
            if (key === "t") {
                event.preventDefault();
                quickAction("timer");
            } else if (key === "n") {
                event.preventDefault();
                quickAction("add-goal");
            }
        });
    }

    /* ---------- Auth lifecycle ---------- */
    function initialView() {
        const parts = (window.location.hash || "").replace("#", "").split("/");
        const raw = parts[0];
        const map = { dashboard: "home", history: "analytics", reports: "analytics", rewards: "goals", settings: "profile", challenge: "goals" };
        const view = map[raw] || raw;
        if (view === "study" && STUDY_TABS.includes(parts[1])) state.studyTab = parts[1];
        return VIEWS.includes(view) ? view : "home";
    }

    function resetLocalState() {
        const fresh = defaultProfile();
        stopTimerTick();
        Object.keys(state.charts).forEach((key) => {
            try { state.charts[key].destroy(); } catch (error) { /* ignore */ }
        });
        state.charts = {};
        state.log = emptyLog(todayKey());
        state.history = [];
        state.profile = fresh;
        state.profileReady = false;
        state.activeSubject = "Physics";
        state.amount = 5;
        state.studyTab = "plan";
        state.tab = initialView();
        state.saving = false;
        state.selectedDay = todayKey();
        state.historySubject = "Physics";
        state.quoteOffset = 0;
        state.heatMonth = todayKey().slice(0, 7);
        const freshTimer = fresh.pomodoro.focus * 60;
        state.timer = { mode: "focus", running: false, endAt: null, remaining: freshTimer, total: freshTimer, subject: null };
        state.notifOpen = false;
        state.notifications = [];
        state.settingsRendered = false;
        state.pendingSubtab = null;
        state.analytics = { range: 7, from: "", to: "" };
        state.studyGoalEditId = null;
        state.revEditId = null;
        state.noteEditId = null;
        state.customizeOpen = false;
        state.historyLimit = 30;
        state.focusIndex = {};
        state.renderedProfilePhoto = "";
        document.body.classList.remove("timer-fs-open");
        syncSubjects();
    }

    function openChallengeView() {
        if (!state.user) return;
        renderChrome();
        renderView();
    }

    function handleAuth(user) {
        if (!user) {
            cleanupSubscriptions();
            state.user = null;
            state.profileReady = false;
            state.notifOpen = false;
            updateNotifPop();
            return;
        }

        const sameUser = Boolean(state.user && state.user.uid === user.uid);
        state.user = user;

        if (sameUser) {
            if (isVisible()) refreshAll();
            return;
        }

        cleanupSubscriptions();
        resetLocalState();
        restoreTimerState(state.user.uid);

        if (isVisible()) {
            renderChrome();
            renderView();
        }
        void loadWorkspace();
    }

    function initialize() {
        if (!window.pretrackApi) {
            console.error("PreTrack API helper is unavailable.");
            return;
        }
        state.tab = initialView();
        bindEvents();
        window.addEventListener("pretrack:authchange", (event) => {
            const user = event.detail ? event.detail.user : null;
            handleAuth(user);
        });
        if (window.__pretrackUser) {
            handleAuth(window.__pretrackUser);
        }
        // Start a fresh day in an open tab without a page reload.
        window.setInterval(() => {
            if (state.user && state.log && state.log.date !== todayKey()) void loadWorkspace();
        }, 60000);
        document.addEventListener("visibilitychange", () => {
            if (document.hidden) {
                state.lastHiddenAt = Date.now();
                return;
            }
            if (!state.user) return;
            const stale = state.lastHiddenAt && (Date.now() - state.lastHiddenAt) > 30000;
            if ((state.log && state.log.date !== todayKey()) || stale) {
                void loadWorkspace();
            }
        });
        window.addEventListener("hashchange", () => {
            const parts = (window.location.hash || "").replace("#", "").split("/");
            const raw = parts[0] || "home";
            const map = { dashboard: "home", history: "analytics", reports: "analytics", rewards: "goals", settings: "profile", challenge: "goals" };
            const view = map[raw] || raw;
            if (VIEWS.includes(view) && view !== state.tab) applyView({ view, subtab: parts[1] || null });
        });
        window.addEventListener("pretrack:viewchange", (event) => {
            applyView(event.detail || {});
        });
        window.addEventListener("pretrack:goalschange", (event) => {
            state.goalDays = (event.detail && event.detail.days) || {};
            if (isVisible() && state.profileReady && ["home", "study", "analytics"].includes(state.tab)) refreshAll();
        });
        window.addEventListener("pretrack:namechange", (event) => {
            if (!state.user || !state.profileReady) return;
            const name = cleanName(event.detail && event.detail.name);
            if (!name || state.profile.displayName === name) return;
            state.profile = { ...state.profile, displayName: name };
            void patchProfile({ displayName: name });
            if (isVisible()) refreshAll();
        });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initialize);
    } else {
        initialize();
    }
})();

// 100 Questions Challenge for PreTrack.
// Daily question target, subject counts, missions, XP, badges, Pomodoro, reports.
// Uses the same Firebase login, config and users/{uid} profile as PreTrack.
(function () {
    "use strict";

    /* ---------- Constants ---------- */
    const DEFAULT_SUBJECTS = ["Physics", "Chemistry", "Mathematics"];
    const DEFAULT_SUBJECT_COLORS = { Physics: "#5b8ef0", Chemistry: "#56b892", Mathematics: "#dcb880" };
    const SUBJECT_COLOR_PALETTE = ["#74b3d6", "#c98fae", "#57b0a6", "#d89a63", "#a78ac9", "#dd8590", "#6cc79c", "#8fd6dd", "#e0b25c", "#5b8ef0"];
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
    const POMO_RADIUS = (150 - 11) / 2;
    const POMO_CIRCUMFERENCE = 2 * Math.PI * POMO_RADIUS;

    const NAV_ITEMS = [
        { id: "today", label: "Today", icon: "fa-bullseye" },
        { id: "history", label: "History", icon: "fa-chart-simple" },
        { id: "reports", label: "Reports", icon: "fa-arrow-trend-up" },
        { id: "rewards", label: "Rewards", icon: "fa-trophy" },
        { id: "settings", label: "Settings", icon: "fa-gear" }
    ];
    const TAB_TITLES = {
        today: "Dashboard",
        history: "History",
        reports: "Reports",
        rewards: "Rewards",
        settings: "Settings"
    };
    const VIEW_MOUNTS = {
        today: "chTodayMount",
        history: "chHistoryMount",
        reports: "chReportsMount",
        rewards: "chRewardsMount",
        settings: "chSettingsMount"
    };
    const NOTIF_ICONS = {
        exam: "fa-graduation-cap",
        mission: "fa-gift",
        target: "fa-circle-check",
        streak: "fa-fire",
        missed: "fa-triangle-exclamation",
        badge: "fa-award"
    };

    /* ---------- Dates (all local, ISO keys "YYYY-MM-DD") ---------- */
    const pad = (n) => String(n).padStart(2, "0");
    const toKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const todayKey = () => toKey(new Date());
    const fromKey = (key) => {
        const [y, m, d] = key.split("-").map(Number);
        return new Date(y, m - 1, d, 12);
    };
    const addDays = (key, n) => {
        const d = fromKey(key);
        d.setDate(d.getDate() + n);
        return toKey(d);
    };
    const dayDiff = (a, b) => {
        const [ay, am, ad] = a.split("-").map(Number);
        const [by, bm, bd] = b.split("-").map(Number);
        return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
    };
    const startOfWeek = (key) => {
        const day = fromKey(key).getDay(); // 0 = Sunday
        return addDays(key, -((day + 6) % 7)); // Monday = first day
    };
    const shortDate = (key) => fromKey(key).toLocaleDateString(undefined, { month: "short", day: "numeric" });
    const longDate = (key) => fromKey(key).toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
    const rangeLabel = (start, end) => `${shortDate(start)} – ${shortDate(end)}`;
    const weekdayShort = (key) => fromKey(key).toLocaleDateString(undefined, { weekday: "short" });

    /* ---------- Defaults ---------- */
    const emptyLog = (date, subjects = SUBJECTS) => {
        const subs = {};
        for (const s of subjects) subs[s] = 0;
        return { date, total: 0, subjects: subs, completed: false, pomodoros: 0 };
    };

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
        challenge: null,
        pomodoro: { focus: 25, break: 5 },
        joinedDate: todayKey(),
        examName: "JEE Main 2027",
        examDate: "2027-01-24",
        displayName: "",
        notifRead: []
    });

    function normalizeProfile(raw) {
        const base = defaultProfile();
        if (!raw || typeof raw !== "object") return base;
        const subjects = Array.isArray(raw.subjects)
            ? [...new Set(raw.subjects.map((s) => String(s || "").trim()).filter(Boolean))]
            : [...DEFAULT_SUBJECTS];
        const subjectColors = { ...DEFAULT_SUBJECT_COLORS, ...(raw.subjectColors && typeof raw.subjectColors === "object" ? raw.subjectColors : {}) };
        for (const s of subjects) if (!subjectColors[s]) subjectColors[s] = subjectColorFor(s);
        return {
            ...base,
            ...raw,
            subjects,
            subjectColors,
            target: Math.max(1, Number(raw.target) || base.target),
            xp: Math.max(0, Number(raw.xp) || 0),
            coins: Math.max(0, Number(raw.coins) || 0),
            badges: Array.isArray(raw.badges) ? raw.badges.filter((b) => typeof b === "string") : [],
            missions: raw.missions && typeof raw.missions === "object" ? raw.missions : {},
            challenge: raw.challenge || null,
            pomodoro: {
                focus: Math.max(1, Number(raw.pomodoro && raw.pomodoro.focus) || base.pomodoro.focus),
                break: Math.max(1, Number(raw.pomodoro && raw.pomodoro.break) || base.pomodoro.break)
            },
            joinedDate: raw.joinedDate || base.joinedDate,
            examName: typeof raw.examName === "string" && raw.examName.trim()
                ? raw.examName.trim().slice(0, 40) : base.examName,
            examDate: typeof raw.examDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.examDate)
                ? raw.examDate : base.examDate,
            displayName: typeof raw.displayName === "string"
                ? raw.displayName.trim().replace(/\s+/g, " ").slice(0, 30) : base.displayName,
            notifRead: Array.isArray(raw.notifRead)
                ? raw.notifRead.filter((n) => typeof n === "string").slice(-100) : []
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
        ensureLogSubjects();
    }

    function ensureLogSubjects() {
        if (!state.log) state.log = emptyLog(todayKey());
        if (!state.log.subjects || typeof state.log.subjects !== "object") state.log.subjects = {};
        for (const s of SUBJECTS) if (!(s in state.log.subjects)) state.log.subjects[s] = 0;
    }

    function subjectNameValid(name) {
        const n = String(name || "").trim();
        if (!n || n.length > 24) return false;
        return !SUBJECTS.some((s) => s.toLowerCase() === n.toLowerCase());
    }

    async function addSubject() {
        if (!state.user) return;
        const raw = window.prompt("New subject name (for example Biology or English):");
        const name = raw ? raw.trim() : "";
        if (!name) return;
        if (!subjectNameValid(name)) { toast("That subject already exists or is not valid."); return; }
        const nextSubjects = [...SUBJECTS, name];
        const nextColors = { ...SUBJECT_COLORS, [name]: subjectColorFor(name) };
        const nextProfile = { ...state.profile, subjects: nextSubjects, subjectColors: nextColors };
        state.profile = nextProfile;
        syncSubjects();
        state.settingsRendered = false;
        refreshAll();
        try {
            await state.db.collection("users").doc(state.user.uid).set({ subjects: nextSubjects, subjectColors: nextColors }, { merge: true });
        } catch (error) {
            console.error("Unable to save subject:", error);
            toast("Could not save the subject.");
        }
    }

    async function removeSubject(name) {
        if (!state.user) return;
        if (SUBJECTS.length <= 1) { toast("Keep at least one subject."); return; }
        if (!SUBJECTS.includes(name)) return;
        if (!window.confirm(`Remove "${name}"? Old counts stay in history, but it will not be tracked anymore.`)) return;
        const nextSubjects = SUBJECTS.filter((s) => s !== name);
        const nextColors = { ...SUBJECT_COLORS };
        delete nextColors[name];
        const nextProfile = { ...state.profile, subjects: nextSubjects, subjectColors: nextColors };
        if (state.activeSubject === name) state.activeSubject = nextSubjects[0];
        state.profile = nextProfile;
        syncSubjects();
        state.settingsRendered = false;
        refreshAll();
        try {
            await state.db.collection("users").doc(state.user.uid).set({ subjects: nextSubjects, subjectColors: nextColors }, { merge: true });
        } catch (error) {
            console.error("Unable to remove subject:", error);
            toast("Could not remove the subject.");
        }
    }

    /* ---------- Streak ---------- */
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

    /* ---------- Levels ---------- */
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

    /* ---------- Daily missions ---------- */
    const MISSION_POOL = [
        { title: "Solve 5 Physics questions", type: "subject", subject: "Physics", target: 5, xp: 20, coins: 10 },
        { title: "Solve 10 Chemistry questions", type: "subject", subject: "Chemistry", target: 10, xp: 30, coins: 15 },
        { title: "Solve 10 Mathematics questions", type: "subject", subject: "Mathematics", target: 10, xp: 30, coins: 15 },
        { title: "Solve 10 Physics questions", type: "subject", subject: "Physics", target: 10, xp: 30, coins: 15 },
        { title: "Solve 25 questions in total", type: "total", target: 25, xp: 30, coins: 15 },
        { title: "Solve 40 questions in total", type: "total", target: 40, xp: 50, coins: 25 },
        { title: "Finish 1 Pomodoro focus session", type: "pomodoro", target: 1, xp: 40, coins: 20 },
        { title: "Finish 2 Pomodoro focus sessions", type: "pomodoro", target: 2, xp: 60, coins: 30 },
        { title: "Solve 15 Mathematics questions", type: "subject", subject: "Mathematics", target: 15, xp: 40, coins: 20 },
        { title: "Solve 15 Physics questions", type: "subject", subject: "Physics", target: 15, xp: 40, coins: 20 },
        { title: "Solve 15 Chemistry questions", type: "subject", subject: "Chemistry", target: 15, xp: 40, coins: 20 },
        { title: "Solve 60 questions in total", type: "total", target: 60, xp: 70, coins: 35 },
        { title: "Solve 5 Chemistry questions", type: "subject", subject: "Chemistry", target: 5, xp: 20, coins: 10 },
        { title: "Solve 5 Mathematics questions", type: "subject", subject: "Mathematics", target: 5, xp: 20, coins: 10 },
        { title: "Solve 20 Physics questions", type: "subject", subject: "Physics", target: 20, xp: 50, coins: 25 },
        { title: "Solve 20 Chemistry questions", type: "subject", subject: "Chemistry", target: 20, xp: 50, coins: 25 },
        { title: "Solve 20 Mathematics questions", type: "subject", subject: "Mathematics", target: 20, xp: 50, coins: 25 },
        { title: "Solve 50 questions in total", type: "total", target: 50, xp: 60, coins: 30 },
        { title: "Solve 80 questions in total", type: "total", target: 80, xp: 90, coins: 45 },
        { title: "Solve 100 questions in total", type: "total", target: 100, xp: 110, coins: 55 },
        { title: "Finish 3 Pomodoro focus sessions", type: "pomodoro", target: 3, xp: 80, coins: 40 },
        { title: "Finish 4 Pomodoro focus sessions", type: "pomodoro", target: 4, xp: 100, coins: 50 },
        { title: "Solve 25 Physics questions", type: "subject", subject: "Physics", target: 25, xp: 60, coins: 30 },
        { title: "Solve 25 Chemistry questions", type: "subject", subject: "Chemistry", target: 25, xp: 60, coins: 30 },
        { title: "Solve 25 Mathematics questions", type: "subject", subject: "Mathematics", target: 25, xp: 60, coins: 30 },
        { title: "Solve 30 Physics questions", type: "subject", subject: "Physics", target: 30, xp: 75, coins: 35 },
        { title: "Solve 30 Chemistry questions", type: "subject", subject: "Chemistry", target: 30, xp: 75, coins: 35 },
        { title: "Solve 30 Mathematics questions", type: "subject", subject: "Mathematics", target: 30, xp: 75, coins: 35 },
        { title: "Finish 5 Pomodoro focus sessions", type: "pomodoro", target: 5, xp: 120, coins: 60 }
    ];

    function missionsForDate(date) {
        const dayNum = Math.floor(Date.parse(`${date}T00:00:00Z`) / 86400000);
        const start = (((dayNum * 5) % MISSION_POOL.length) + MISSION_POOL.length) % MISSION_POOL.length;
        return Array.from({ length: MISSIONS_PER_DAY }, (_, offset) => {
            const index = (start + offset) % MISSION_POOL.length;
            return { ...MISSION_POOL[index], id: `${date}-${index}`, claimed: false };
        });
    }

    function missionProgress(mission, log) {
        if (mission.type === "subject") return mission.subject ? (log.subjects[mission.subject] || 0) : 0;
        if (mission.type === "pomodoro") return log.pomodoros || 0;
        return log.total;
    }

    function missionDayFor(date, profile) {
        const stored = profile.missions && profile.missions[date];
        const fresh = missionsForDate(date);
        if (!stored || !Array.isArray(stored.missions) || stored.missions.length === 0) {
            return { date, missions: fresh };
        }
        const prefix = `${date}-`;
        let changed = stored.missions.length !== MISSIONS_PER_DAY;
        const kept = stored.missions.map((m) => {
            if (m && (m.type !== "subject" || (m.subject && SUBJECTS.includes(m.subject)))) return m;
            changed = true;
            const idx = m && typeof m.id === "string" && m.id.startsWith(prefix)
                ? Number(m.id.slice(prefix.length)) : NaN;
            if (Number.isInteger(idx) && MISSION_POOL[idx]) {
                return { ...MISSION_POOL[idx], id: `${date}-${idx}`, claimed: false };
            }
            return null;
        }).filter((m) => m !== null);
        if (!changed) return stored;
        const used = new Set(kept.map((m) => m.id));
        const fill = fresh.filter((m) => !used.has(m.id));
        return { date, missions: [...kept, ...fill].slice(0, MISSIONS_PER_DAY) };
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

    /* ---------- Badges ---------- */
    const BADGES = [
        { id: "first-target", name: "First Target Hit", description: "Reach your daily target for the first time." },
        { id: "streak-3", name: "3-Day Streak", description: "Hit your daily target 3 days in a row." },
        { id: "streak-7", name: "7-Day Streak", description: "Hit your daily target 7 days in a row." },
        { id: "streak-30", name: "30-Day Streak", description: "Hit your daily target 30 days in a row." },
        { id: "total-1000", name: "1000 Questions", description: "Solve 1000 questions in total." },
        { id: "perfect-week", name: "Perfect Week", description: "Hit your target every day of a Monday–Sunday week." }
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
                if (!done.has(addDays(w, i))) {
                    all = false;
                    break;
                }
            }
            if (all) return true;
        }
        return false;
    }

    function earnedBadges(history, streak, today = todayKey()) {
        const earned = [];
        if (history.some((h) => h.completed)) earned.push("first-target");
        if (streak >= 3) earned.push("streak-3");
        if (streak >= 7) earned.push("streak-7");
        if (streak >= 30) earned.push("streak-30");
        if (history.reduce((sum, h) => sum + h.total, 0) >= 1000) earned.push("total-1000");
        if (hasPerfectWeek(history, today)) earned.push("perfect-week");
        return earned;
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

    /* ---------- Missed days ---------- */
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

    /* ---------- Stats and weekly reports ---------- */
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
        let bestDay = null;
        for (let i = 0; i < 7; i += 1) {
            const log = byDate.get(addDays(start, i));
            if (!log) continue;
            daysLogged += 1;
            total += log.total;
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
        return { start, end: addDays(start, 6), total, subjects, daysHit, daysLogged, bestDay, prevTotal, trend };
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
        { text: "I never dreamed about success. I worked for it.", author: "Estee Lauder" },
        { text: "Quality is not an act. It is a habit.", author: "Aristotle" },
        { text: "The only way to learn mathematics is to do mathematics.", author: "Paul Halmos" },
        { text: "Somewhere, something incredible is waiting to be known.", author: "Carl Sagan" },
        { text: "There are no shortcuts to any place worth going.", author: "Beverly Sills" },
        { text: "Energy and persistence conquer all things.", author: "Benjamin Franklin" },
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
        if (!/^\d{4}-\d{2}-\d{2}$/.test(examDate)) return empty;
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

    /* ---------- Helpers ---------- */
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

    /* ---------- State ---------- */
    const state = {
        user: null,
        db: null,
        log: emptyLog(todayKey()),
        history: [],
        profile: defaultProfile(),
        profileReady: false,
        activeSubject: "Physics",
        amount: 5,
        tab: "today",
        saving: false,
        selectedDay: todayKey(),
        goalDays: {},
        historySubject: "Physics",
        quoteOffset: 0,
        heatMonth: todayKey().slice(0, 7),
        timer: { mode: "focus", running: false, endAt: null, remaining: 25 * 60 },
        notifOpen: false,
        notifications: [],
        unsubProfile: null,
        unsubDays: null,
        timerTickId: null,
        clockId: null,
        toastTimer: null,
        missionsSyncing: false,
        settingsRendered: false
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
        el.textContent = `${text} ✓`;
        el.hidden = false;
        window.clearTimeout(state.toastTimer);
        state.toastTimer = window.setTimeout(() => {
            el.hidden = true;
        }, 5500);
    }

    function setSaving(value) {
        state.saving = value;
        const label = byId("chSaving");
        if (label) label.textContent = value ? "Saving…" : "Auto-saves to cloud";
    }

    /* ---------- Firebase helpers ---------- */
    function patchProfile(patch) {
        if (!state.user || !state.db) return Promise.resolve();
        return state.db.collection("users").doc(state.user.uid).set(patch, { merge: true })
            .catch((error) => {
                console.error("Unable to save profile:", error);
                toast("Could not save. Check your connection and Firebase rules.");
            });
    }

    async function persistLog(next, nextProfile) {
        if (!state.user || !state.db) return;
        setSaving(true);
        try {
            await state.db.collection("users").doc(state.user.uid)
                .collection("days").doc(next.date)
                .set({ ...next, updatedAt: firebase.firestore.FieldValue.serverTimestamp() });
            if (nextProfile) {
                await state.db.collection("users").doc(state.user.uid).set(nextProfile, { merge: true });
            }
        } catch (error) {
            console.error("Unable to save daily log:", error);
            toast("Could not save. Check your connection and Firebase rules.");
        } finally {
            setSaving(false);
        }
    }

    function cleanupSubscriptions() {
        if (state.unsubProfile) { state.unsubProfile(); state.unsubProfile = null; }
        if (state.unsubDays) { state.unsubDays(); state.unsubDays = null; }
        stopTimerTick();
    }

    function subscribeUser() {
        const uid = state.user.uid;
        const userRef = state.db.collection("users").doc(uid);

        state.unsubProfile = userRef.onSnapshot((snap) => {
            if (snap.exists) {
                state.profile = normalizeProfile(snap.data());
                syncSubjects();
            } else {
                state.profile = defaultProfile();
                userRef.set({ ...defaultProfile(), createdAt: firebase.firestore.FieldValue.serverTimestamp() }, { merge: true })
                    .catch((error) => console.error("Unable to create profile:", error));
            }
            syncSubjects();
            ensureLogSubjects();
            state.profileReady = true;
            ensureMissions();
            checkBadges();
            refreshAll();
        }, (error) => {
            console.error("Unable to load challenge profile:", error);
            state.profileReady = true;
            toast("Could not load your profile. Check your connection and Firestore rules.");
            refreshAll();
        });

        state.unsubDays = userRef.collection("days").onSnapshot((snap) => {
            syncSubjects();
            const rows = snap.docs.map((doc) => {
                const raw = doc.data() || {};
                const subjects = {};
                for (const s of SUBJECTS) subjects[s] = (raw.subjects && raw.subjects[s]) || 0;
                if (raw.subjects && typeof raw.subjects === "object") {
                    for (const k of Object.keys(raw.subjects)) if (!(k in subjects)) subjects[k] = raw.subjects[k] || 0;
                }
                return {
                    date: raw.date || doc.id,
                    total: Number(raw.total) || 0,
                    subjects,
                    completed: Boolean(raw.completed),
                    pomodoros: Number(raw.pomodoros) || 0,
                    updatedAt: raw.updatedAt
                };
            }).sort((a, b) => b.date.localeCompare(a.date));
            state.history = rows;
            const todayRow = rows.find((row) => row.date === todayKey());
            state.log = todayRow || emptyLog(todayKey());
            ensureLogSubjects();
            checkBadges();
            refreshAll();
        }, (error) => {
            console.error("Unable to load daily history:", error);
            toast("Could not load your daily history. Check your connection and Firestore rules.");
        });
    }

    function ensureMissions() {
        if (!state.user || !state.profileReady || state.missionsSyncing) return;
        const key = todayKey();
        const day = missionDayFor(key, state.profile);
        if (sameMissionDay(state.profile.missions[key], day)) return;
        state.missionsSyncing = true;
        state.profile = { ...state.profile, missions: { ...state.profile.missions, [key]: day } };
        patchProfile({ missions: { [key]: day } }).then(() => {
            state.missionsSyncing = false;
        }, () => {
            state.missionsSyncing = false;
        });
    }

    function checkBadges() {
        if (!state.user || !state.profileReady) return;
        const today = todayKey();
        const streak = calcStreak(state.history, today);
        const earned = earnedBadges(state.history, streak, today);
        const fresh = earned.filter((id) => !state.profile.badges.includes(id));
        if (!fresh.length) return;
        const badges = [...state.profile.badges, ...fresh];
        state.profile = { ...state.profile, badges };
        patchProfile({ badges });
        const names = fresh.map((id) => (BADGES.find((b) => b.id === id) || {}).name).filter(Boolean).join(", ");
        toast(`Badge unlocked: ${names}!`);
    }

    /* ---------- Timer ---------- */
    function timerTotalSeconds() {
        const minutes = state.timer.mode === "focus"
            ? state.profile.pomodoro.focus
            : state.profile.pomodoro.break;
        return Math.max(1, minutes) * 60;
    }

    function stopTimerTick() {
        if (state.timerTickId) {
            window.clearInterval(state.timerTickId);
            state.timerTickId = null;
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

    function completeTimer(mode) {
        if (!state.user) return;
        if (mode === "focus") {
            const nextLog = { ...state.log, pomodoros: (state.log.pomodoros || 0) + 1 };
            const gain = gainRewards(state.profile, FOCUS_XP, FOCUS_COINS);
            const nextProfile = gain.next;
            state.log = nextLog;
            state.profile = nextProfile;
            state.timer = {
                mode: "break",
                running: false,
                endAt: null,
                remaining: state.profile.pomodoro.break * 60
            };
            try {
                window.dispatchEvent(new CustomEvent("pretrack:focuscomplete", { detail: { minutes: state.profile.pomodoro.focus } }));
            } catch (error) {
                // Focus time still counts for the challenge if PreTrack cannot record it.
            }
            toast(`Focus session complete! +${FOCUS_XP} XP and +${FOCUS_COINS} coins.${gain.leveledUp ? ` Level up! You reached level ${gain.level}.` : ""} Take a ${state.profile.pomodoro.break}-minute break.`);
            refreshAll();
            void persistLog(nextLog, nextProfile);
        } else {
            state.timer = {
                mode: "focus",
                running: false,
                endAt: null,
                remaining: state.profile.pomodoro.focus * 60
            };
            toast("Break is over. Start your next focus session when you are ready.");
            refreshAll();
        }
    }

    function toggleTimer() {
        const t = state.timer;
        if (t.running) {
            t.remaining = t.endAt ? Math.max(0, Math.ceil((t.endAt - Date.now()) / 1000)) : t.remaining;
            t.running = false;
            t.endAt = null;
            stopTimerTick();
        } else {
            if (t.remaining <= 0) t.remaining = timerTotalSeconds();
            t.running = true;
            t.endAt = Date.now() + Math.max(1, t.remaining) * 1000;
            startTimerTick();
        }
        renderTimer();
    }

    function resetTimer() {
        stopTimerTick();
        state.timer.running = false;
        state.timer.endAt = null;
        state.timer.remaining = timerTotalSeconds();
        renderTimer();
    }

    function setTimerFullscreen(open) {
        const next = Boolean(open) && state.tab === "today";
        document.body.classList.toggle("timer-fs-open", next);
        if (next) toast("Fullscreen timer on. Press Esc or Exit fullscreen to close.");
    }

    function toggleTimerFullscreen() {
        if (state.tab !== "today") return;
        setTimerFullscreen(!document.body.classList.contains("timer-fs-open"));
    }

    function switchTimerMode(mode) {
        if (mode !== "focus" && mode !== "break") return;
        stopTimerTick();
        state.timer = {
            mode,
            running: false,
            endAt: null,
            remaining: (mode === "focus" ? state.profile.pomodoro.focus : state.profile.pomodoro.break) * 60
        };
        renderTimer();
    }

    function renderTimer() {
        if (state.tab !== "today") return;
        const timeEl = byId("chPomoTime");
        if (!timeEl) return;
        const t = state.timer;
        const total = timerTotalSeconds();
        const pct = clamp(((total - t.remaining) / Math.max(1, total)) * 100, 0, 100);
        timeEl.textContent = formatClock(t.remaining);

        const paused = !t.running && t.remaining < total && t.remaining > 0;
        const stateEl = byId("chPomoState");
        if (stateEl) {
            stateEl.textContent = t.running ? "Running" : paused ? "Paused" : t.mode === "focus" ? "Focus" : "Break";
        }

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

        document.querySelectorAll("[data-action='timer-mode']").forEach((button) => {
            button.classList.toggle("active", button.dataset.mode === t.mode);
        });
    }

    /* ---------- Actions ---------- */
    function goTab(tab) {
        if (!tab || !TAB_TITLES[tab]) return;
        const target = tab === "today" ? "#dashboard" : `#${tab}`;
        if (window.location.hash === target) {
            state.tab = tab;
            state.settingsRendered = false;
            refreshAll();
            return;
        }
        window.location.hash = target;
    }

    async function changeCount(delta) {
        if (!state.user) return;
        const current = state.log.subjects[state.activeSubject] || 0;
        if (delta < 0 && current <= 0) return;
        const value = Math.max(0, current + delta);
        const subjects = {};
        for (const s of SUBJECTS) subjects[s] = state.log.subjects[s] || 0;
        subjects[state.activeSubject] = value;
        const total = SUBJECTS.reduce((sum, s) => sum + (subjects[s] || 0), 0);
        // Completed is sticky for the day, so XP and coins are awarded only once.
        const completed = Boolean(state.log.completed || total >= state.profile.target);
        const next = { ...state.log, subjects, total, completed };
        let nextProfile;
        let message = delta > 0 ? "Progress saved." : "Progress updated.";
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
        await persistLog(next, nextProfile);
    }

    async function claimMission(missionId) {
        if (!state.user || !state.db) return;
        const key = todayKey();
        const day = missionDayFor(key, state.profile);
        const mission = day.missions.find((m) => m.id === missionId);
        if (!mission || mission.claimed) return;
        if (missionProgress(mission, state.log) < mission.target) return;
        const updatedDay = {
            ...day,
            missions: day.missions.map((m) => (m.id === mission.id ? { ...m, claimed: true } : m))
        };
        const gain = gainRewards(state.profile, mission.xp, mission.coins);
        const nextProfile = { ...gain.next, missions: { ...state.profile.missions, [key]: updatedDay } };
        state.profile = nextProfile;
        toast(`Mission claimed! +${mission.xp} XP and +${mission.coins} coins.${gain.leveledUp ? ` Level up! You reached level ${gain.level}.` : ""}`);
        refreshAll();
        try {
            await state.db.collection("users").doc(state.user.uid).set({
                xp: nextProfile.xp,
                coins: nextProfile.coins,
                missions: { [key]: updatedDay }
            }, { merge: true });
        } catch (error) {
            console.error("Unable to claim mission:", error);
            toast("Could not save. Check your connection and Firebase rules.");
        }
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
        goTab(item.tab);
    }

    function startChallenge(presetId) {
        const preset = CHALLENGE_PRESETS.find((p) => p.id === presetId);
        if (!preset || !state.user || !state.db) return;
        const challenge = { id: preset.id, title: preset.title, days: preset.days, startDate: todayKey() };
        state.profile = { ...state.profile, challenge };
        toast(`${preset.title} started. Day 1 begins today.`);
        refreshAll();
        void patchProfile({ challenge });
    }

    function cancelChallenge() {
        if (!state.user || !state.db) return;
        state.profile = { ...state.profile, challenge: null };
        toast("Challenge cancelled.");
        refreshAll();
        void patchProfile({ challenge: null });
    }

    async function saveSettings() {
        if (!state.user || !state.db) return;
        const target = clamp(Math.round(Number(byId("setTarget") ? byId("setTarget").value : 1) || 1), 1, 1000);
        const focus = clamp(Math.round(Number(byId("setFocus") ? byId("setFocus").value : 25) || 25), 1, 180);
        const brk = clamp(Math.round(Number(byId("setBreak") ? byId("setBreak").value : 5) || 5), 1, 60);
        const examName = (byId("setExamName") ? byId("setExamName").value.trim() : "").slice(0, 40) || defaultProfile().examName;
        const examDateRaw = byId("setExamDate") ? byId("setExamDate").value : "";
        const examDate = /^\d{4}-\d{2}-\d{2}$/.test(examDateRaw) ? examDateRaw : defaultProfile().examDate;
        const reward = (byId("setReward") ? byId("setReward").value.trim() : "") || defaultProfile().reward;
        const consequence = (byId("setConsequence") ? byId("setConsequence").value.trim() : "") || defaultProfile().consequence;

        const next = {
            ...state.profile,
            target,
            reward,
            consequence,
            pomodoro: { focus, break: brk },
            examName,
            examDate
        };
        state.profile = next;
        try {
            await state.db.collection("users").doc(state.user.uid).set({
                target: next.target,
                reward: next.reward,
                consequence: next.consequence,
                pomodoro: next.pomodoro,
                examName: next.examName,
                examDate: next.examDate
            }, { merge: true });
            toast("Settings saved.");
        } catch (error) {
            console.error("Unable to save settings:", error);
            toast("Could not save. Check your connection and Firebase rules.");
        }
        if (!state.timer.running) {
            state.timer = { mode: "focus", running: false, endAt: null, remaining: next.pomodoro.focus * 60 };
        }
        state.settingsRendered = false;
        refreshAll();
    }

    const EDIT_DAY_INPUTS = { Physics: "editDayPhysics", Chemistry: "editDayChemistry", Mathematics: "editDayMathematics" };

    function updateEditDayTotal() {
        const hint = byId("editDayHint");
        if (!hint) return;
        const total = SUBJECTS.reduce((sum, s) => {
            const input = byId(EDIT_DAY_INPUTS[s]);
            return sum + Math.max(0, Math.round(Number(input ? input.value : 0) || 0));
        }, 0);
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
        SUBJECTS.forEach((s) => {
            const input = byId(EDIT_DAY_INPUTS[s]);
            if (input) input.value = Number(log.subjects && log.subjects[s]) || 0;
        });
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
        if (!state.user || !state.db) return;
        const date = byId("editDayDate") ? byId("editDayDate").value : "";
        if (!date) return;
        const existing = state.history.find((h) => h.date === date) || null;
        const old = existing || emptyLog(date);
        const subjects = {};
        SUBJECTS.forEach((s) => {
            const input = byId(EDIT_DAY_INPUTS[s]);
            subjects[s] = clamp(Math.round(Number(input ? input.value : 0) || 0), 0, 10000);
        });
        const total = SUBJECTS.reduce((sum, s) => sum + subjects[s], 0);
        const next = {
            ...old,
            date,
            subjects,
            total,
            completed: total >= state.profile.target
        };
        try {
            await state.db.collection("users").doc(state.user.uid).collection("days").doc(date)
                .set({ ...next, updatedAt: firebase.firestore.FieldValue.serverTimestamp() });
            const rest = state.history.filter((h) => h.date !== date);
            state.history = [next, ...rest].sort((a, b) => b.date.localeCompare(a.date));
            closeEditDay();
            toast(`Updated ${shortDate(date)}: ${total} ${total === 1 ? "question" : "questions"}.`);
            refreshAll();
        } catch (error) {
            console.error("Unable to update history:", error);
            toast("Could not save. Check your connection and Firebase rules.");
        }
    }

    /* ---------- Notifications ---------- */
    function getNotifications() {
        const today = todayKey();
        const p = state.profile;
        const log = state.log;
        const exam = examTimer(p.examDate, Date.now());
        const examLabel = p.examName || "JEE Main";
        const streak = calcStreak(state.history, today);
        const missed = getMissedDays(state.history, p.joinedDate, today);
        const todayMissions = missionDayFor(today, p).missions;
        const list = [];

        if (exam.isToday) {
            list.push({
                id: `exam-${today}`, kind: "exam", title: "Exam day is here",
                body: `${examLabel} is today. Stay calm and do your best.`, tab: "today"
            });
        } else if (!exam.passed) {
            list.push({
                id: `exam-${today}`, kind: "exam",
                title: exam.days <= 7 ? `Only ${exam.days} ${exam.days === 1 ? "day" : "days"} left` : "Exam countdown",
                body: `${exam.days} ${exam.days === 1 ? "day" : "days"} left for ${examLabel}. Keep your daily pace.`,
                tab: "today"
            });
        }

        const readyMissions = todayMissions.filter((m) => !m.claimed && missionProgress(m, log) >= m.target).length;
        if (readyMissions > 0) {
            list.push({
                id: `missions-${today}`, kind: "mission",
                title: `${readyMissions} ${readyMissions === 1 ? "mission is" : "missions are"} ready to claim`,
                body: "Open Daily Missions and collect your bonus XP and coins.", tab: "today"
            });
        }

        if (log.completed) {
            list.push({
                id: `target-${today}`, kind: "target", title: "Daily target complete",
                body: `You solved ${log.total} questions today. Claim your reward: ${p.reward}`, tab: "today"
            });
        }

        if (streak >= 2) {
            list.push({
                id: `streak-${streak}`, kind: "streak", title: `${streak}-day streak`,
                body: "Log questions today to keep your streak alive.", tab: "today"
            });
        }

        if (missed.length > 0) {
            list.push({
                id: `missed-${missed.length}-${missed[missed.length - 1]}`, kind: "missed",
                title: `${missed.length} missed ${missed.length === 1 ? "day" : "days"}`,
                body: "One small session gets you back on track. Try 5 questions today.", tab: "history"
            });
        }

        p.badges.forEach((id) => {
            const badge = BADGES.find((b) => b.id === id);
            if (badge) {
                list.push({
                    id: `badge-${id}`, kind: "badge", title: `Badge unlocked: ${badge.name}`,
                    body: badge.description, tab: "rewards"
                });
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

    /* ---------- Templates: small parts ---------- */
    function ringHtml(value, size, stroke, innerHtml, ringId, gradId) {
        const radius = (size - stroke) / 2;
        const circumference = 2 * Math.PI * radius;
        const pct = clamp(Number(value) || 0, 0, 100);
        const offset = circumference * (1 - pct / 100);
        return `<div class="ring-wrap" style="width:${size}px;height:${size}px">
            <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" class="ring" aria-hidden="true">
                <defs><linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stop-color="#5b8ef0"></stop><stop offset="100%" stop-color="#56b892"></stop>
                </linearGradient></defs>
                <circle cx="${size / 2}" cy="${size / 2}" r="${radius}" stroke="rgba(148,170,225,.16)" stroke-width="${stroke}" fill="none"></circle>
                <circle ${ringId ? `id="${ringId}"` : ""} cx="${size / 2}" cy="${size / 2}" r="${radius}" stroke="url(#${gradId})" stroke-width="${stroke}" fill="none" stroke-linecap="round" stroke-dasharray="${circumference}" stroke-dashoffset="${offset}" transform="rotate(-90 ${size / 2} ${size / 2})" class="ring-bar"></circle>
            </svg>
            <div class="ring-center">${innerHtml}</div>
        </div>`;
    }

    function examClockHtml(exam) {
        return `<div class="exam-unit"><b>${exam.passed ? "—" : exam.days}</b><small>${exam.passed ? "Passed" : exam.days === 1 ? "Day left" : "Days left"}</small></div>
            <div class="exam-unit"><b>${pad(exam.hours)}</b><small>Hours</small></div>
            <div class="exam-unit"><b>${pad(exam.minutes)}</b><small>Minutes</small></div>
            <div class="exam-unit"><b>${pad(exam.seconds)}</b><small>Seconds</small></div>`;
    }

    function examNote(exam, examDate) {
        if (exam.isToday) return "Today is exam day. Stay calm. Do your best.";
        if (exam.passed) return "The exam date has passed. Update it in Settings.";
        return `Exam day: ${longDate(examDate)}. Update it in Settings.`;
    }

    function currentQuote(today) {
        const base = Math.max(0, QUOTES.findIndex((q) => q.text === quoteForDate(today).text));
        return QUOTES[((base + state.quoteOffset) % QUOTES.length + QUOTES.length) % QUOTES.length];
    }

    /* The motivation banner sits at the top of the dashboard, before question practice. */
    function quoteHtml() {
        const quote = currentQuote(todayKey());
        return `<section class="panel quote-strip" aria-label="Today's motivation">
            <div class="quote-body">
                <span class="quote-kicker"><i class="fas fa-quote-left"></i> Today's motivation</span>
                <p class="quote-text">&ldquo;${esc(quote.text)}&rdquo;</p>
                <span class="quote-author">— ${esc(quote.author)}</span>
            </div>
            <button type="button" class="ghost-btn small-btn" data-action="new-quote"><i class="fas fa-rotate"></i> New quote</button>
        </section>`;
    }

    function renderQuote() {
        const mount = byId("chQuoteMount");
        if (!mount) return;
        mount.innerHTML = quoteHtml();
    }

    /* ---------- Templates: Today ---------- */
    function todayHtml() {
        const today = todayKey();
        const p = state.profile;
        const log = state.log;
        const progress = clamp(Math.round((log.total / Math.max(1, p.target)) * 100), 0, 100);
        const remaining = Math.max(0, p.target - log.total);
        const streak = calcStreak(state.history, today);
        const level = levelInfo(p.xp);
        const todayMissions = missionDayFor(today, p).missions;
        const avg = recentAverage(state.history, today);
        const thisWeek = buildWeekReport(state.history, startOfWeek(today));
        const prevWeek = buildWeekReport(state.history, addDays(startOfWeek(today), -7));
        const exam = examTimer(p.examDate, Date.now());
        const examLabel = p.examName || "JEE Main";
        const challengeInfo = p.challenge ? challengeProgress(p.challenge, state.history, today) : null;
        const timer = state.timer;
        const timerTotal = timerTotalSeconds();
        const timerPct = clamp(((timerTotal - timer.remaining) / Math.max(1, timerTotal)) * 100, 0, 100);
        const timerPaused = !timer.running && timer.remaining < timerTotal && timer.remaining > 0;

        const missionsHtml = todayMissions.map((m) => {
            const value = Math.min(missionProgress(m, log), m.target);
            const done = value >= m.target;
            const width = m.target ? (value / m.target) * 100 : 0;
            return `<div class="mission-item${m.claimed ? " claimed" : done ? " done" : ""}">
                <div class="mission-info">
                    <b>${esc(m.title)}</b>
                    <small>${value}/${m.target} · +${m.xp} XP · +${m.coins} coins</small>
                    <div class="mini-track"><div style="width:${width}%"></div></div>
                </div>
                ${m.claimed
                    ? '<span class="pill green"><i class="fas fa-check"></i> Claimed</span>'
                    : `<button type="button" class="claim-btn" data-action="claim-mission" data-id="${esc(m.id)}" ${done ? "" : "disabled"}>${done ? "Claim" : "Locked"}</button>`}
            </div>`;
        }).join("");

        const subjectTabs = SUBJECTS.map((s) => `<button type="button" class="subject${state.activeSubject === s ? " active" : ""}" data-action="pick-subject" data-subject="${esc(s)}">${esc(s)}<b>${log.subjects[s] || 0}</b></button>`).join("");

        const quickButtons = QUICK_AMOUNTS.map((n) => `<button type="button" class="quick${state.amount === n ? " active" : ""}" data-action="set-amount" data-amount="${n}">+${n}</button>`).join("");

        const subjectRows = SUBJECTS.map((s) => {
            const count = log.subjects[s] || 0;
            const share = log.total ? Math.round((count / log.total) * 100) : 0;
            return `<div class="subject-row">
                <div class="subject-row-head"><span><i class="dot" style="background:${SUBJECT_COLORS[s]}"></i>${s}</span><b>${count} <small>· ${share}%</small></b></div>
                <div class="break-track"><div style="width:${share}%;background:${SUBJECT_COLORS[s]}"></div></div>
            </div>`;
        }).join("");

        const breakdownRows = SUBJECTS.map((s) => `<div class="break-row"><div><span>${s}</span><b>${log.subjects[s] || 0}</b></div><div class="break-track"><div style="width:${log.total ? ((log.subjects[s] || 0) / log.total) * 100 : 0}%;background:${SUBJECT_COLORS[s]}"></div></div></div>`).join("");

        const todayTrendClass = avg !== null && log.total < avg ? "down" : "up";
        const todayTrendText = avg === null
            ? "No recent data yet"
            : log.total >= avg ? `▲ ${Math.round(log.total - avg)} vs recent average` : `▼ ${Math.round(avg - log.total)} vs recent average`;
        const weekTrendClass = thisWeek.trend !== null && thisWeek.trend < 0 ? "down" : "up";
        const weekTrendText = thisWeek.trend === null
            ? (thisWeek.total > 0 ? "New this week" : "No data yet")
            : `${thisWeek.trend >= 0 ? "▲" : "▼"} ${Math.abs(thisWeek.trend)}% vs last week`;

        return `<div class="stack">
        <section class="panel tracker-panel">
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
                <div><span class="counter-label">Adding to</span><h2>${state.activeSubject}</h2><p class="ch-muted">Count only the questions you have attempted and checked.</p></div>
                <div class="counter-controls">
                    <button type="button" class="counter-btn" data-action="count-minus" aria-label="Subtract questions" ${(log.subjects[state.activeSubject] || 0) === 0 ? "disabled" : ""}><i class="fas fa-minus"></i></button>
                    <div class="amount">${state.amount}</div>
                    <button type="button" class="counter-btn add" data-action="count-plus" aria-label="Add questions"><i class="fas fa-plus"></i></button>
                </div>
            </div>
            <div class="quick-add"><span>Quick add</span>${quickButtons}<span class="saving" id="chSaving">${state.saving ? "Saving…" : "Saves to your account"}</span></div>
        </section>

        <section class="study-grid">
            <div class="panel pomo-panel">
                <div class="section-heading">
                    <div><h3>Focus timer</h3><p class="ch-muted small">Finish a focus session to earn XP and add focus time.</p></div>
                    <div class="pomo-head-tools">
                        <button type="button" class="ghost-btn small-btn fs-btn" data-action="timer-fullscreen" aria-label="Fullscreen focus timer" title="Fullscreen focus timer"><i class="fas fa-expand"></i><span>Fullscreen</span></button>
                        <div class="mode-chip ${timer.mode}" id="chPomoChip"><i class="fas fa-mug-hot"></i> ${timer.mode === "focus" ? "Focus" : "Break"}</div>
                    </div>
                </div>
                <div class="pomo-body">
                    <div class="pomo-ring">
                        ${ringHtml(timerPct, 150, 11, `<b class="pomo-time" id="chPomoTime">${formatClock(timer.remaining)}</b><small id="chPomoState">${timer.running ? "Running" : timerPaused ? "Paused" : timer.mode === "focus" ? "Focus" : "Break"}</small>`, "chPomoRing", "ringGradPomo")}
                    </div>
                    <div class="pomo-side">
                        <div class="mode-switch">
                            <button type="button" class="${timer.mode === "focus" ? "active" : ""}" data-action="timer-mode" data-mode="focus">Focus · ${p.pomodoro.focus} min</button>
                            <button type="button" class="${timer.mode === "break" ? "active" : ""}" data-action="timer-mode" data-mode="break">Break · ${p.pomodoro.break} min</button>
                        </div>
                        <div class="pomo-actions">
                            <button type="button" class="primary" id="chPomoToggle" data-action="timer-toggle">${timer.running ? '<i class="fas fa-pause"></i> Pause' : `<i class="fas fa-play"></i> ${timerPaused ? "Resume" : "Start"}`}</button>
                            <button type="button" class="ghost-btn" data-action="timer-reset"><i class="fas fa-rotate-left"></i> Reset</button>
                        </div>
                        <button type="button" class="ghost-btn fs-exit" data-action="timer-fullscreen"><i class="fas fa-compress"></i> Exit fullscreen</button>
                        <p class="tiny">Focus sessions finished today: <b>${log.pomodoros || 0}</b>. Each session gives +${FOCUS_XP} XP and +${FOCUS_COINS} coins.</p>
                    </div>
                </div>
            </div>

            <div class="panel missions-panel">
                <div class="section-heading"><div><h3>Daily missions</h3><p class="ch-muted small">Complete a task, then claim your bonus XP and coins.</p></div></div>
                <div class="mission-list">${missionsHtml}</div>
                <p class="tiny">These four missions stay the same for today.</p>
            </div>
        </section>
        <section class="study-grid">
            <div class="panel subject-panel">
                <div class="section-heading"><div><h3>Today by subject</h3><p class="ch-muted small">Where today's questions went.</p></div></div>
                ${subjectRows}
                <div class="subject-foot"><span>Total today</span><b>${log.total} / ${p.target} questions</b></div>
            </div>

            <div class="panel exam-panel${exam.passed ? " over" : ""}" id="examPanel">
                <div class="section-heading">
                    <div><h3>Exam countdown</h3><p class="ch-muted small">${esc(examLabel)}</p></div>
                    <div class="exam-icon"><i class="fas fa-graduation-cap"></i></div>
                </div>
                <div class="exam-clock" id="examClock" aria-live="polite">${examClockHtml(exam)}</div>
                <p class="exam-date" id="examDateNote">${esc(examNote(exam, p.examDate))}</p>
            </div>
        </section>

        </div>`;
    }

    /* ---------- Templates: Combined Heatmap (goals + questions) ---------- */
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
        const offset = (first.getDay() + 6) % 7; // Monday first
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
            if (key === null) return `<span aria-hidden="true"></span>`;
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
                    return `<div class="break-row"><div><span>${s}</span><b>${count}</b></div><div class="break-track"><div style="width:${(count / selectedLog.total) * 100}%;background:${SUBJECT_COLORS[s]}"></div></div></div>`;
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

    /* ---------- Templates: History ---------- */
    function historyHtml() {
        const p = state.profile;
        const history = state.history;
        const today = todayKey();
        const totalQuestions = history.reduce((n, h) => n + h.total, 0);
        const missed = getMissedDays(history, p.joinedDate, today);
        const targetsReached = history.filter((h) => h.completed).length;
        const streak = calcStreak(history, today);

        const rows = history.slice(0, 60).map((h) => `<div class="history-item">
            <div class="ch-history-date"><b>${weekdayShort(h.date)}</b><small>${h.date}</small></div>
            <div class="history-bar"><div style="width:${Math.min(100, (h.total / Math.max(1, p.target)) * 100)}%"></div></div>
            <b>${h.total}/${p.target}</b>
            <span class="${h.completed ? "status done" : "status"}">${h.completed ? "Completed" : "Missed"}</span>
            ${h.date === today
                ? "<span></span>"
                : `<button type="button" class="edit-day-btn" data-action="edit-day" data-date="${h.date}"><i class="fas fa-pen"></i> Edit</button>`}
        </div>`).join("");

        const hs = state.historySubject;
        const subjectRows = history.filter((h) => ((h.subjects && h.subjects[hs]) || 0) > 0).slice(0, 30);
        const max = subjectRows.reduce((m, h) => Math.max(m, (h.subjects && h.subjects[hs]) || 0), 0) || 1;
        const subjectTotal = history.reduce((n, h) => n + ((h.subjects && h.subjects[hs]) || 0), 0);

        const subjectPick = SUBJECTS.map((s) => `<button type="button" class="subject${hs === s ? " active" : ""}" data-action="history-subject" data-subject="${s}">${s}<b>${history.reduce((n, h) => n + ((h.subjects && h.subjects[s]) || 0), 0)}</b></button>`).join("");

        const subjectHistory = subjectRows.length === 0
            ? `<p class="ch-muted small">No ${esc(hs)} questions logged yet.</p>`
            : `<div class="subject-history-list">${subjectRows.map((h) => {
                const count = (h.subjects && h.subjects[hs]) || 0;
                return `<div class="subject-history-item">
                    <div><b>${weekdayShort(h.date)}</b><small>${h.date}</small></div>
                    <div class="subject-history-bar"><div style="width:${(count / max) * 100}%;background:${SUBJECT_COLORS[hs]}"></div></div>
                    <b>${count}</b>
                </div>`;
            }).join("")}</div>`;

        const missedHtml = missed.length === 0
            ? '<p class="ch-muted small">No missed days since you started. Keep going.</p>'
            : `<div class="missed-callout">
                    <b>${missed.length} missed ${missed.length === 1 ? "day" : "days"}</b>
                    <p>One small session gets you back. Pick one subject and solve 5 questions today. That is enough to restart the habit. A missed day is data, not a failure.</p>
                </div>
                <div class="date-chips">${missed.slice(-14).reverse().map((d) => `<span class="date-chip">${shortDate(d)}</span>`).join("")}</div>
                ${missed.length > 14 ? '<p class="tiny">Showing the 14 most recent missed days.</p>' : ""}`;

        return `<div class="stack">
            <section class="panel heat-panel">
                <div class="section-heading"><div><h3>Combined calendar</h3><p class="ch-muted small">Shows study goals and question practice together. Darker days mean more progress. Select a past day to see its goals and questions, or edit questions.</p></div></div>
                ${heatmapHtml(today)}
            </section>

            <section class="panel history-panel">
                <div class="section-heading"><div><h3>Daily question log</h3><p class="ch-muted small">Each day shows your total, target status, and an Edit button for past days.</p></div></div>
                <div class="ch-history-summary four">
                    <div><b>${streak}</b><small>Current streak (days)</small></div>
                    <div><b>${totalQuestions}</b><small>Total questions</small></div>
                    <div><b>${targetsReached}</b><small>Targets reached</small></div>
                    <div><b>${missed.length}</b><small>Missed days</small></div>
                </div>
                ${history.length === 0
                    ? '<p class="ch-muted">Your daily history will appear here after your first entry.</p>'
                    : `<div class="history-col-head"><span>Date</span><span>Progress</span><span>Score</span><span class="status-col">Status</span><span></span></div><div class="history-list">${rows}</div>`}
            </section>

            <section class="panel subject-history-panel">
                <div class="section-heading"><div><h3>By subject</h3><p class="ch-muted small">Pick a subject to see its questions day by day.</p></div></div>
                <div class="subject-pick">${subjectPick}</div>
                <p class="tiny total-line"><b>${esc(hs)}:</b> ${subjectTotal} questions in total · ${totalQuestions > 0 ? Math.round((subjectTotal / totalQuestions) * 100) : 0}% of all questions.</p>
                ${subjectHistory}
            </section>

            <section class="panel missed-panel">
                <div class="section-heading"><div><h3>Missed days</h3><p class="ch-muted small">Missed days are data, not failure. One small session restarts the habit.</p></div></div>
                ${missedHtml}
            </section>
        </div>`;
    }

    /* ---------- Templates: Reports ---------- */
    function reportsHtml() {
        const today = todayKey();
        const mainReport = buildWeekReport(state.history, startOfWeek(today));
        const reports = recentWeekStarts(6, today).map((s) => buildWeekReport(state.history, s));
        const p = state.profile;
        const log = state.log;
        const avg = recentAverage(state.history, today);

        const subjectRows = SUBJECTS.map((s) => {
            const value = mainReport.subjects[s];
            const pct = mainReport.total ? Math.round((value / mainReport.total) * 100) : 0;
            return `<div class="break-row">
                <div><span>${s}</span><b>${value} · ${pct}%</b></div>
                <div class="break-track"><div style="width:${pct}%;background:${SUBJECT_COLORS[s]}"></div></div>
            </div>`;
        }).join("");

        const trendText = mainReport.trend === null
            ? "Log questions this week to see a trend."
            : mainReport.trend >= 0
                ? `You are ${mainReport.trend}% ahead of last week.`
                : `You are ${Math.abs(mainReport.trend)}% behind last week. One good day closes the gap.`;

        const pastWeeks = reports.slice(1).map((r) => `<div class="week-item">
            <div>
                <b>${rangeLabel(r.start, r.end)}</b>
                <small>${r.daysHit} of 7 days hit · Best day: ${r.bestDay ? `${r.bestDay.total} (${shortDate(r.bestDay.date)})` : "—"}</small>
                <small>${SUBJECTS.map((s) => `${subjectShort(s)} ${r.subjects[s]}`).join(" · ")}</small>
            </div>
            <b class="week-total">${r.total}</b>
            <span class="trend ${r.trend !== null && r.trend < 0 ? "down" : "up"}">${r.trend === null ? (r.total > 0 ? "New" : "—") : `${r.trend >= 0 ? "▲" : "▼"} ${Math.abs(r.trend)}%`}</span>
        </div>`).join("");

        const todayTrendClass = avg !== null && log.total < avg ? "down" : "up";
        const todayTrendText = avg === null
            ? "No recent data yet"
            : log.total >= avg ? `▲ ${Math.round(log.total - avg)} vs recent average` : `▼ ${Math.round(avg - log.total)} vs recent average`;

        return `<div class="stack">
            <section class="panel report-panel">
                <div class="section-heading"><div><h3>This week</h3><p class="ch-muted small">${rangeLabel(mainReport.start, mainReport.end)} · Monday to Sunday</p></div></div>
                <div class="ch-history-summary four">
                    <div><b>${mainReport.total}</b><small>Total questions</small></div>
                    <div><b>${mainReport.daysHit}/7</b><small>Days target hit</small></div>
                    <div><b>${mainReport.bestDay ? mainReport.bestDay.total : 0}</b><small>Best day${mainReport.bestDay ? ` · ${shortDate(mainReport.bestDay.date)}` : ""}</small></div>
                    <div><b>${mainReport.trend === null ? "—" : `${mainReport.trend >= 0 ? "+" : ""}${mainReport.trend}%`}</b><small>Trend vs last week</small></div>
                </div>
                <h4 class="mini-title">Questions by subject</h4>
                ${subjectRows}
                <p class="tiny report-note">Last week: ${mainReport.prevTotal} questions. ${trendText}</p>
            </section>

            <section class="panel report-panel">
                <div class="section-heading"><div><h3>Today</h3><p class="ch-muted small">Compare today with your average over the last 7 logged days.</p></div></div>
                <div class="stat-grid">
                    <div class="stat-box">
                        <small>Questions today</small>
                        <b>${log.total}</b>
                        <span class="trend ${todayTrendClass}">${todayTrendText}</span>
                        <p class="tiny">Daily target: ${p.target} questions.</p>
                    </div>
                    <div class="stat-box">
                        <small>Recent average</small>
                        <b>${avg === null ? "—" : avg.toFixed(1)}</b>
                        <p class="tiny">Average questions per logged day in the last 7 days.</p>
                    </div>
                </div>
            </section>

            <section class="panel report-panel">
                <div class="section-heading"><div><h3>Past weeks</h3><p class="ch-muted small">Weekly totals from the last six weeks.</p></div></div>
                <div class="week-list">${pastWeeks}</div>
                <p class="tiny report-note">Weeks run Monday to Sunday and the trend compares each week with the week before. Reports stay in the app only. Nothing is emailed.</p>
            </section>
        </div>`;
    }

    /* ---------- Templates: Rewards ---------- */
    function rewardsHtml() {
        const p = state.profile;
        const level = levelInfo(p.xp);
        const today = todayKey();
        const challengeInfo = p.challenge ? challengeProgress(p.challenge, state.history, today) : null;

        const badgeCards = BADGES.map((b) => {
            const unlocked = p.badges.includes(b.id);
            return `<div class="badge${unlocked ? " unlocked" : ""}">
                <div class="badge-icon"><i class="fas ${unlocked ? "fa-award" : "fa-lock"}"></i></div>
                <div>
                    <b>${esc(b.name)}</b>
                    <small>${esc(b.description)}</small>
                    <span class="pill ${unlocked ? "green" : "muted-pill"}">${unlocked ? "Unlocked" : "Locked"}</span>
                </div>
            </div>`;
        }).join("");

        const activeChallenge = p.challenge && challengeInfo
            ? `<div class="active-challenge">
                <div class="active-head">
                    <div><b>${esc(p.challenge.title)}</b><small>Started ${shortDate(p.challenge.startDate)} · ends ${shortDate(challengeInfo.end)}</small></div>
                    <span class="pill ${challengeInfo.complete ? "green" : "amber"}">${challengeInfo.complete ? "Complete" : `Day ${challengeInfo.dayNumber} of ${p.challenge.days}`}</span>
                </div>
                <div class="progress-track"><div style="width:${challengeInfo.percent}%"></div></div>
                <div class="progress-foot"><span>${challengeInfo.hit} of ${p.challenge.days} ${p.challenge.days === 1 ? "day" : "days"} hit</span><span>${challengeInfo.complete ? "You finished the challenge 🎉" : `${challengeInfo.remaining} more days to hit`}</span></div>
                <button type="button" class="ghost-btn" data-action="cancel-challenge"><i class="fas fa-trash"></i> Cancel challenge</button>
            </div>`
            : '<p class="ch-muted small challenge-empty">No active challenge. Choose a preset below. A challenge counts the days you hit your daily target.</p>';

        const presetCards = CHALLENGE_PRESETS.map((preset) => {
            const active = p.challenge && p.challenge.id === preset.id;
            return `<div class="challenge-card${active ? " active" : ""}">
                <b>${esc(preset.title)}</b>
                <small>${esc(preset.description)} ${preset.days} days, starting today.</small>
                <button type="button" class="${active ? "ghost-btn" : "primary small"}" data-action="start-challenge" data-id="${preset.id}" ${active ? "disabled" : ""}>${active ? "Active" : p.challenge ? "Switch to this" : "Start challenge"}</button>
            </div>`;
        }).join("");

        return `<div class="stack">
            <section class="panel level-panel">
                <div class="section-heading"><div><h3>Level and XP</h3><p class="ch-muted small">Earn XP when you hit your daily target (+${TARGET_XP} XP), finish focus sessions (+${FOCUS_XP} XP), and claim missions.</p></div></div>
                <div class="level-hero">
                    <div class="level-orb"><i class="fas fa-crown"></i></div>
                    <div><b class="level-name">Level ${level.level} · ${level.title}</b><p class="ch-muted small">${p.xp} XP total · ${level.toNext} XP to level ${level.level + 1}</p></div>
                    <div class="level-coins"><i class="fas fa-trophy"></i><b>${p.coins}</b><small>coins</small></div>
                </div>
                <div class="progress-track level-track"><div style="width:${level.progress}%"></div></div>
                <div class="progress-foot"><span>${level.current} XP</span><span>${level.next} XP</span></div>
            </section>

            <section class="panel badges-panel">
                <div class="section-heading"><div><h3>Badges</h3><p class="ch-muted small">Unlock badges by hitting targets and streaks. They sync across devices.</p></div></div>
                <div class="badge-grid">${badgeCards}</div>
            </section>

            <section class="panel challenge-panel">
                <div class="section-heading"><div><h3>Challenges</h3><p class="ch-muted small">Pick a 3, 7, 14, or 30-day challenge. Each day you hit your target counts.</p></div></div>
                ${activeChallenge}
                <div class="challenge-grid">${presetCards}</div>
            </section>

            <section class="panel reward-panel">
                <div class="section-heading"><div><h3>Reward and consequence</h3><p class="ch-muted small">Edit these in Settings. The app only tracks your commitment.</p></div></div>
                <div class="reward-row"><div class="reward-symbol"><i class="fas fa-trophy"></i></div><div><b>When you hit your target</b><p>${esc(p.reward)}</p></div><span class="pill green">+${TARGET_XP} XP</span></div>
                <div class="reward-row"><div class="reward-symbol warn"><i class="fas fa-shield-halved"></i></div><div><b>If you miss your target</b><p>${esc(p.consequence)}</p></div><span class="pill amber">Reminder</span></div>
            </section>
        </div>`;
    }

    /* ---------- Templates: Settings ---------- */
    function settingsHtml() {
        const p = state.profile;
        return `<section class="panel settings-panel">
            <div class="section-heading"><div><h3>Study preferences</h3><p class="ch-muted small">These values control your daily target, focus timer, exam countdown, and rewards.</p></div></div>
            <form id="settingsForm" novalidate>
                <div class="settings-group">
                    <h4>Daily target</h4>
                    <label for="setTarget">Questions per day</label>
                    <input class="setting-input" id="setTarget" type="number" min="1" max="1000" value="${p.target}">
                </div>

                <div class="settings-group">
                    <h4>Focus timer</h4>
                    <div class="setting-row">
                        <div>
                            <label for="setFocus">Focus length (minutes)</label>
                            <input class="setting-input" id="setFocus" type="number" min="1" max="180" value="${p.pomodoro.focus}">
                        </div>
                        <div>
                            <label for="setBreak">Break length (minutes)</label>
                            <input class="setting-input" id="setBreak" type="number" min="1" max="60" value="${p.pomodoro.break}">
                        </div>
                    </div>
                    <p class="tiny">Saving resets a paused timer to the new lengths.</p>
                </div>

                <div class="settings-group">
                    <h4>Exam countdown</h4>
                    <div class="setting-row">
                        <div>
                            <label for="setExamName">Exam name</label>
                            <input class="setting-input" id="setExamName" type="text" maxlength="40" value="${esc(p.examName)}" placeholder="JEE Main 2027">
                        </div>
                        <div>
                            <label for="setExamDate">Exam date</label>
                            <input class="setting-input" id="setExamDate" type="date" value="${esc(p.examDate)}">
                        </div>
                    </div>
                    <p class="tiny">Check the official exam date and keep it up to date.</p>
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
        </section>`;
    }

    /* ---------- Rendering ---------- */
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
        if (heading) heading.textContent = TAB_TITLES[state.tab];

        state.notifications = getNotifications();
        const unread = state.notifications.filter((n) => !state.profile.notifRead.includes(n.id));
        const count = byId("chNotifCount");
        if (count) {
            count.hidden = unread.length === 0;
            count.textContent = unread.length > 9 ? "9+" : String(unread.length);
        }
        updateNotifPop();
    }

    function renderView() {
        if (state.tab !== "today") document.body.classList.remove("timer-fs-open");
        renderQuote();
        const mount = byId(VIEW_MOUNTS[state.tab]);
        if (!mount) return;
        if (!state.profileReady) {
            mount.innerHTML = '<div class="ch-loading"><div class="loader"></div><p>Loading your profile…</p></div>';
            return;
        }
        if (state.tab === "today") {
            mount.innerHTML = todayHtml();
            renderTimer();
            renderExamClock();
        } else if (state.tab === "history") {
            mount.innerHTML = historyHtml();
            window.dispatchEvent(new CustomEvent("pretrack:historyday", {
                detail: { date: state.selectedDay }
            }));
        } else if (state.tab === "reports") {
            mount.innerHTML = reportsHtml();
        } else if (state.tab === "rewards") {
            mount.innerHTML = rewardsHtml();
        } else if (state.tab === "settings") {
            if (!state.settingsRendered) {
                mount.innerHTML = settingsHtml();
                state.settingsRendered = true;
            }
        }
    }

    function renderExamClock() {
        if (state.tab !== "today") return;
        const clock = byId("examClock");
        if (!clock) return;
        const exam = examTimer(state.profile.examDate, Date.now());
        clock.innerHTML = examClockHtml(exam);
        const note = byId("examDateNote");
        if (note) note.textContent = examNote(exam, state.profile.examDate);
        const panel = byId("examPanel");
        if (panel) panel.classList.toggle("over", exam.passed);
    }

    function refreshChrome() {
        renderChrome();
    }

    function refreshAll() {
        if (!isVisible()) return;
        syncSubjects();
        ensureLogSubjects();
        renderChrome();
        renderView();
    }

    /* ---------- Events ---------- */
    function setNotifOpen(open) {
        state.notifOpen = Boolean(open);
        updateNotifPop();
    }

    function runAction(action, el) {
        switch (action) {
            case "tab":
                goTab(el.dataset.tab);
                break;
            case "sign-out":
                if (firebase.auth && firebase.auth().currentUser) {
                    firebase.auth().signOut().catch((error) => {
                        console.error("Unable to sign out:", error);
                        toast("Unable to sign out. Please try again.");
                    });
                }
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
            case "claim-mission":
                void claimMission(el.dataset.id);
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
            case "add-subject":
                void addSubject();
                break;
            case "remove-subject":
                if (el.dataset.subject) void removeSubject(el.dataset.subject);
                break;
            case "timer-mode":
                switchTimerMode(el.dataset.mode);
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
            case "history-subject":
                if (SUBJECTS.includes(el.dataset.subject)) {
                    state.historySubject = el.dataset.subject;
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
            default:
                break;
        }
    }

    function shiftHeatMonth(delta) {
        const parts = state.heatMonth.split("-").map(Number);
        let y = parts[0];
        let m = parts[1] + delta;
        if (m < 1) { m = 12; y -= 1; }
        if (m > 12) { m = 1; y += 1; }
        const next = `${y}-${pad(m)}`;
        const currentMonth = todayKey().slice(0, 7);
        if (next > currentMonth) return;
        state.heatMonth = next;
        refreshAll();
    }

    function bindEvents() {
        document.addEventListener("click", (event) => {
            const actionEl = event.target.closest("[data-action]");
            if (actionEl) {
                const action = actionEl.dataset.action;
                if (actionEl.tagName === "A" && actionEl.getAttribute("href") === "#") {
                    event.preventDefault();
                }
                if (action === "sign-out") event.preventDefault();
                if (action === "open-notif" || action === "mark-all-read") {
                    // Keep the notification panel open while it updates.
                    event.preventDefault();
                }
                runAction(action, actionEl);
                if (!event.target.closest(".pop-wrap")) setNotifOpen(false);
                return;
            }

            if (!event.target.closest(".pop-wrap")) setNotifOpen(false);
        });

        const notifBtn = byId("chNotifBtn");
        if (notifBtn) {
            notifBtn.addEventListener("click", (event) => {
                event.stopPropagation();
                setNotifOpen(!state.notifOpen);
            });
        }

        document.addEventListener("keydown", (event) => {
            if (event.key === "Escape" && state.notifOpen) {
                state.notifOpen = false;
                updateNotifPop();
            }
            if (event.key === "Escape" && document.body.classList.contains("timer-fs-open")) {
                setTimerFullscreen(false);
            }
        });

        const editForm = byId("editDayForm");
        if (editForm) {
            editForm.addEventListener("input", updateEditDayTotal);
        }
        byId("closeEditDayModal")?.addEventListener("click", closeEditDay);
        byId("cancelEditDay")?.addEventListener("click", closeEditDay);

        document.addEventListener("submit", (event) => {
            if (event.target && event.target.id === "settingsForm") {
                event.preventDefault();
                void saveSettings();
            }
            if (event.target && event.target.id === "editDayForm") {
                event.preventDefault();
                void saveEditDay();
            }
        });
    }

    /* ---------- Auth lifecycle ---------- */
    function resetLocalState() {
        const fresh = defaultProfile();
        state.log = emptyLog(todayKey());
        state.history = [];
        state.profile = fresh;
        state.profileReady = false;
        state.activeSubject = "Physics";
        state.amount = 5;
        state.tab = "today";
        state.saving = false;
        state.selectedDay = todayKey();
        state.historySubject = "Physics";
        state.quoteOffset = 0;
        state.heatMonth = todayKey().slice(0, 7);
        state.timer = { mode: "focus", running: false, endAt: null, remaining: fresh.pomodoro.focus * 60 };
        state.notifOpen = false;
        state.notifications = [];
        state.missionsSyncing = false;
        state.settingsRendered = false;
        document.body.classList.remove("timer-fs-open");
        syncSubjects();
    }

    function openChallengeView() {
        if (!state.user) return;
        renderChrome();
        renderView();
    }

    function handleAuth(firebaseUser) {
        if (!firebaseUser) {
            cleanupSubscriptions();
            state.user = null;
            state.db = null;
            state.profileReady = false;
            state.notifOpen = false;
            updateNotifPop();
            return;
        }

        const sameUser = Boolean(state.user && state.user.uid === firebaseUser.uid);
        state.user = firebaseUser;
        state.db = window.db || firebase.firestore();

        if (sameUser) {
            if (isVisible()) refreshAll();
            return;
        }

        cleanupSubscriptions();
        resetLocalState();

        if (isVisible()) {
            renderChrome();
            renderView();
        }
        subscribeUser();
    }

    function initialize() {
        if (typeof firebase === "undefined" || !firebase.apps || firebase.apps.length === 0 || typeof firebase.auth !== "function") {
            console.error("Firebase is not configured. Add the FIREBASE_* variables in .env or in Render, then reload.");
            return;
        }
        state.db = window.db || (firebase.firestore ? firebase.firestore() : null);
        bindEvents();
        firebase.auth().onAuthStateChanged(handleAuth);
        window.addEventListener("pretrack:viewchange", (event) => {
            const view = event.detail && event.detail.view;
            const tab = view === "dashboard" ? "today" : view;
            if (!TAB_TITLES[tab]) return;
            if (tab !== state.tab) state.settingsRendered = false;
            state.tab = tab;
            state.notifOpen = false;
            updateNotifPop();
            openChallengeView();
        });
        window.addEventListener("pretrack:goalschange", (event) => {
            state.goalDays = (event.detail && event.detail.days) || {};
            if (isVisible() && state.profileReady && state.tab === "history") refreshAll();
        });
        window.addEventListener("pretrack:namechange", (event) => {
            if (!state.user || !state.profileReady) return;
            const name = cleanName(event.detail && event.detail.name);
            if (!name || state.profile.displayName === name) return;
            state.profile = { ...state.profile, displayName: name };
            void patchProfile({ displayName: name });
            if (isVisible()) refreshAll();
        });
        state.clockId = window.setInterval(() => {
            if (isVisible() && state.tab === "today") renderExamClock();
        }, 1000);
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initialize);
    } else {
        initialize();
    }
})();

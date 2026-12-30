// Dashboard logic for PreTrack: goals, stats, focus timer, chart, history and settings.
// All auth and Firestore operations go through our server (/api/*).
import subjectChart from "./chart.js";
window.subjectChart = subjectChart;

const appState = {
    user: null,
    allGoals: [],
    filters: {
        query: "",
        subject: "all",
        status: "all",
        date: ""
    }
};

const KNOWN_SUBJECT_COLORS = {
    Physics: "#f97316",
    Chemistry: "#56b892",
    Mathematics: "#fbbf24",
    Exams: "#d97706"
};

const FALLBACK_SUBJECT_COLORS = [
    "#fb923c", "#f59e0b", "#ea580c", "#56b892",
    "#fbbf24", "#fdba74", "#dd8590", "#d97706"
];

const TIMER_MODES = {
    focus: { minutes: 25, label: "Focus" },
    short: { minutes: 5, label: "Break" },
    long: { minutes: 15, label: "Break" }
};

const timerState = {
    mode: "focus",
    remaining: TIMER_MODES.focus.minutes * 60,
    running: false,
    endAt: 0,
    intervalId: null
};

const STUDY_TIPS = [
    "Set one clear goal and start a focus session.",
    "Small daily steps build strong results.",
    "Review yesterday's topics before you start new ones.",
    "Complete one goal before you open a new subject.",
    "A short break after focus time keeps your mind fresh."
];

function byId(id) {
    return document.getElementById(id);
}

// Local date in YYYY-MM-DD form. Avoids UTC offsets from toISOString().
function toIsoDate(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

function todayIso() {
    return toIsoDate(new Date());
}

function shiftIsoDate(isoDate, days) {
    const date = new Date(`${isoDate}T00:00:00`);
    date.setDate(date.getDate() + days);
    return toIsoDate(date);
}

function escapeHtml(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

function formatDate(dateString) {
    const date = new Date(`${dateString}T00:00:00`);
    if (Number.isNaN(date.getTime())) return dateString;

    return date.toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric"
    });
}

function formatHours(hours) {
    const value = Number(hours) || 0;
    if (value === 0) return "0";
    return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/0+$/, "").replace(/\.$/, "");
}

function formatMinutes(minutes) {
    const value = Math.max(0, Math.round(Number(minutes) || 0));
    if (value < 60) return `${value}m`;
    const hours = Math.floor(value / 60);
    const rest = value % 60;
    return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

function subjectColor(subject) {
    const name = String(subject || "");
    if (KNOWN_SUBJECT_COLORS[name]) return KNOWN_SUBJECT_COLORS[name];

    let hash = 0;
    for (let i = 0; i < name.length; i += 1) {
        hash = (hash * 31 + name.charCodeAt(i)) % 9973;
    }
    return FALLBACK_SUBJECT_COLORS[hash % FALLBACK_SUBJECT_COLORS.length];
}

function showMessage(message, isError = true) {
    const messageElement = byId("message");
    if (!messageElement) return;

    messageElement.textContent = message;
    messageElement.className = isError ? "message show error" : "message show success";

    window.clearTimeout(messageElement.hideTimer);
    messageElement.hideTimer = window.setTimeout(() => {
        messageElement.className = "message";
    }, 4500);
}

function setModalOpen(modal, isOpen) {
    if (!modal) return;

    modal.classList.toggle("show", isOpen);
    const anyOpen = document.querySelector(".modal.show");
    document.body.style.overflow = anyOpen ? "hidden" : "";
}

function setButtonLoading(button, label) {
    if (!button) return () => {};

    const originalHtml = button.innerHTML;
    button.disabled = true;
    button.innerHTML = `<i class="fas fa-spinner fa-spin"></i> ${label}`;

    return () => {
        button.disabled = false;
        button.innerHTML = originalHtml;
    };
}

function ensureSignedIn() {
    if (!appState.user) {
        showMessage("Please sign in again to continue.", true);
        return false;
    }

    return true;
}

function updateUserUi(user) {
    const name = user.displayName || user.email?.split("@")[0] || "Student";
    const userName = byId("userName");
    const dropdownUserName = byId("dropdownUserName");
    const userEmail = byId("userEmail");
    const settingsNameInput = byId("accountNameInput");
    const settingsEmail = byId("settingsAccountEmail");

    if (userName) userName.textContent = name;
    if (dropdownUserName) dropdownUserName.textContent = name;
    if (userEmail) userEmail.textContent = user.email || "";
    if (settingsNameInput) settingsNameInput.value = name;
    if (settingsEmail) settingsEmail.textContent = user.email || "";
}

// Find a loaded goal in the full goal list.
function findGoal(goalId) {
    return appState.allGoals.find((goal) => goal.id === goalId) || null;
}

function goalDate(goal) {
    if (typeof goal.date === "string") return goal.date;
    if (goal.date?.toDate) return toIsoDate(goal.date.toDate());
    return todayIso();
}

function goalTimestamp(goal) {
    if (goal.updatedAt?.toDate) return goal.updatedAt.toDate().getTime();
    if (goal.createdAt?.toDate) return goal.createdAt.toDate().getTime();
    if (goal.timestamp?.toDate) return goal.timestamp.toDate().getTime();
    return 0;
}

function goalHours(goal) {
    const value = Number(goal.time ?? goal.timeSpent ?? 0);
    return Number.isFinite(value) ? value : 0;
}

function sortGoals(goals) {
    return goals.slice().sort((a, b) =>
        Number(a.completed) - Number(b.completed) || goalTimestamp(b) - goalTimestamp(a)
    );
}

function goalsForDate(date) {
    return sortGoals(appState.allGoals.filter((goal) => goalDate(goal) === date));
}

async function getUserGoals() {
    const data = await window.pretrackApi.get("/api/goals");
    return Array.isArray(data.goals) ? data.goals : [];
}

async function refreshData() {
    if (!ensureSignedIn()) return;

    try {
        appState.allGoals = await getUserGoals();
        renderAll();
    } catch (error) {
        console.error("Unable to load goals:", error);
        showMessage("Could not load your goals. Please refresh and try again.", true);
    }
}

// Let the workspace module read upcoming and pending goals without a second Firestore query.
window.pretrackGetGoals = () => appState.allGoals.slice();

function goalDaysSummary(goals) {
    return goals.reduce((acc, goal) => {
        const date = goalDate(goal);
        if (!acc[date]) acc[date] = { total: 0, completed: 0, hours: 0 };
        acc[date].total += 1;
        acc[date].completed += goal.completed ? 1 : 0;
        acc[date].hours += goal.completed ? goalHours(goal) : 0;
        return acc;
    }, {});
}

function renderAll() {
    renderTodayGoals();
    renderStats();
    updateChart();
    renderWeeklyActivity();
    buildSubjectFilter();

    // Share goal totals with the combined history calendar (challenge.js).
    window.dispatchEvent(new CustomEvent("pretrack:goalschange", {
        detail: { days: goalDaysSummary(appState.allGoals) }
    }));
}

/* ===== TODAY'S GOALS ===== */
function selectedGoalsDate() {
    return isBulkDateKey(appState.filters.date) ? appState.filters.date : todayIso();
}

function renderTodayGoals() {
    const container = byId("todayGoals");
    if (!container) return;

    const today = todayIso();
    const activeDate = selectedGoalsDate();
    const isToday = activeDate === today;
    const dateGoals = goalsForDate(activeDate);
    const query = appState.filters.query.toLowerCase();
    const visible = dateGoals.filter((goal) => {
        if (appState.filters.status === "completed" && !goal.completed) return false;
        if (appState.filters.status === "pending" && goal.completed) return false;
        if (appState.filters.subject !== "all" && goal.subject !== appState.filters.subject) return false;
        if (!query) return true;

        return `${goal.subject} ${goal.topic} ${goal.target}`.toLowerCase().includes(query);
    });

    const heading = byId("todayGoalsHeading");
    if (heading) {
        heading.textContent = isToday ? "Today's study goals" : `Goals for ${formatDate(activeDate)}`;
    }
    const dateInput = byId("filterGoalDate");
    if (dateInput && dateInput.value !== activeDate) {
        dateInput.value = activeDate;
    }
    const resetDateBtn = byId("resetGoalDate");
    if (resetDateBtn) {
        resetDateBtn.hidden = isToday;
    }
    const searchInput = byId("goalSearch");
    if (searchInput) {
        searchInput.setAttribute(
            "aria-label",
            isToday ? "Search today's goals" : `Search goals for ${formatDate(activeDate)}`
        );
    }

    const completedCount = dateGoals.filter((goal) => goal.completed).length;
    const totalCount = dateGoals.length;
    const percent = totalCount ? Math.round((completedCount / totalCount) * 100) : 0;
    if (byId("completedGoals")) byId("completedGoals").textContent = completedCount;
    if (byId("totalGoals")) byId("totalGoals").textContent = totalCount;
    if (byId("progressFill")) byId("progressFill").style.width = `${percent}%`;
    const progressBar = byId("progressBar");
    if (progressBar) {
        progressBar.setAttribute("aria-valuenow", String(percent));
        progressBar.setAttribute("aria-label", isToday ? "Today's progress" : `Progress for ${formatDate(activeDate)}`);
    }

    container.innerHTML = "";

    if (!dateGoals.length) {
        container.innerHTML = isToday
            ? '<p class="no-goals">No goals for today. Add your first target to begin.</p>'
            : `<p class="no-goals">No goals found for ${escapeHtml(formatDate(activeDate))}.</p>`;
        return;
    }

    if (!visible.length) {
        container.innerHTML = '<p class="no-goals">No goals match your search or filters.</p>';
        return;
    }

    visible.forEach((goal) => {
        container.appendChild(createGoalElement(goal, true));
    });
}

function createGoalElement(goal, canToggle) {
    const card = document.createElement("article");
    card.className = `goal-item${goal.completed ? " completed" : ""}`;
    card.dataset.id = goal.id;

    const id = escapeHtml(goal.id);
    const subject = escapeHtml(goal.subject);
    const topic = escapeHtml(goal.topic);
    const target = escapeHtml(goal.target);
    const color = subjectColor(goal.subject);
    const status = goal.completed ? "Completed" : "Pending";

    card.innerHTML = `
        <div class="goal-header">
            <span class="goal-subject" style="--subject-color: ${color}">${subject}</span>
            <span class="goal-status ${goal.completed ? "completed" : "pending"}">${status}</span>
        </div>
        <div class="goal-topic">${topic}</div>
        <div class="goal-target">${target}</div>
        <div class="goal-meta">
            <span><i class="fas fa-clock"></i> ${formatHours(goalHours(goal))}h planned</span>
            <span><i class="fas fa-calendar-day"></i> ${escapeHtml(formatDate(goalDate(goal)))}</span>
        </div>
        <div class="goal-actions">
            ${canToggle ? `
            <button class="complete-btn" type="button" data-action="toggle" data-id="${id}">
                <i class="fas fa-${goal.completed ? "rotate-left" : "check"}"></i>
                ${goal.completed ? "Reopen" : "Complete"}
            </button>` : ""}
            <button class="edit-btn" type="button" data-action="edit" data-id="${id}">
                <i class="fas fa-edit"></i> Edit
            </button>
            <button class="delete-btn" type="button" data-action="delete" data-id="${id}">
                <i class="fas fa-trash"></i> Delete
            </button>
        </div>
    `;

    return card;
}

function buildSubjectFilter() {
    const select = byId("filterSubject");
    if (!select) return;

    const subjects = Array.from(new Set(appState.allGoals.map((goal) => goal.subject).filter(Boolean))).sort();
    if (appState.filters.subject !== "all" && !subjects.includes(appState.filters.subject)) {
        appState.filters.subject = "all";
    }

    select.innerHTML = '<option value="all">All subjects</option>'
        + subjects.map((subject) => `<option value="${escapeHtml(subject)}">${escapeHtml(subject)}</option>`).join("");
    select.value = appState.filters.subject;
}

/* ===== STATS ===== */
function calculateStreak(goals) {
    const completedDates = new Set(
        goals.filter((goal) => goal.completed).map((goal) => goalDate(goal))
    );

    let cursor = todayIso();
    if (!completedDates.has(cursor)) {
        cursor = shiftIsoDate(cursor, -1);
    }

    let streak = 0;
    while (completedDates.has(cursor)) {
        streak += 1;
        cursor = shiftIsoDate(cursor, -1);
    }

    return streak;
}

function renderStats() {
    const todayGoals = goalsForDate(todayIso());
    const completed = todayGoals.filter((goal) => goal.completed);
    const total = todayGoals.length;
    const percent = total ? Math.round((completed.length / total) * 100) : 0;
    const hoursToday = completed.reduce((sum, goal) => sum + goalHours(goal), 0);

    if (byId("statStreak")) byId("statStreak").textContent = calculateStreak(appState.allGoals);
    if (byId("statGoals")) byId("statGoals").textContent = `${completed.length} / ${total}`;
    if (byId("statHours")) byId("statHours").textContent = `${formatHours(hoursToday)}h`;
    if (byId("statFocus")) byId("statFocus").textContent = formatMinutes(readFocusData().minutes);

    const ring = byId("heroRing");
    if (ring) {
        const circumference = 2 * Math.PI * 52;
        ring.style.strokeDasharray = `${circumference}`;
        ring.style.strokeDashoffset = `${circumference * (1 - percent / 100)}`;
    }
    if (byId("heroPercent")) byId("heroPercent").textContent = `${percent}%`;
}

/* ===== CHART ===== */
function updateChart() {
    if (!window.subjectChart?.update) return;

    const chartGoals = goalsForDate(todayIso()).map((goal) => ({
        subject: goal.subject,
        completed: goal.completed,
        timeSpent: goalHours(goal)
    }));

    window.subjectChart.update(chartGoals);
    renderChartLegend(chartGoals);
}

function renderChartLegend(goals) {
    const legend = byId("chartLegend");
    if (!legend) return;

    const totals = goals.reduce((acc, goal) => {
        if (!goal.completed) return acc;
        acc[goal.subject] = (acc[goal.subject] || 0) + goalHours(goal);
        return acc;
    }, {});

    const entries = Object.entries(totals).filter(([, hours]) => hours > 0);
    legend.innerHTML = "";

    if (!entries.length) {
        legend.innerHTML = '<div class="legend-item muted">Complete a goal to build your priority chart.</div>';
        return;
    }

    entries
        .sort((a, b) => b[1] - a[1])
        .forEach(([subject, hours]) => {
            const item = document.createElement("div");
            item.className = "legend-item";
            item.innerHTML = `
                <span class="legend-color" style="background:${subjectColor(subject)}"></span>
                <span class="legend-subject">${escapeHtml(subject)}</span>
                <span class="legend-time">${formatHours(hours)}h</span>
            `;
            legend.appendChild(item);
        });
}

/* ===== CHARTS: WEEKLY ACTIVITY + STUDY TREND ===== */
function getRecentDays(count) {
    const today = todayIso();
    const days = [];

    for (let i = count - 1; i >= 0; i -= 1) {
        const iso = shiftIsoDate(today, -i);
        const hours = appState.allGoals
            .filter((goal) => goalDate(goal) === iso && goal.completed)
            .reduce((sum, goal) => sum + goalHours(goal), 0);
        const date = new Date(`${iso}T00:00:00`);

        days.push({
            iso,
            hours,
            isToday: iso === today,
            shortLabel: date.toLocaleDateString("en-IN", { weekday: "short" }),
            longLabel: date.toLocaleDateString("en-IN", { day: "numeric", month: "short" })
        });
    }

    return days;
}

function renderWeeklyActivity() {
    const weekDays = getRecentDays(7);
    const weekTotal = weekDays.reduce((sum, day) => sum + day.hours, 0);
    if (byId("weeklyTotal")) byId("weeklyTotal").textContent = `${formatHours(weekTotal)}h this week`;

    window.subjectChart?.updateWeekly?.(weekDays.map((day) => ({
        label: day.shortLabel,
        hours: day.hours,
        isToday: day.isToday
    })));

    const trendDays = getRecentDays(14);
    window.subjectChart?.updateTrend?.(trendDays.map((day) => ({
        label: day.longLabel,
        hours: day.hours
    })));
}

/* ===== FOCUS TIMER ===== */
function focusStorageKey() {
    return `pretrack_focus_${todayIso()}`;
}

function readFocusData() {
    try {
        const raw = window.localStorage.getItem(focusStorageKey());
        const data = raw ? JSON.parse(raw) : null;
        return {
            minutes: Number(data?.minutes) || 0,
            sessions: Number(data?.sessions) || 0
        };
    } catch (error) {
        return { minutes: 0, sessions: 0 };
    }
}

function writeFocusData(data) {
    try {
        window.localStorage.setItem(focusStorageKey(), JSON.stringify(data));
    } catch (error) {
        // Storage can be full or blocked. The timer still works for this session.
    }
}

function renderTimer() {
    const display = byId("timerDisplay");
    const startButton = byId("timerStart");
    const sessions = byId("timerSessions");
    const focusData = readFocusData();

    if (display) {
        const minutes = Math.floor(timerState.remaining / 60);
        const seconds = timerState.remaining % 60;
        display.textContent = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
        display.classList.toggle("break-mode", timerState.mode !== "focus");
    }

    if (startButton) {
        startButton.innerHTML = timerState.running
            ? '<i class="fas fa-pause"></i> <span>Pause</span>'
            : '<i class="fas fa-play"></i> <span>Start</span>';
    }

    if (sessions) {
        const count = focusData.sessions;
        sessions.textContent = `${count} session${count === 1 ? "" : "s"} today`;
    }

    if (byId("statFocus")) byId("statFocus").textContent = formatMinutes(focusData.minutes);

    document.querySelectorAll("[data-timer-mode]").forEach((button) => {
        button.classList.toggle("active", button.dataset.timerMode === timerState.mode);
    });
}

function stopTimerInterval() {
    if (timerState.intervalId) {
        window.clearInterval(timerState.intervalId);
        timerState.intervalId = null;
    }
}

function startTimer() {
    if (timerState.running) return;

    timerState.running = true;
    timerState.endAt = Date.now() + timerState.remaining * 1000;
    timerState.intervalId = window.setInterval(tickTimer, 250);
    renderTimer();
}

function pauseTimer() {
    if (!timerState.running) return;

    timerState.remaining = Math.max(0, Math.round((timerState.endAt - Date.now()) / 1000));
    timerState.running = false;
    stopTimerInterval();
    renderTimer();
}

function resetTimer() {
    timerState.running = false;
    stopTimerInterval();
    timerState.remaining = TIMER_MODES[timerState.mode].minutes * 60;
    renderTimer();
}

function setTimerMode(mode) {
    if (!TIMER_MODES[mode]) return;

    timerState.mode = mode;
    resetTimer();
}

function tickTimer() {
    timerState.remaining = Math.max(0, Math.round((timerState.endAt - Date.now()) / 1000));
    renderTimer();

    if (timerState.remaining <= 0) {
        finishTimer();
    }
}

function finishTimer() {
    const finishedMode = timerState.mode;
    timerState.running = false;
    stopTimerInterval();

    if (finishedMode === "focus") {
        const focusData = readFocusData();
        focusData.minutes += TIMER_MODES.focus.minutes;
        focusData.sessions += 1;
        writeFocusData(focusData);
        showMessage("Focus session complete. Take a short break.", false);
        setTimerMode("short");
    } else {
        showMessage("Break is over. Ready to focus again?", false);
        setTimerMode("focus");
    }
}

/* ===== ADD / EDIT / TOGGLE / DELETE ===== */
async function addGoal(event) {
    event.preventDefault();
    if (!ensureSignedIn()) return;

    const form = event.currentTarget;
    const subject = byId("subject")?.value.trim() || "";
    const topic = byId("topic")?.value.trim() || "";
    const target = byId("target")?.value.trim() || "";
    const time = Number(byId("time")?.value);
    const date = byId("goalDate")?.value || todayIso();

    if (!subject || !topic || !target || !Number.isFinite(time) || time <= 0) {
        showMessage("Fill in subject, topic, target, and a valid time.", true);
        return;
    }

    const button = form.querySelector('button[type="submit"]');
    const restoreButton = setButtonLoading(button, "Adding...");

    try {
        await window.pretrackApi.post("/api/goals", {
            subject,
            topic,
            target,
            time,
            date
        });

        form.reset();
        if (byId("goalDate")) byId("goalDate").value = todayIso();
        setModalOpen(byId("addGoalModal"), false);
        showMessage(
            date === todayIso()
                ? "Goal added successfully."
                : `Goal planned for ${formatDate(date)}.`,
            false
        );
        await refreshData();
    } catch (error) {
        console.error("Unable to add goal:", error);
        showMessage(error.message || "Unable to add goal. Please try again.", true);
    } finally {
        restoreButton();
    }
}

/* ===== ADD GOALS FROM FORMATTED TEXT ===== */
const MAX_BULK_GOALS = 100;

function isBulkDateKey(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function parseBulkGoalsText(text) {
    const lines = String(text || "").replace(/\r\n?/g, "\n").split("\n");
    const goals = [];
    const errors = [];

    lines.forEach((rawLine, index) => {
        const line = rawLine.trim();
        if (!line || line.startsWith("#")) return;
        const lineNo = index + 1;
        const separator = line.includes("|") ? "|" : line.includes("\t") ? "\t" : "";
        if (!separator) {
            errors.push(`Line ${lineNo}: separate fields with | (pipe).`);
            return;
        }

        const parts = line.split(separator).map((part) => part.trim());
        if (parts.length < 3) {
            errors.push(`Line ${lineNo}: use Subject | Topic | Target | Hours | Date.`);
            return;
        }
        if (parts.length > 5) {
            errors.push(`Line ${lineNo}: too many fields. Use at most 5 fields.`);
            return;
        }

        const subject = parts[0];
        const topic = parts[1];
        const target = parts[2];
        let timeRaw = parts[3] || "";
        let dateRaw = parts[4] || "";

        if (!subject || !topic || !target) {
            errors.push(`Line ${lineNo}: subject, topic, and target are required.`);
            return;
        }
        if (subject.length > 40) {
            errors.push(`Line ${lineNo}: subject must be 40 characters or less.`);
            return;
        }
        if (topic.length > 200 || target.length > 200) {
            errors.push(`Line ${lineNo}: topic and target must be 200 characters or less.`);
            return;
        }

        // Allow Subject | Topic | Target | Date without hours.
        if (!dateRaw && isBulkDateKey(timeRaw)) {
            dateRaw = timeRaw;
            timeRaw = "";
        }

        let time = 1;
        if (timeRaw) {
            time = Number(timeRaw.replace(/\s*(hours?|hrs?|h)$/i, ""));
            if (!Number.isFinite(time) || time < 0.01 || time > 24) {
                errors.push(`Line ${lineNo}: hours must be a number between 0.01 and 24.`);
                return;
            }
            time = Math.round(time * 100) / 100;
        }

        let date = todayIso();
        if (dateRaw) {
            if (!isBulkDateKey(dateRaw)) {
                errors.push(`Line ${lineNo}: date must look like 2026-12-30.`);
                return;
            }
            date = dateRaw;
        }

        goals.push({ subject, topic, target, time, date });
    });

    if (goals.length > MAX_BULK_GOALS) {
        errors.push(`You can add up to ${MAX_BULK_GOALS} goals at one time.`);
    }

    return { goals, errors };
}

async function addGoalsFromText(event) {
    event.preventDefault();
    if (!ensureSignedIn()) return;

    const form = event.currentTarget;
    const textarea = byId("bulkGoalsText");
    const status = byId("bulkGoalsStatus");
    const button = form.querySelector('button[type="submit"]');

    const setStatus = (text, kind) => {
        if (!status) return;
        status.textContent = text;
        status.className = `bulk-goals-status${kind ? ` ${kind}` : ""}`;
    };

    const parsed = parseBulkGoalsText(textarea ? textarea.value : "");
    if (parsed.errors.length) {
        const shown = parsed.errors.slice(0, 5);
        const more = parsed.errors.length > 5 ? ` And ${parsed.errors.length - 5} more errors.` : "";
        setStatus(`${shown.join(" ")}${more}`, "error");
        return;
    }
    if (!parsed.goals.length) {
        setStatus("Paste at least one goal line first.", "error");
        return;
    }

    const restoreButton = setButtonLoading(button, "Adding...");
    setStatus("", "");

    try {
        const data = await window.pretrackApi.post("/api/goals/bulk", { goals: parsed.goals });
        const count = data && Array.isArray(data.goals) ? data.goals.length : parsed.goals.length;
        if (textarea) textarea.value = "";
        setStatus(`Added ${count} ${count === 1 ? "goal" : "goals"}.`, "ok");
        showMessage(`Added ${count} ${count === 1 ? "goal" : "goals"} from text.`, false);
        await refreshData();
    } catch (error) {
        console.error("Unable to add goals from text:", error);
        setStatus(error.message || "Unable to add goals. Please try again.", "error");
    } finally {
        restoreButton();
    }
}

function openAddModal() {
    const dateInput = byId("goalDate");
    if (dateInput && !dateInput.value) dateInput.value = todayIso();
    setModalOpen(byId("addGoalModal"), true);
    byId("subject")?.focus();
}

function openEditModal(goal) {
    byId("editGoalId").value = goal.id;
    byId("editSubject").value = goal.subject || "";
    byId("editTopic").value = goal.topic || "";
    byId("editTarget").value = goal.target || "";
    byId("editTime").value = goalHours(goal);
    setModalOpen(byId("editGoalModal"), true);
}

async function saveEditedGoal(event) {
    event.preventDefault();
    if (!ensureSignedIn()) return;

    const goalId = byId("editGoalId")?.value;
    if (!goalId) return;

    const subject = byId("editSubject")?.value.trim() || "";
    const topic = byId("editTopic")?.value.trim() || "";
    const target = byId("editTarget")?.value.trim() || "";
    const time = Number(byId("editTime")?.value);

    if (!subject || !topic || !target || !Number.isFinite(time) || time <= 0) {
        showMessage("Fill in subject, topic, target, and a valid time.", true);
        return;
    }

    const button = event.currentTarget.querySelector('button[type="submit"]');
    const restoreButton = setButtonLoading(button, "Saving...");

    try {
        await window.pretrackApi.patch(`/api/goals/${encodeURIComponent(goalId)}`, {
            subject,
            topic,
            target,
            time
        });

        setModalOpen(byId("editGoalModal"), false);
        showMessage("Goal updated.", false);
        await refreshData();
    } catch (error) {
        console.error("Unable to update goal:", error);
        showMessage(error.message || "Unable to update this goal.", true);
    } finally {
        restoreButton();
    }
}

async function toggleGoal(goalId, button) {
    if (!ensureSignedIn()) return;

    const goal = findGoal(goalId);
    if (!goal) return;

    const restoreButton = setButtonLoading(button, goal.completed ? "Reopening..." : "Completing...");

    try {
        await window.pretrackApi.patch(`/api/goals/${encodeURIComponent(goalId)}`, {
            completed: !goal.completed
        });

        await refreshData();
        if (!goal.completed) {
            showMessage("Goal completed. Keep the streak alive!", false);
        }
    } catch (error) {
        console.error("Unable to toggle goal:", error);
        showMessage(error.message || "Unable to update goal status.", true);
    } finally {
        restoreButton();
    }
}

async function deleteGoal(goalId) {
    if (!ensureSignedIn()) return;
    if (!window.confirm("Delete this goal permanently?")) return;

    try {
        await window.pretrackApi.del(`/api/goals/${encodeURIComponent(goalId)}`);
        showMessage("Goal deleted.", false);
        await refreshData();
    } catch (error) {
        console.error("Unable to delete goal:", error);
        showMessage(error.message || "Unable to delete this goal.", true);
    }
}

/* ===== HISTORY (combined calendar day details) ===== */
function renderDayGoals(date) {
    const container = byId("chDayGoals");
    if (!container) return;

    const goals = goalsForDate(date);
    container.innerHTML = "";

    if (!goals.length) {
        container.innerHTML = '<p class="no-goals">No study goals for this day.</p>';
        return;
    }

    goals.forEach((goal) => {
        container.appendChild(createGoalElement(goal, true));
    });
}

/* ===== EXPORT ===== */
function csvCell(value) {
    let text = String(value ?? "");
    // Prevent spreadsheet formula injection (Excel / Google Sheets).
    if (/^[=+\-@\t\r]/.test(text)) {
        text = `'${text}`;
    }
    return `"${text.replace(/"/g, '""')}"`;
}

function exportGoalsCsv() {
    if (!appState.allGoals.length) {
        showMessage("No goals to export yet.", true);
        return;
    }

    const rows = [["Date", "Subject", "Topic", "Target", "Hours", "Completed", "Status"]];
    appState.allGoals
        .slice()
        .sort((a, b) => goalDate(b).localeCompare(goalDate(a)) || goalTimestamp(b) - goalTimestamp(a))
        .forEach((goal) => {
            rows.push([
                goalDate(goal),
                goal.subject,
                goal.topic,
                goal.target,
                goalHours(goal),
                goal.completed ? "yes" : "no",
                goal.completed ? "Completed" : "Pending"
            ]);
        });

    const csv = rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `pretrack-goals-${todayIso()}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showMessage("Goals exported as a CSV file.", false);
}

/* ===== ACCOUNT SETTINGS ===== */
function showInlineMessage(element, text, type) {
    if (!element) return;
    element.textContent = text;
    element.className = `message show ${type}`;
}

async function changePassword(event) {
    event.preventDefault();
    if (!ensureSignedIn()) return;

    const currentPassword = byId("currentPassword")?.value || "";
    const newPassword = byId("newPassword")?.value || "";
    const confirmPassword = byId("changePasswordConfirm")?.value || "";
    const message = byId("passwordChangeMessage");

    if (message) {
        message.className = "message";
        message.textContent = "";
    }

    const providerIds = Array.isArray(appState.user.providerIds)
        ? appState.user.providerIds
        : (appState.user.providerData || []).map((provider) => provider.providerId);
    const hasPasswordProvider = providerIds.includes("password");

    if (!hasPasswordProvider) {
        showInlineMessage(message, "This account uses Google sign-in. Password change is not available.", "error");
        return;
    }

    if (!currentPassword || newPassword.length < 8 || newPassword !== confirmPassword) {
        showInlineMessage(message, "Check your current password and matching new password (8+ characters).", "error");
        return;
    }

    const button = byId("submitPasswordChange");
    const restoreButton = setButtonLoading(button, "Updating...");

    try {
        await window.pretrackApi.post("/api/auth/change-password", {
            currentPassword,
            newPassword
        });
        showInlineMessage(message, "Password updated successfully.", "success");
        byId("changePasswordForm").reset();
        window.setTimeout(() => setModalOpen(byId("changePasswordModal"), false), 1200);
    } catch (error) {
        console.error("Unable to change password:", error);
        showInlineMessage(message, error.message || "Unable to update password.", "error");
    } finally {
        restoreButton();
    }
}

function setAccountNameMessage(text, isError = false) {
    const element = byId("accountNameMessage");
    if (!element) return;
    element.textContent = text;
    element.className = text ? `account-name-msg ${isError ? "error" : "ok"}` : "account-name-msg";
}

async function saveAccountName(event) {
    event.preventDefault();
    if (!ensureSignedIn()) return;

    const input = byId("accountNameInput");
    const newName = (input?.value || "").replace(/\s+/g, " ").trim();

    if (newName.length < 2 || newName.length > 30) {
        setAccountNameMessage("Name must be between 2 and 30 characters.", true);
        return;
    }
    if (newName === (appState.user.displayName || "")) {
        setAccountNameMessage("This is already your name.");
        return;
    }

    const button = byId("saveAccountName");
    const restoreButton = setButtonLoading(button, "Saving...");

    try {
        const data = await window.pretrackApi.patch("/api/auth/profile", { displayName: newName });
        appState.user = data.user || { ...appState.user, displayName: newName };
        updateUserUi(appState.user);
        window.dispatchEvent(new CustomEvent("pretrack:namechange", { detail: { name: newName } }));
        setAccountNameMessage("Name saved.");
    } catch (error) {
        console.error("Unable to update name:", error);
        setAccountNameMessage(error.message || "Unable to save your name. Check your connection and try again.", true);
    } finally {
        restoreButton();
    }
}

async function signOut() {
    try {
        await window.pretrackApi.post("/api/auth/logout");
        window.dispatchEvent(new CustomEvent("pretrack:authchange", { detail: { user: null } }));
    } catch (error) {
        console.error("Unable to sign out:", error);
        showMessage("Unable to sign out. Please try again.", true);
    }
}

/* ===== GREETING ===== */
function renderGreeting() {
    const now = new Date();
    const hour = now.getHours();
    const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
    const name = appState.user?.displayName || appState.user?.email?.split("@")[0] || "Student";

    if (byId("greeting")) byId("greeting").textContent = `${greeting}, ${name}`;
    if (byId("todayLabel")) {
        byId("todayLabel").textContent = now.toLocaleDateString("en-IN", {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric"
        });
    }
    if (byId("heroTip")) {
        const dayIndex = Math.floor(now.getTime() / 86400000) % STUDY_TIPS.length;
        byId("heroTip").textContent = STUDY_TIPS[dayIndex];
    }
}

/* ===== EVENTS ===== */
function setupEventListeners() {
    const accountInfo = byId("accountInfo");

    function setAccountDropdownOpen(isOpen) {
        if (!accountInfo) return;
        accountInfo.classList.toggle("active", isOpen);
        accountInfo.setAttribute("aria-expanded", String(isOpen));
    }

    accountInfo?.addEventListener("click", (event) => {
        if (event.target.closest(".account-dropdown a")) return;
        event.preventDefault();
        setAccountDropdownOpen(!accountInfo.classList.contains("active"));
    });

    accountInfo?.addEventListener("keydown", (event) => {
        if (event.target.closest(".account-dropdown a")) return;

        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            setAccountDropdownOpen(!accountInfo.classList.contains("active"));
        }

        if (event.key === "Escape") {
            setAccountDropdownOpen(false);
        }
    });

    byId("goalForm")?.addEventListener("submit", addGoal);
    byId("bulkGoalsForm")?.addEventListener("submit", addGoalsFromText);
    byId("editGoalForm")?.addEventListener("submit", saveEditedGoal);
    byId("changePasswordForm")?.addEventListener("submit", changePassword);
    byId("accountNameForm")?.addEventListener("submit", saveAccountName);

    byId("addGoalBtn")?.addEventListener("click", openAddModal);
    byId("closeAddGoalModal")?.addEventListener("click", () => setModalOpen(byId("addGoalModal"), false));
    byId("cancelAddGoal")?.addEventListener("click", () => setModalOpen(byId("addGoalModal"), false));

    byId("closeEditModal")?.addEventListener("click", () => setModalOpen(byId("editGoalModal"), false));
    byId("cancelEdit")?.addEventListener("click", () => setModalOpen(byId("editGoalModal"), false));

    function openPasswordModal() {
        setAccountDropdownOpen(false);
        setModalOpen(byId("changePasswordModal"), true);
    }

    byId("changePasswordBtn")?.addEventListener("click", (event) => {
        event.preventDefault();
        openPasswordModal();
    });
    document.querySelectorAll('[data-account-action="password"]').forEach((button) => {
        button.addEventListener("click", openPasswordModal);
    });
    byId("closePasswordModal")?.addEventListener("click", () => setModalOpen(byId("changePasswordModal"), false));
    byId("cancelPasswordChange")?.addEventListener("click", (event) => {
        event.preventDefault();
        setModalOpen(byId("changePasswordModal"), false);
    });

    byId("logoutBtn")?.addEventListener("click", (event) => {
        event.preventDefault();
        signOut();
    });

    byId("exportDataBtn")?.addEventListener("click", (event) => {
        event.preventDefault();
        setAccountDropdownOpen(false);
        exportGoalsCsv();
    });

    document.querySelectorAll('.account-dropdown a[href^="#"]').forEach((link) => {
        link.addEventListener("click", () => setAccountDropdownOpen(false));
    });

    document.querySelectorAll('[data-account-action="export"]').forEach((button) => {
        button.addEventListener("click", () => exportGoalsCsv());
    });

    document.querySelectorAll("[data-scroll]").forEach((link) => {
        link.addEventListener("click", () => {
            const target = byId(link.dataset.scroll);
            if (target) {
                window.setTimeout(() => target.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
            }
        });
    });

    // Goal search and filters
    byId("goalSearch")?.addEventListener("input", (event) => {
        appState.filters.query = event.target.value.trim();
        renderTodayGoals();
    });

    byId("filterGoalDate")?.addEventListener("change", (event) => {
        const value = event.target.value;
        appState.filters.date = isBulkDateKey(value) && value !== todayIso() ? value : "";
        renderTodayGoals();
    });

    byId("resetGoalDate")?.addEventListener("click", () => {
        appState.filters.date = "";
        renderTodayGoals();
    });

    buildSubjectFilter();
    byId("filterSubject")?.addEventListener("change", (event) => {
        appState.filters.subject = event.target.value;
        renderTodayGoals();
    });

    document.querySelectorAll(".filter-chips [data-status]").forEach((chip) => {
        chip.addEventListener("click", () => {
            appState.filters.status = chip.dataset.status;
            document.querySelectorAll(".filter-chips [data-status]").forEach((other) => {
                other.classList.toggle("active", other === chip);
            });
            renderTodayGoals();
        });
    });

    // Focus timer
    byId("timerStart")?.addEventListener("click", () => {
        if (timerState.running) {
            pauseTimer();
        } else {
            startTimer();
        }
    });
    byId("timerReset")?.addEventListener("click", resetTimer);
    document.querySelectorAll("[data-timer-mode]").forEach((button) => {
        button.addEventListener("click", () => setTimerMode(button.dataset.timerMode));
    });

    // The combined app has one focus timer (in challenge.js). It reports finished
    // focus sessions here so the PreTrack focus-time stat stays in sync.
    window.addEventListener("pretrack:focuscomplete", (event) => {
        const minutes = Math.max(0, Math.round(Number(event.detail && event.detail.minutes) || 0));
        if (!minutes) return;
        const focusData = readFocusData();
        focusData.minutes += minutes;
        focusData.sessions += 1;
        writeFocusData(focusData);
        renderTimer();
        renderStats();
    });

    document.addEventListener("click", (event) => {
        const actionButton = event.target.closest("[data-action]");
        if (actionButton) {
            const goalId = actionButton.dataset.id;
            const goal = findGoal(goalId);

            if (actionButton.dataset.action === "toggle") toggleGoal(goalId, actionButton);
            if (actionButton.dataset.action === "edit" && goal) openEditModal(goal);
            if (actionButton.dataset.action === "delete") deleteGoal(goalId);
        }

        if (!event.target.closest(".account-menu")) {
            setAccountDropdownOpen(false);
        }

        document.querySelectorAll(".modal.show").forEach((modal) => {
            if (event.target === modal) setModalOpen(modal, false);
        });
    });

    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
            setAccountDropdownOpen(false);
            document.querySelectorAll(".modal.show").forEach((modal) => setModalOpen(modal, false));
        }
    });
}

async function applyAuthUser(user) {
    const authContainer = byId("authContainer");
    const mainContent = byId("mainContent");

    appState.user = user || null;
    window.__pretrackUser = appState.user;

    if (!user) {
        if (authContainer) authContainer.style.display = "flex";
        if (mainContent) mainContent.style.display = "none";
        appState.allGoals = [];
        appState.filters = { query: "", subject: "all", status: "all", date: "" };
        const filterGoalDate = byId("filterGoalDate");
        if (filterGoalDate) filterGoalDate.value = todayIso();
        const resetGoalDate = byId("resetGoalDate");
        if (resetGoalDate) resetGoalDate.hidden = true;
        window.subjectChart?.update?.([]);
        return;
    }

    if (authContainer) authContainer.style.display = "none";
    if (mainContent) mainContent.style.display = "block";

    applyAppView();
    updateUserUi(user);
    renderGreeting();

    const goalDate = byId("goalDate");
    if (goalDate) goalDate.value = todayIso();
    appState.filters.date = "";
    const filterGoalDate = byId("filterGoalDate");
    if (filterGoalDate) filterGoalDate.value = todayIso();

    renderTimer();
    await refreshData();
}

function setupAuthObserver() {
    window.addEventListener("pretrack:authchange", (event) => {
        const user = event.detail ? event.detail.user : null;
        void applyAuthUser(user);
    });

    if (!window.pretrackApi) {
        console.error("PreTrack API helper is unavailable.");
        return;
    }

    window.pretrackApi.get("/api/auth/session")
        .then((data) => {
            const user = data && data.authenticated ? data.user : null;
            if (data && data.configured === false) {
                showMessage("Server authentication is not configured yet.", true);
            }
            window.dispatchEvent(new CustomEvent("pretrack:authchange", { detail: { user } }));
        })
        .catch(() => {
            window.dispatchEvent(new CustomEvent("pretrack:authchange", { detail: { user: null } }));
        });
}

/* Five primary destinations: Home, Study Plan, Goals, Analytics, Profile. */
const APP_VIEWS = ["home", "study", "goals", "analytics", "profile"];
const VIEW_ELEMENTS = {
    home: "viewHome",
    study: "viewStudy",
    goals: "viewGoals",
    analytics: "viewAnalytics",
    profile: "viewProfile"
};
const VIEW_ALIASES = {
    dashboard: "home",
    history: "analytics",
    reports: "analytics",
    rewards: "goals",
    settings: "profile",
    challenge: "goals"
};

function currentAppView() {
    const raw = (window.location.hash || "").replace("#", "").split("/")[0];
    const hash = VIEW_ALIASES[raw] || raw;
    return APP_VIEWS.includes(hash) ? hash : "home";
}

function applyAppView() {
    const view = currentAppView();

    APP_VIEWS.forEach((name) => {
        const section = byId(VIEW_ELEMENTS[name]);
        if (section) section.hidden = name !== view;
    });

    document.querySelectorAll("a[data-view]").forEach((link) => {
        // Primary navigation (sidebar and mobile bar) follows the active view.
        // Secondary tool links only jump to a tool and stay unhighlighted.
        const isPrimary = link.classList.contains("mnav") || link.classList.contains("ws-nav-item");
        if (!isPrimary && link.dataset.subtab) return;
        const isActive = link.dataset.view === view;
        link.classList.toggle("active", isActive);
        if (isActive) link.setAttribute("aria-current", "page");
        else link.removeAttribute("aria-current");
    });

    if (view === "analytics") {
        updateChart();
        renderWeeklyActivity();
        window.setTimeout(() => window.subjectChart?.resize?.(), 60);
    }

    window.scrollTo({ top: 0 });
    window.dispatchEvent(new CustomEvent("pretrack:viewchange", { detail: { view } }));
}

function initializeDashboard() {
    if (!byId("mainContent")) return;
    window.addEventListener("hashchange", applyAppView);
    window.addEventListener("pretrack:namechange", (event) => {
        const nextName = event.detail && event.detail.name;
        if (!appState.user || !nextName) return;
        appState.user = { ...appState.user, displayName: nextName };
        updateUserUi(appState.user);
        renderGreeting();
    });
    window.addEventListener("pretrack:historyday", (event) => {
        const date = event.detail && event.detail.date;
        if (date) renderDayGoals(date);
    });
    setupEventListeners();
    setupAuthObserver();
    applyAppView();
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initializeDashboard);
} else {
    initializeDashboard();
}

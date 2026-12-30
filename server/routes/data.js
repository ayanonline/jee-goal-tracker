"use strict";

const express = require("express");
const { getAdminDb, getAdminAuth, FieldValue } = require("../firebase");
const { requireAuth, createRateLimiter } = require("../security");
const {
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
    cleanStr,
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
} = require("../validators");

const router = express.Router();
const apiLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 180, keyPrefix: "api" });

router.use(apiLimiter, requireAuth);

// Accepts the browser's local date only if it is within ±1 day of the server UTC date.
function resolveClientToday(raw) {
    const serverToday = new Date().toISOString().slice(0, 10);
    if (typeof raw === "string" && isDateKey(raw)) {
        const min = addDays(serverToday, -1);
        const max = addDays(serverToday, 1);
        if (raw >= min && raw <= max) return raw;
    }
    return serverToday;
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

function sameWeeklyDay(a, b) {
    const listA = (a && a.missions) || [];
    const listB = (b && b.missions) || [];
    return listA.length === listB.length && listA.every((m, i) => m.id === listB[i].id && Boolean(m.claimed) === Boolean(listB[i].claimed));
}

function ensureMissionDay(date, profile) {
    const stored = profile.missions && profile.missions[date];
    const fresh = missionsForDate(date, profile.subjects);
    if (!stored || !Array.isArray(stored.missions) || stored.missions.length !== MISSIONS_PER_DAY) {
        return { date, missions: fresh };
    }
    const valid = stored.missions.every((m) => m && m.type && (m.type !== "subject" || (m.subject && profile.subjects.includes(m.subject))));
    if (valid) return stored;
    const claimedIds = new Set(stored.missions.filter((m) => m && m.claimed).map((m) => m.id));
    return { date, missions: fresh.map((m) => ({ ...m, claimed: claimedIds.has(m.id) })) };
}

function ensureWeeklyDay(weekStart, profile) {
    const stored = profile.weeklyMissions && profile.weeklyMissions[weekStart];
    const fresh = weeklyMissionsFor(weekStart);
    if (!stored || !Array.isArray(stored.missions)) return { start: weekStart, missions: fresh };
    const claimed = new Set(stored.missions.filter((m) => m && m.claimed).map((m) => m.id));
    return { start: weekStart, missions: fresh.map((m) => ({ ...m, claimed: claimed.has(m.id) })) };
}

async function readOrInitProfile(userRef, today) {
    const snap = await userRef.get();
    if (snap.exists) {
        return normalizeProfile(snap.data());
    }
    const created = defaultProfile(today);
    await userRef.set({ ...created, createdAt: FieldValue.serverTimestamp() }, { merge: true });
    return created;
}

async function readHistory(userRef, subjects) {
    const snap = await userRef.collection("days").get();
    return snap.docs
        .map((doc) => normalizeDay(doc.id, doc.data(), subjects))
        .filter(Boolean)
        .sort((a, b) => b.date.localeCompare(a.date));
}

/* ---------- Goals ---------- */
router.get("/goals", async (req, res) => {
    try {
        const snapshot = await getAdminDb()
            .collection("goals")
            .where("userId", "==", req.user.uid)
            .get();
        const goals = snapshot.docs.map((doc) => serializeGoal(doc.id, doc.data()));
        return res.json({ goals });
    } catch (error) {
        console.error("Unable to load goals:", error.message);
        return res.status(500).json({ error: "Could not load your goals. Please try again." });
    }
});

router.post("/goals", async (req, res) => {
    const checked = validateGoalCreate(req.body);
    if (checked.error) return res.status(400).json({ error: checked.error });

    try {
        const ref = getAdminDb().collection("goals").doc();
        const now = Date.now();
        await ref.set({
            userId: req.user.uid,
            ...checked.value,
            completed: false,
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp()
        });
        return res.status(201).json({
            goal: {
                id: ref.id,
                userId: req.user.uid,
                ...checked.value,
                completed: false,
                createdAt: now,
                updatedAt: now
            }
        });
    } catch (error) {
        console.error("Unable to add goal:", error.message);
        return res.status(500).json({ error: "Unable to add goal. Please try again." });
    }
});

const MAX_BULK_GOALS = 100;

router.post("/goals/bulk", async (req, res) => {
    const list = req.body && req.body.goals;
    if (!Array.isArray(list) || list.length === 0) {
        return res.status(400).json({ error: "Paste at least one goal line first." });
    }
    if (list.length > MAX_BULK_GOALS) {
        return res.status(400).json({ error: `You can add up to ${MAX_BULK_GOALS} goals at one time.` });
    }

    const checkedGoals = [];
    for (let i = 0; i < list.length; i += 1) {
        const checked = validateGoalCreate(list[i]);
        if (checked.error) {
            return res.status(400).json({ error: `Goal ${i + 1}: ${checked.error}` });
        }
        checkedGoals.push(checked.value);
    }

    try {
        const db = getAdminDb();
        const batch = db.batch();
        const now = Date.now();
        const created = [];
        for (const value of checkedGoals) {
            const ref = db.collection("goals").doc();
            batch.set(ref, {
                userId: req.user.uid,
                ...value,
                completed: false,
                createdAt: FieldValue.serverTimestamp(),
                updatedAt: FieldValue.serverTimestamp()
            });
            created.push({
                id: ref.id,
                userId: req.user.uid,
                ...value,
                completed: false,
                createdAt: now,
                updatedAt: now
            });
        }
        await batch.commit();
        return res.status(201).json({ goals: created });
    } catch (error) {
        console.error("Unable to add goals:", error.message);
        return res.status(500).json({ error: "Unable to add goals. Please try again." });
    }
});

router.patch("/goals/:id", async (req, res) => {
    const goalId = cleanStr(req.params.id, 128);
    if (!goalId || goalId.includes("/")) return res.status(400).json({ error: "Invalid goal ID." });

    const checked = validateGoalUpdate(req.body);
    if (checked.error) return res.status(400).json({ error: checked.error });

    try {
        const ref = getAdminDb().collection("goals").doc(goalId);
        const snap = await ref.get();
        if (!snap.exists) return res.status(404).json({ error: "Goal not found." });
        if (snap.data().userId !== req.user.uid) return res.status(403).json({ error: "Forbidden." });

        await ref.update({
            ...checked.value,
            updatedAt: FieldValue.serverTimestamp()
        });
        const merged = { ...snap.data(), ...checked.value, updatedAt: Date.now() };
        return res.json({ goal: serializeGoal(ref.id, merged) });
    } catch (error) {
        console.error("Unable to update goal:", error.message);
        return res.status(500).json({ error: "Unable to update this goal." });
    }
});

router.delete("/goals/:id", async (req, res) => {
    const goalId = cleanStr(req.params.id, 128);
    if (!goalId || goalId.includes("/")) return res.status(400).json({ error: "Invalid goal ID." });

    try {
        const ref = getAdminDb().collection("goals").doc(goalId);
        const snap = await ref.get();
        if (!snap.exists) return res.status(404).json({ error: "Goal not found." });
        if (snap.data().userId !== req.user.uid) return res.status(403).json({ error: "Forbidden." });

        await ref.delete();
        return res.json({ ok: true });
    } catch (error) {
        console.error("Unable to delete goal:", error.message);
        return res.status(500).json({ error: "Unable to delete this goal." });
    }
});

/* ---------- Workspace (profile + daily history) ---------- */
router.get("/workspace", async (req, res) => {
    const today = resolveClientToday(req.query.clientDate);
    const weekStart = startOfWeek(today);
    const userRef = getAdminDb().collection("users").doc(req.user.uid);

    try {
        let profile = await readOrInitProfile(userRef, today);
        const history = await readHistory(userRef, profile.subjects);

        const patch = {};
        const day = ensureMissionDay(today, profile);
        const weekDay = ensureWeeklyDay(weekStart, profile);
        if (!sameMissionDay(profile.missions[today], day)) {
            patch.missions = { ...profile.missions, [today]: day };
            profile = { ...profile, missions: patch.missions };
        }
        if (!sameWeeklyDay(profile.weeklyMissions[weekStart], weekDay)) {
            patch.weeklyMissions = { ...profile.weeklyMissions, [weekStart]: weekDay };
            profile = { ...profile, weeklyMissions: patch.weeklyMissions };
        }

        const earned = computeEarnedBadges(history, profile.focusLog, today);
        const freshBadges = earned.filter((id) => !profile.badges.includes(id));
        if (freshBadges.length) {
            patch.badges = [...profile.badges, ...freshBadges];
            profile = { ...profile, badges: patch.badges };
        }

        if (Object.keys(patch).length > 0) {
            await userRef.set(patch, { merge: true });
        }

        return res.json({ profile, history, unlockedBadges: freshBadges });
    } catch (error) {
        console.error("Unable to load workspace:", error.message);
        return res.status(500).json({ error: "Could not load your workspace. Please try again." });
    }
});

router.patch("/profile", async (req, res) => {
    const userRef = getAdminDb().collection("users").doc(req.user.uid);

    try {
        const current = await readOrInitProfile(userRef, todayKey());
        const checked = validateProfilePatch(req.body, current);
        if (checked.error) return res.status(400).json({ error: checked.error });

        await userRef.set(checked.value, { merge: true });
        if ("displayName" in checked.value && checked.value.displayName.length >= 2) {
            await getAdminAuth().updateUser(req.user.uid, { displayName: checked.value.displayName }).catch(() => {});
        }
        const updated = normalizeProfile({ ...current, ...checked.value });
        return res.json({ profile: updated });
    } catch (error) {
        console.error("Unable to save profile:", error.message);
        return res.status(500).json({ error: "Could not save profile changes." });
    }
});

/* ---------- Daily logs (server computes totals & awards target XP/coins) ---------- */
router.put("/days/:date", async (req, res) => {
    const date = String(req.params.date || "");
    if (!isDateKey(date)) return res.status(400).json({ error: "Invalid date." });

    const clientToday = resolveClientToday(req.body?.clientDate);
    if (date > addDays(clientToday, 1)) {
        return res.status(400).json({ error: "Cannot log future dates." });
    }

    const rawSubjects = req.body?.subjects;
    if (!rawSubjects || typeof rawSubjects !== "object" || Array.isArray(rawSubjects)) {
        return res.status(400).json({ error: "Subjects object is required." });
    }

    const isPastEdit = Boolean(req.body?.isPastEdit) && date < clientToday;
    const db = getAdminDb();
    const userRef = db.collection("users").doc(req.user.uid);
    const dayRef = userRef.collection("days").doc(date);

    try {
        const result = await db.runTransaction(async (tx) => {
            const [userSnap, daySnap] = await Promise.all([tx.get(userRef), tx.get(dayRef)]);
            const profile = userSnap.exists ? normalizeProfile(userSnap.data()) : defaultProfile(clientToday);
            const prevDay = daySnap.exists ? normalizeDay(date, daySnap.data(), profile.subjects) : null;

            const subjects = {};
            for (const s of profile.subjects) subjects[s] = 0;
            if (prevDay && prevDay.subjects) {
                for (const [k, v] of Object.entries(prevDay.subjects)) {
                    subjects[k] = clampInt(v, 0, 0, 10000);
                }
            }
            for (const [k, v] of Object.entries(rawSubjects)) {
                const name = cleanStr(k, 24);
                if (!name) continue;
                subjects[name] = clampInt(v, 0, 0, 10000);
            }

            const total = Object.values(subjects).reduce((sum, n) => sum + n, 0);
            const wasCompleted = Boolean(prevDay && prevDay.completed);
            const completed = isPastEdit
                ? total >= profile.target
                : Boolean(wasCompleted || total >= profile.target);

            const nextDay = {
                date,
                subjects,
                total,
                completed,
                pomodoros: prevDay ? prevDay.pomodoros : 0,
                updatedAt: FieldValue.serverTimestamp()
            };
            tx.set(dayRef, nextDay);

            let rewardGranted = false;
            let nextXp = profile.xp;
            let nextCoins = profile.coins;
            if (!isPastEdit && date === clientToday && completed && !wasCompleted) {
                nextXp = profile.xp + TARGET_XP;
                nextCoins = profile.coins + TARGET_COINS;
                rewardGranted = true;
                tx.set(userRef, { xp: nextXp, coins: nextCoins }, { merge: true });
            }

            return {
                day: { ...nextDay, updatedAt: Date.now() },
                xp: nextXp,
                coins: nextCoins,
                rewardGranted
            };
        });

        return res.json(result);
    } catch (error) {
        console.error("Unable to save daily log:", error.message);
        return res.status(500).json({ error: "Could not save daily log." });
    }
});

/* ---------- Focus session completion (server logs time + awards XP/coins) ---------- */
router.post("/focus/complete", async (req, res) => {
    const clientToday = resolveClientToday(req.body?.clientDate);
    const db = getAdminDb();
    const userRef = db.collection("users").doc(req.user.uid);
    const dayRef = userRef.collection("days").doc(clientToday);

    try {
        const result = await db.runTransaction(async (tx) => {
            const [userSnap, daySnap] = await Promise.all([tx.get(userRef), tx.get(dayRef)]);
            const profile = userSnap.exists ? normalizeProfile(userSnap.data()) : defaultProfile(clientToday);
            const prevDay = daySnap.exists ? normalizeDay(clientToday, daySnap.data(), profile.subjects) : null;

            const requestedSubject = cleanStr(req.body?.subject, 24);
            const subject = profile.subjects.includes(requestedSubject) ? requestedSubject : profile.subjects[0];
            const minutes = profile.pomodoro.focus;

            const entry = {
                id: newId(),
                date: clientToday,
                subject,
                minutes,
                at: Date.now()
            };
            const focusLog = [...profile.focusLog, entry].slice(-MAX_FOCUS_LOG);
            const xp = profile.xp + FOCUS_XP;
            const coins = profile.coins + FOCUS_COINS;

            const subjects = {};
            for (const s of profile.subjects) subjects[s] = (prevDay && prevDay.subjects && prevDay.subjects[s]) || 0;
            if (prevDay && prevDay.subjects) {
                for (const [k, v] of Object.entries(prevDay.subjects)) {
                    if (!(k in subjects)) subjects[k] = clampInt(v, 0, 0, 10000);
                }
            }
            const nextDay = {
                date: clientToday,
                subjects,
                total: Object.values(subjects).reduce((sum, n) => sum + n, 0),
                completed: Boolean(prevDay && prevDay.completed),
                pomodoros: (prevDay ? prevDay.pomodoros : 0) + 1,
                updatedAt: FieldValue.serverTimestamp()
            };

            tx.set(dayRef, nextDay);
            tx.set(userRef, { xp, coins, focusLog }, { merge: true });

            return {
                entry,
                xp,
                coins,
                focusLog,
                day: { ...nextDay, updatedAt: Date.now() }
            };
        });

        return res.json(result);
    } catch (error) {
        console.error("Unable to save focus session:", error.message);
        return res.status(500).json({ error: "Could not save focus session." });
    }
});

/* ---------- Daily & weekly mission claims (server-verified) ---------- */
router.post("/missions/claim", async (req, res) => {
    const missionId = cleanStr(req.body?.missionId, 80);
    if (!missionId) return res.status(400).json({ error: "Mission ID is required." });

    const clientToday = resolveClientToday(req.body?.clientDate);
    const db = getAdminDb();
    const userRef = db.collection("users").doc(req.user.uid);
    const dayRef = userRef.collection("days").doc(clientToday);

    try {
        const result = await db.runTransaction(async (tx) => {
            const [userSnap, daySnap] = await Promise.all([tx.get(userRef), tx.get(dayRef)]);
            const profile = userSnap.exists ? normalizeProfile(userSnap.data()) : defaultProfile(clientToday);
            const dayLog = daySnap.exists
                ? normalizeDay(clientToday, daySnap.data(), profile.subjects)
                : { date: clientToday, total: 0, subjects: {}, completed: false, pomodoros: 0 };

            const missionDay = ensureMissionDay(clientToday, profile);
            const mission = missionDay.missions.find((m) => m.id === missionId);
            if (!mission) return { status: 404, error: "Mission not found." };
            if (mission.claimed) return { status: 409, error: "Mission already claimed." };
            if (missionProgress(mission, dayLog) < mission.target) {
                return { status: 400, error: "Mission is not completed yet." };
            }

            const updatedDay = {
                ...missionDay,
                missions: missionDay.missions.map((m) => (m.id === mission.id ? { ...m, claimed: true } : m))
            };
            const xp = profile.xp + mission.xp;
            const coins = profile.coins + mission.coins;
            const missions = { ...profile.missions, [clientToday]: updatedDay };

            tx.set(userRef, { xp, coins, missions }, { merge: true });
            return { xp, coins, missionDay: updatedDay, rewarded: { xp: mission.xp, coins: mission.coins } };
        });

        if (result.error) return res.status(result.status).json({ error: result.error });
        return res.json(result);
    } catch (error) {
        console.error("Unable to claim mission:", error.message);
        return res.status(500).json({ error: "Could not claim mission." });
    }
});

router.post("/weekly-missions/claim", async (req, res) => {
    const missionId = cleanStr(req.body?.missionId, 80);
    if (!missionId) return res.status(400).json({ error: "Mission ID is required." });

    const clientToday = resolveClientToday(req.body?.clientDate);
    const weekStart = startOfWeek(clientToday);
    const db = getAdminDb();
    const userRef = db.collection("users").doc(req.user.uid);

    try {
        const result = await db.runTransaction(async (tx) => {
            const userSnap = await tx.get(userRef);
            const profile = userSnap.exists ? normalizeProfile(userSnap.data()) : defaultProfile(clientToday);

            const dayRefs = Array.from({ length: 7 }, (_, i) => userRef.collection("days").doc(addDays(weekStart, i)));
            const daySnaps = await Promise.all(dayRefs.map((ref) => tx.get(ref)));
            let total = 0;
            let daysHit = 0;
            let pomodoros = 0;
            for (const snap of daySnaps) {
                if (!snap.exists) continue;
                const d = normalizeDay(snap.id, snap.data(), profile.subjects);
                if (!d) continue;
                total += d.total;
                pomodoros += d.pomodoros;
                if (d.completed) daysHit += 1;
            }

            const weekDay = ensureWeeklyDay(weekStart, profile);
            const mission = weekDay.missions.find((m) => m.id === missionId);
            if (!mission) return { status: 404, error: "Weekly mission not found." };
            if (mission.claimed) return { status: 409, error: "Mission already claimed." };

            const progress = mission.type === "days" ? daysHit : mission.type === "pomodoro" ? pomodoros : total;
            if (progress < mission.target) {
                return { status: 400, error: "Weekly mission is not completed yet." };
            }

            const updatedWeek = {
                ...weekDay,
                missions: weekDay.missions.map((m) => (m.id === mission.id ? { ...m, claimed: true } : m))
            };
            const xp = profile.xp + mission.xp;
            const coins = profile.coins + mission.coins;
            const weeklyMissions = { ...profile.weeklyMissions, [weekStart]: updatedWeek };

            tx.set(userRef, { xp, coins, weeklyMissions }, { merge: true });
            return { xp, coins, weekStart, weeklyDay: updatedWeek, rewarded: { xp: mission.xp, coins: mission.coins } };
        });

        if (result.error) return res.status(result.status).json({ error: result.error });
        return res.json(result);
    } catch (error) {
        console.error("Unable to claim weekly mission:", error.message);
        return res.status(500).json({ error: "Could not claim weekly mission." });
    }
});

module.exports = router;

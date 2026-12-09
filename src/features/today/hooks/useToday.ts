import { useCallback, useEffect, useRef, useState } from "react";
import { fetchCatalogActivities, FALLBACK_CATALOG_ACTIVITIES, type CatalogActivity } from "../../catalog";
import { PHILIPPINE_RHYMES_CATALOG } from "../../explore/data/philippineRhymes";
import { failureKind } from "../../../services/offline";
import { createPlan, deletePlan, listPlans, updatePlan } from "../api";
import { byCompletedDesc, getSavedPlannedActivities, problemFor, type Problem } from "../logic";
import type { Plan } from "../types";

/** The API lists at most this many plans, oldest first. */
export const HISTORY_LIMIT = 100;

export type TodayToast =
  | { kind: "completed"; plan: Plan }
  | { kind: "canceled"; plan: Plan }
  | { kind: "rescheduled"; plan: Plan; targetDate: string };

type Loaded = { plans: Plan[]; history: Plan[]; historyCut: boolean; activities: Record<string, CatalogActivity> };
type Load = { status: "loading" } | { status: "error" | "offline" | "unauthorized" } | ({ status: "ready" } & Loaded);

/** The catalog is the source of titles; saved copies fill in when it can't be reached. */
async function loadActivities(): Promise<Record<string, CatalogActivity>> {
  const map = Object.fromEntries(FALLBACK_CATALOG_ACTIVITIES.map((a) => [a.id, a]));
  for (const rhyme of PHILIPPINE_RHYMES_CATALOG) {
    map[rhyme.id] = rhyme;
  }
  const saved = getSavedPlannedActivities();
  for (const [id, activity] of Object.entries(saved)) {
    map[id] = activity;
  }
  try {
    for (const a of (await fetchCatalogActivities()).items ?? []) map[a.id] = a;
  } catch {
    /* keep the saved copies */
  }
  return map;
}

const online = () => typeof navigator === "undefined" || navigator.onLine !== false;

/** Today's plan, completed history, and full CRUD (complete, undo, cancel, reschedule) for one child. */
export function useToday(childId: string, today: string) {
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [reloads, setReloads] = useState(0);
  const [busyIds, setBusyIds] = useState<string[]>([]);
  const busyIdsRef = useRef<Set<string>>(new Set());
  /** Counts finished changes, so the screen can move focus once the button that was pressed is gone. */
  const [settled, setSettled] = useState<{ n: number; planId: string }>({ n: 0, planId: "" });
  const [problem, setProblem] = useState<Problem & { retry?: () => void }>();
  const [toast, setToast] = useState<TodayToast>();

  useEffect(() => {
    let live = true;
    Promise.all([listPlans(childId, { date: today }), listPlans(childId, { status: "completed" }), loadActivities()]).then(
      ([plans, history, activities]) => {
        const mergedActivities: Record<string, CatalogActivity> = { ...activities };
        for (const plan of [...plans, ...history]) {
          if (plan.customActivity && !mergedActivities[plan.activityId]) {
            const snap = plan.customActivity;
            mergedActivities[plan.activityId] = {
              id: plan.activityId,
              title: snap.title,
              type: "activity",
              language: "en",
              setting: snap.setting,
              ageBand: "12-23m",
              domain: snap.domain,
              durationMinutes: snap.durationMinutes,
              durationEstimate: `${snap.durationMinutes} min`,
              materials: snap.materials,
              instructions: snap.instructions,
              provenanceSource: snap.sourceLabel ?? "Custom play idea",
              status: "source_checked",
              limitations: snap.safetyNotice ?? "Everyday play idea only — not a medical or developmental test.",
            };
          }
        }
        const activeToday = plans.filter((p) => p.status !== "skipped");
        const todayIds = new Set(activeToday.map((p) => p.id));
        const pastHistory = history.filter((p) => !todayIds.has(p.id)).sort(byCompletedDesc);
        if (live) {
          setLoad({
            status: "ready",
            plans: activeToday,
            history: pastHistory,
            historyCut: history.length >= HISTORY_LIMIT,
            activities: mergedActivities,
          });
        }
      },
      (error) => live && setLoad({ status: failureKind(error, online()) })
    );
    return () => {
      live = false;
    };
  }, [childId, today, reloads]);

  const reload = useCallback(() => {
    setLoad({ status: "loading" });
    setReloads((n) => n + 1);
  }, []);

  const applyStatusUpdate = (next: Plan) =>
    setLoad((s) => {
      if (s.status !== "ready") return s;
      const inToday = s.plans.some((p) => p.id === next.id);
      const nextPlans = inToday
        ? s.plans.map((p) => (p.id === next.id ? next : p))
        : next.scheduledDate === today && next.status !== "skipped"
          ? [next, ...s.plans]
          : s.plans;
      const todayIds = new Set(nextPlans.map((p) => p.id));
      const nextHistory =
        next.status === "completed" && !todayIds.has(next.id)
          ? [next, ...s.history.filter((p) => p.id !== next.id)].sort(byCompletedDesc)
          : s.history.filter((p) => p.id !== next.id);
      return { ...s, plans: nextPlans, history: nextHistory };
    });

  const change = async (plan: Plan, status: "completed" | "planned") => {
    if (busyIdsRef.current.has(plan.id)) return;
    busyIdsRef.current.add(plan.id);
    const what = status === "completed" ? "marked complete" : "changed back to planned";
    setBusyIds((ids) => [...ids, plan.id]);
    setProblem(undefined);
    try {
      const next = await updatePlan(childId, plan.id, { status });
      applyStatusUpdate(next);
      setToast((t) => (status === "completed" ? { kind: "completed", plan: next } : t?.plan.id === plan.id ? undefined : t));
    } catch (error) {
      const found = problemFor(error, what);
      if (found.kind === "gone") {
        setLoad((s) =>
          s.status === "ready"
            ? { ...s, plans: s.plans.filter((p) => p.id !== plan.id), history: s.history.filter((p) => p.id !== plan.id) }
            : s
        );
        setToast((t) => (t?.plan.id === plan.id ? undefined : t));
      }
      setProblem({ ...found, retry: found.kind === "gone" || found.kind === "unauthorized" ? undefined : () => void change(plan, status) });
    } finally {
      busyIdsRef.current.delete(plan.id);
      setBusyIds((ids) => ids.filter((id) => id !== plan.id));
      setSettled((s) => ({ n: s.n + 1, planId: plan.id }));
    }
  };

  const cancelPlan = async (plan: Plan) => {
    if (busyIdsRef.current.has(plan.id)) return;
    busyIdsRef.current.add(plan.id);
    setBusyIds((ids) => [...ids, plan.id]);
    setProblem(undefined);
    try {
      await deletePlan(childId, plan.id);
      setLoad((s) =>
        s.status === "ready"
          ? {
              ...s,
              plans: s.plans.filter((p) => p.id !== plan.id),
              history: s.history.filter((p) => p.id !== plan.id),
            }
          : s
      );
      setToast({ kind: "canceled", plan });
    } catch (error) {
      const found = problemFor(error, "canceled");
      if (found.kind === "gone") {
        setLoad((s) =>
          s.status === "ready"
            ? { ...s, plans: s.plans.filter((p) => p.id !== plan.id), history: s.history.filter((p) => p.id !== plan.id) }
            : s
        );
      }
      setProblem({ ...found, retry: found.kind === "gone" || found.kind === "unauthorized" ? undefined : () => void cancelPlan(plan) });
    } finally {
      busyIdsRef.current.delete(plan.id);
      setBusyIds((ids) => ids.filter((id) => id !== plan.id));
      setSettled((s) => ({ n: s.n + 1, planId: plan.id }));
    }
  };

  const restoreCanceledPlan = async (plan: Plan) => {
    setProblem(undefined);
    try {
      const created = await createPlan(childId, {
        activityId: plan.activityId,
        scheduledDate: plan.scheduledDate,
        durationMinutes: plan.durationMinutes,
        customActivity: plan.customActivity,
      });
      const recreated =
        plan.status === "completed"
          ? await updatePlan(childId, created.id, { status: "completed" })
          : created;
      setLoad((s) => {
        if (s.status !== "ready") return s;
        if (recreated.scheduledDate === today) {
          return { ...s, plans: [recreated, ...s.plans.filter((p) => p.id !== recreated.id)] };
        }
        return { ...s, history: [recreated, ...s.history.filter((p) => p.id !== recreated.id)].sort(byCompletedDesc) };
      });
      setToast(undefined);
    } catch (error) {
      const found = problemFor(error, "restored");
      setProblem({ ...found, retry: found.kind === "unauthorized" ? undefined : () => void restoreCanceledPlan(plan) });
    }
  };

  const reschedulePlan = async (plan: Plan, scheduledDate: string) => {
    if (busyIdsRef.current.has(plan.id)) return;
    busyIdsRef.current.add(plan.id);
    setBusyIds((ids) => [...ids, plan.id]);
    setProblem(undefined);
    try {
      const updated = await updatePlan(childId, plan.id, { scheduledDate });
      setLoad((s) => {
        if (s.status !== "ready") return s;
        if (scheduledDate !== today) {
          return { ...s, plans: s.plans.filter((p) => p.id !== plan.id) };
        }
        return { ...s, plans: s.plans.map((p) => (p.id === updated.id ? updated : p)) };
      });
      setToast({ kind: "rescheduled", plan: updated, targetDate: scheduledDate });
    } catch (error) {
      const found = problemFor(error, "rescheduled");
      setProblem({ ...found, retry: found.kind === "gone" || found.kind === "unauthorized" ? undefined : () => void reschedulePlan(plan, scheduledDate) });
    } finally {
      busyIdsRef.current.delete(plan.id);
      setBusyIds((ids) => ids.filter((id) => id !== plan.id));
      setSettled((s) => ({ n: s.n + 1, planId: plan.id }));
    }
  };

  return {
    load,
    reload,
    busyIds,
    settled,
    problem,
    toast,
    markComplete: (plan: Plan) => change(plan, "completed"),
    uncomplete: (plan: Plan) => change(plan, "planned"),
    cancelPlan,
    reschedulePlan,
    undo: () => {
      if (!toast) return;
      if (toast.kind === "completed" && !busyIds.includes(toast.plan.id)) {
        void change(toast.plan, "planned");
      } else if (toast.kind === "canceled") {
        void restoreCanceledPlan(toast.plan);
      } else if (toast.kind === "rescheduled" && !busyIds.includes(toast.plan.id)) {
        void reschedulePlan(toast.plan, today);
      }
    },
    closeToast: useCallback(() => setToast(undefined), []),
  };
}

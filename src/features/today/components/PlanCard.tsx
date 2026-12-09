import { Badge, Button, Card, Icon } from "../../../components/common";
import { DOMAIN_LABELS, type CatalogActivity } from "../../catalog";
import { formatCompleted } from "../logic";
import type { Plan } from "../types";

type PlanCardProps = {
  plan: Plan;
  activity?: CatalogActivity;
  busy?: boolean;
  onComplete?: (plan: Plan) => void;
  onUncomplete?: (plan: Plan) => void;
  onCancel?: (plan: Plan) => void;
  onReschedule?: (plan: Plan) => void;
  onViewSteps?: (activity: CatalogActivity) => void;
  /** History rows show the date instead of the complete button. */
  showDate?: boolean;
};

export function PlanCard({
  plan,
  activity,
  busy,
  onComplete,
  onUncomplete,
  onCancel,
  onReschedule,
  onViewSteps,
  showDate,
}: PlanCardProps) {
  const done = plan.status === "completed";
  const title = activity?.title ?? "Activity not available";

  return (
    <Card as="li" elevated className="plan-card" data-plan-id={plan.id}>
      <div className="plan-card-head">
        {activity && (
          <span className={`catalog-domain-tag catalog-domain-${activity.domain}`}>
            {DOMAIN_LABELS[activity.domain]}
          </span>
        )}
        {activity && (
          <span className="catalog-meta-item">
            <Icon name="clock" size={16} />
            {activity.durationEstimate || `${activity.durationMinutes} min`}
          </span>
        )}
        {done && !showDate && <Badge kind="completed" />}
      </div>
      <h3 className="plan-card-title">{title}</h3>
      {showDate && <p className="plan-card-meta">Completed {formatCompleted(plan)}</p>}
      {!activity && <p className="plan-card-meta">This activity was taken off our list.</p>}
      {activity && activity.materials.length > 0 && (
        <p className="plan-card-meta">Materials: {activity.materials.join(", ")}</p>
      )}
      <div className="plan-card-actions">
        {!done && onComplete && (
          <Button variant="secondary" busy={busy} onClick={() => onComplete(plan)}>
            Mark complete <span className="ls-visually-hidden">for {title}</span>
          </Button>
        )}
        {done && onUncomplete && (
          <Button variant="text" busy={busy} onClick={() => onUncomplete(plan)}>
            Undo complete <span className="ls-visually-hidden">for {title}</span>
          </Button>
        )}
        {activity && onViewSteps && (
          <Button variant="text" onClick={() => onViewSteps(activity)}>
            View steps <span className="ls-visually-hidden">for {title}</span>
          </Button>
        )}
        {!done && onReschedule && (
          <Button variant="text" disabled={busy} onClick={() => onReschedule(plan)}>
            Reschedule <span className="ls-visually-hidden">for {title}</span>
          </Button>
        )}
        {onCancel && (
          <Button variant="text" className="plan-cancel-btn" disabled={busy} onClick={() => onCancel(plan)}>
            {done ? "Remove" : "Cancel"} <span className="ls-visually-hidden">for {title}</span>
          </Button>
        )}
      </div>
    </Card>
  );
}

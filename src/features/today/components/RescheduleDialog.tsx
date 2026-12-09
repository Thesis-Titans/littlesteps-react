import { useState, type FormEvent } from "react";
import { Button, Card, TextField } from "../../../components/common";

export interface RescheduleDialogProps {
  activityTitle: string;
  currentDate: string;
  busy?: boolean;
  onConfirm: (nextDate: string) => void;
  onCancel: () => void;
}

function nextDayIso(fromIso: string): string {
  const [y, m, d] = fromIso.split("-").map(Number);
  const dt = new Date(y, (m ?? 1) - 1, (d ?? 1) + 1);
  const yyyy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, "0");
  const dd = String(dt.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/** Accessible dialog for moving a planned activity to tomorrow or another date. */
export function RescheduleDialog({
  activityTitle,
  currentDate,
  busy = false,
  onConfirm,
  onCancel,
}: RescheduleDialogProps) {
  const tomorrow = nextDayIso(currentDate);
  const [selectedDate, setSelectedDate] = useState(tomorrow);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!selectedDate) return;
    onConfirm(selectedDate);
  };

  return (
    <div className="ls-dialog-backdrop" role="presentation" onClick={onCancel}>
      <Card
        as="div"
        elevated
        className="ls-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="reschedule-dialog-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="reschedule-dialog-title" className="ls-dialog-title">
          Move activity to another day
        </h2>
        <p className="ls-dialog-body">
          Choose a new date for <strong>{activityTitle}</strong>.
        </p>
        <form onSubmit={handleSubmit} className="reschedule-dialog-form">
          <TextField
            label="New date"
            type="date"
            min={tomorrow}
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            required
          />
          <div className="ls-dialog-actions">
            <Button type="button" variant="secondary" onClick={onCancel} disabled={busy}>
              Keep today
            </Button>
            <Button type="submit" variant="primary" busy={busy}>
              Move activity
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

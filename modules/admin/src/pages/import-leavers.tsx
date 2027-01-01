import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  errorKind,
  LastDay,
  newRequestId,
  type ImportPreview,
  type PersonId,
} from "@school-os/contract";
import {
  GroupLeavingHappens,
  GroupLeavingSaved,
  useGroupLeavingPreview,
  useSetLeavingGroup,
  type GroupLeavingDone,
} from "@school-os/module-roster";
import { Alert, AlertDescription, AlertTitle } from "@school-os/ui/components/alert";
import { Button } from "@school-os/ui/components/button";
import { Checkbox } from "@school-os/ui/components/checkbox";
import { ErrorText } from "@school-os/ui/components/error-text";
import { Input } from "@school-os/ui/components/input";
import { PageSection } from "@school-os/ui/components/page";
import { useFormat } from "../format.ts";

type Review = ImportPreview["rosterReview"];
type Student = Extract<Review, { kind: "missing" }>["students"][number];

/** Answers that mean nothing was saved; any other leaves it unknown. */
const REFUSALS = new Set(["conflict", "badRequest", "forbidden", "notFound"]);

export function MissingStudents({
  review,
  disabled,
}: {
  /** Absent: nobody is missing, or it is unknown until the next check. */
  review: Review;
  disabled: boolean;
}) {
  const id = useId();
  const { t } = useTranslation();
  const { gradeName, personName } = useFormat();
  const save = useSetLeavingGroup();
  const [selected, setSelected] = useState<PersonId[]>([]);
  // The next check leaves out whoever has a last day by then, so their names and Undo stay here.
  const [saved, setSaved] = useState<Student[]>([]);
  // Undone since this review was made, so it may not name them. The next one does.
  const [back, setBack] = useState<{ review: Review; students: Student[] }>();
  const [done, setDone] = useState<GroupLeavingDone>();
  const [lastDay, setLastDay] = useState("");
  // Made before the press, so a double press is one save to the server and keeps its Undo.
  const [saveId, setSaveId] = useState(newRequestId);
  // A save with no answer. Sent again with the same ID, the server never does it twice.
  const [unconfirmed, setUnconfirmed] = useState<{
    input: Parameters<typeof save.mutate>[0];
    students: Student[];
  }>();

  const missing = [
    ...new Map(
      [
        ...(review?.kind === "missing" ? review.students : []),
        ...(back && (!review || back.review === review) ? back.students : []),
        ...saved,
        ...(unconfirmed?.students ?? []),
      ].map((s) => [s.id, s]),
    ).values(),
  ];
  const students = missing.filter((s) => !saved.some((x) => x.id === s.id));
  const choices = students.filter((s) => selected.includes(s.id)).map((s) => s.id);
  const valid = LastDay.safeParse(lastDay).success;
  const preview = useGroupLeavingPreview(choices, valid && !unconfirmed ? lastDay : undefined);

  const warning = review && review.kind !== "missing" && (
    <Alert>
      <AlertTitle>{t(`import.roster.${review.kind}`)}</AlertTitle>
      <AlertDescription>{t(`import.roster.${review.kind}Help`)}</AlertDescription>
    </Alert>
  );
  if (!missing.length && !done) return warning || null;

  const busy = disabled || save.isPending;
  // Until an unconfirmed save is settled, everything stays as it was sent.
  const locked = busy || unconfirmed !== undefined;
  const shown = valid && choices.length && !unconfirmed ? preview.data : undefined;
  const ready = !busy && (unconfirmed !== undefined || shown !== undefined);
  const submit = () => {
    if (!ready) return;
    const input = unconfirmed?.input ?? {
      students: choices.map((studentId) => ({
        studentId,
        seen: { lastDay: null, reason: null },
      })),
      lastDay,
      saveId,
    };
    const sent = students.filter((s) => choices.includes(s.id));
    save.mutate(input, {
      onSuccess: (result) => {
        setUnconfirmed(undefined);
        setSaveId(newRequestId());
        setSaved((old) => [...old, ...sent]);
        setSelected([]);
        setDone({ kind: "saved", result });
      },
      onError: (error) =>
        setUnconfirmed(REFUSALS.has(errorKind(error)) ? undefined : { input, students: sent }),
    });
  };
  return (
    <PageSection
      title={t("import.rosterHeading", { count: missing.length })}
      description={t("import.rosterHelp")}
    >
      {warning}
      {done && (
        <GroupLeavingSaved
          done={done}
          disabled={locked}
          onUndone={(result) => {
            const ids = done.kind === "saved" ? done.result.saved.map((s) => s.studentId) : [];
            const undone = saved.filter(
              (s) => ids.includes(s.id) && !result.skipped.some((k) => k.id === s.id),
            );
            setSaved(saved.filter((s) => !undone.includes(s)));
            setBack({
              review,
              students: [...(back && back.review === review ? back.students : []), ...undone],
            });
            setDone({ kind: "undone", result });
          }}
        />
      )}
      {students.length > 0 && (
        <form
          className="flex flex-col items-start gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <ul className="flex flex-col gap-2">
            {students.map((student) => {
              const checkboxId = `${id}-${student.id}`;
              return (
                <li key={student.id} className="flex items-center gap-2">
                  <Checkbox
                    id={checkboxId}
                    checked={selected.includes(student.id)}
                    disabled={locked}
                    onCheckedChange={(on) => {
                      save.reset();
                      setSelected((old) =>
                        on ? [...old, student.id] : old.filter((value) => value !== student.id),
                      );
                    }}
                  />
                  <label htmlFor={checkboxId}>
                    <bdi>{personName(student)}</bdi> ({gradeName(student.gradeLevel)})
                  </label>
                </li>
              );
            })}
          </ul>
          {choices.length > 0 && (
            <>
              <label htmlFor={`${id}-day`}>{t("import.rosterLastDay")}</label>
              <Input
                id={`${id}-day`}
                type="date"
                min="2000-01-01"
                max="2100-12-31"
                value={lastDay}
                onChange={(event) => {
                  save.reset();
                  setLastDay(event.target.value);
                }}
                disabled={locked}
                required
              />
              {valid && !unconfirmed && (
                <section
                  aria-live="polite"
                  aria-busy={!shown}
                  aria-labelledby={`${id}-happens`}
                  className="flex flex-col gap-1.5"
                >
                  <h3 id={`${id}-happens`} className="text-sm font-medium">
                    {t("students.leaving.happens")}
                  </h3>
                  {shown ? (
                    <GroupLeavingHappens preview={shown} count={choices.length} lastDay={lastDay} />
                  ) : preview.isError ? (
                    <>
                      <ErrorText>{t("students.leaving.noPreview")}</ErrorText>
                      <Button
                        type="button"
                        variant="outline"
                        className="self-start"
                        disabled={preview.isFetching}
                        onClick={() => void preview.refetch()}
                      >
                        {t("queryError.retry")}
                      </Button>
                    </>
                  ) : (
                    <p className="text-muted-foreground">{t("students.leaving.checking")}</p>
                  )}
                </section>
              )}
              {save.isError && (
                <ErrorText>
                  {t(
                    unconfirmed
                      ? "import.rosterUnconfirmed"
                      : errorKind(save.error) === "conflict"
                        ? "import.rosterChanged"
                        : "students.leaving.failed",
                  )}
                </ErrorText>
              )}
              <Button type="submit" variant="outline" disabled={!ready}>
                {t(
                  save.isPending
                    ? "import.rosterSaving"
                    : unconfirmed
                      ? "import.rosterCheckAgain"
                      : "import.rosterSave",
                )}
              </Button>
            </>
          )}
        </form>
      )}
    </PageSection>
  );
}

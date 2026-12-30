import { useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { LastDay, type ImportPreview, type PersonId } from "@school-os/contract";
import { Alert, AlertDescription, AlertTitle } from "@school-os/ui/components/alert";
import { Button } from "@school-os/ui/components/button";
import { Checkbox } from "@school-os/ui/components/checkbox";
import { Input } from "@school-os/ui/components/input";
import { PageSection } from "@school-os/ui/components/page";
import { useFormat } from "../format.ts";
import { useMarkImportLeavers } from "../hooks.ts";

export function MissingStudents({
  review,
  disabled,
}: {
  review: NonNullable<ImportPreview["rosterReview"]>;
  disabled: boolean;
}) {
  const id = useId();
  const { t } = useTranslation();
  const { gradeName, personName } = useFormat();
  const mark = useMarkImportLeavers();
  const [selected, setSelected] = useState<PersonId[]>([]);
  const [saved, setSaved] = useState<PersonId[]>([]);
  const [lastDay, setLastDay] = useState("");
  const [failed, setFailed] = useState(false);
  const status = useRef<HTMLOutputElement>(null);

  if (review.kind !== "missing")
    return (
      <Alert>
        <AlertTitle>{t(`import.roster.${review.kind}`)}</AlertTitle>
        <AlertDescription>{t(`import.roster.${review.kind}Help`)}</AlertDescription>
      </Alert>
    );

  const students = review.students.filter((student) => !saved.includes(student.id));
  const choices = students.filter((student) => selected.includes(student.id)).map((s) => s.id);
  const busy = disabled || mark.isPending;
  const validDate = LastDay.safeParse(lastDay);
  return (
    <PageSection
      title={t("import.rosterHeading", { count: review.students.length })}
      description={t("import.rosterHelp")}
    >
      {students.length > 0 && (
        <form
          className="flex flex-col items-start gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!validDate.success || !choices.length || busy) return;
            setFailed(false);
            mark.mutate(
              { students: choices, lastDay: validDate.data },
              {
                onSuccess: (confirmed) => {
                  setSaved((old) => [...old, ...confirmed]);
                  setSelected((old) => old.filter((studentId) => !confirmed.includes(studentId)));
                  setFailed(confirmed.length < choices.length);
                  // The button goes away with the last saved student.
                  if (confirmed.length === choices.length) status.current?.focus();
                },
                onError: () => setFailed(true),
              },
            );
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
                    disabled={busy}
                    onCheckedChange={(on) =>
                      setSelected((old) =>
                        on ? [...old, student.id] : old.filter((value) => value !== student.id),
                      )
                    }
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
                onChange={(event) => setLastDay(event.target.value)}
                disabled={busy}
                required
              />
              <p className="text-sm text-muted-foreground">{t("import.rosterLeavingEffect")}</p>
              <Button type="submit" variant="outline" disabled={busy || !validDate.success}>
                {t(mark.isPending ? "import.rosterSaving" : "import.rosterSave")}
              </Button>
            </>
          )}
        </form>
      )}
      {/* Always here, so a screen reader hears the result when it appears. */}
      <output ref={status} tabIndex={-1} className="outline-none">
        {saved.length > 0 && t("import.rosterSaved", { count: saved.length })}
      </output>
      {failed && <p role="alert">{t("import.rosterSaveFailed")}</p>}
    </PageSection>
  );
}

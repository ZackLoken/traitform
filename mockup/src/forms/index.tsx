/** The dialog of each command that asks something before it acts. */
import { ColumnForm, EvaluateForm, SweepForm } from "./judge";
import type { ComponentType } from "react";

import { useApp } from "../app/store";
import type { CommandName } from "../commands/registry";
import { AddAccession, AddCrop, AddOrchard, FindPlants, SubjectForm, TraitForm } from "./add";
import { Export } from "./Export";
import { Align, MatchOrchard, MatchPlants, Relink, ReplaceFile, SetCaptureDate, SetHeights, SetMapSystem, SetPlant, SetStatus, SetUnit, SetYearStart } from "./fix";
import { Import } from "./Import";
import { AutoAnnotate, CompleteForm } from "./label";
import { Changes, EditMethod, InstructionForm, MarkPlants, PlanCapture, RequestLabels, StepForm, SaveView } from "./plan";
import { Connect, NameInstitution, OpenFolder, Remove, Rename, ReportIssue, Restore, SignIn } from "./institution";

/** The dialog of each command that asks something before it acts. */
export const FORMS: Partial<Record<CommandName | "Edit instruction" | "Edit subject", ComponentType>> = {
  Import, Export, Complete: CompleteForm, "Add orchard": AddOrchard, "Add accession": AddAccession, "Add crop": AddCrop, "Add trait": TraitForm, "Edit trait": TraitForm, "Add subject": SubjectForm, "Edit subject": SubjectForm, "Propose plants": FindPlants,
  Relink, "Replace file": ReplaceFile, "Set capture date": SetCaptureDate, "Set unit": SetUnit, "Set coordinate system": SetMapSystem, "Set year start": SetYearStart, "Set heights": SetHeights, "Match orchard": MatchOrchard, "Match plants": MatchPlants, "Set plant": SetPlant, "Set status": SetStatus, Align,
  "Name institution": NameInstitution, Rename, Remove, Restore, Connect, "Sign in": SignIn, "Report problem": ReportIssue, "Open folder": OpenFolder,
  "Save view": SaveView, Keep: MarkPlants, Cross: MarkPlants, Drop: MarkPlants, "Plan capture": PlanCapture, "Edit method": EditMethod, "Edit step": StepForm, "Add step": StepForm, Return: StepForm, "Add instruction": InstructionForm, "Edit instruction": InstructionForm, "Show changes": Changes, "Request labels": RequestLabels, "Auto-label": AutoAnnotate, Evaluate: EvaluateForm, "New sweep": SweepForm, "Add column": ColumnForm,
};

/** The dialog that is open, where one is. */
export function Asked() {
  const ask = useApp((s) => s.here.ask);
  const One = ask ? FORMS[ask as CommandName] : undefined;
  return One ? <One key={ask} /> : null;
}

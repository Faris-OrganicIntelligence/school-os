// How every ArkType Type in the repository treats data. Import this file first, before "arktype",
// in each file that creates a Type: ArkType reads it once and refuses a later change.
import { configure } from "arktype/config";

configure({
  // Undeclared keys are dropped, so a reply never carries a field the contract doesn't name. A plain
  // object is copied first; an Error can't be, so a Type that reads one sets `"+": "ignore"`.
  onUndeclaredKey: "delete",
  // An optional key may also hold `undefined`, as JSON and React state do.
  exactOptionalPropertyTypes: false,
});

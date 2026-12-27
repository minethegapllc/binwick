// A quantity you can type over. Nothing changes until Enter or leaving the box;
// onChange gets a whole number above zero, anything else puts the old value back.
import { useState } from "react";

export function QtyInput({ value, label, onChange, onInvalid }) {
  const [draft, setDraft] = useState(null); // text while typing, otherwise null
  const finish = () => {
    if (draft === null) return;
    setDraft(null);
    if (!/^\s*0*[1-9]\d*\s*$/.test(draft)) onInvalid("Quantity must be a whole number above zero");
    else if (Number(draft) !== value) onChange(Number(draft));
  };
  return (
    <input
      value={draft ?? value}
      aria-label={label}
      inputMode="numeric"
      onFocus={(e) => e.currentTarget.select()}
      onClick={(e) => { if (draft === null) e.currentTarget.select(); }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={finish}
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); } }}
    />
  );
}

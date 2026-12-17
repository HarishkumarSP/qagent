import { useState } from "react";
import { X } from "lucide-react";
import { Input } from "@/components/ui/input";

/** Type a value and press Enter (or comma) to add it as a chip. */
export function ChipsInput({ id, value, onChange, placeholder }: { id: string; value: string[]; onChange: (v: string[]) => void; placeholder?: string }) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const v = draft.trim().replace(/,$/, "");
    if (v && !value.includes(v)) onChange([...value, v]);
    setDraft("");
  };
  return (
    <div className="space-y-2">
      <Input
        id={id}
        value={draft}
        placeholder={placeholder}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={add}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            add();
          } else if (e.key === "Backspace" && !draft && value.length) onChange(value.slice(0, -1));
        }}
      />
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label="Added values">
          {value.map((v) => (
            <li key={v} className="flex items-center gap-1 rounded-md border border-border bg-muted px-2 py-0.5 font-mono text-xs">
              {v}
              <button type="button" aria-label={`Remove ${v}`} className="text-muted-foreground hover:text-foreground" onClick={() => onChange(value.filter((x) => x !== v))}>
                <X className="size-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

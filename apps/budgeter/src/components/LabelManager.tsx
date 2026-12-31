"use client";

import { useState } from "react";
import { Pencil, Plus, Trash2, X } from "lucide-react";
import { Button } from "@mono/components";
import { BudgetIcon, LABEL_COLOR_TOKENS } from "@/lib/icons";
import type { CreateLabelInput } from "@/hooks/useBudgeter";
import type {
  BudgeterLabelColor,
  BudgeterLabelKind,
  BudgeterLabelRecord,
} from "@/lib/types";
import { IconPicker } from "./IconPicker";

export interface LabelManagerProps {
  labels: BudgeterLabelRecord[];
  onCreate: (input: CreateLabelInput) => Promise<unknown>;
  onUpdate: (id: string, input: Partial<CreateLabelInput>) => Promise<unknown>;
  onDelete: (id: string) => Promise<unknown>;
}

export function LabelManager({ labels, onCreate, onUpdate, onDelete }: LabelManagerProps) {
  const [editing, setEditing] = useState<BudgeterLabelRecord | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState("");
  const [icon, setIcon] = useState("Tag");
  const [color, setColor] = useState<BudgeterLabelColor>("violet");
  const [kind, setKind] = useState<BudgeterLabelKind>("both");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openCreate = () => {
    setEditing(null);
    setName("");
    setIcon("Tag");
    setColor("violet");
    setKind("both");
    setError(null);
    setFormOpen(true);
  };

  const openEdit = (lbl: BudgeterLabelRecord) => {
    setEditing(lbl);
    setName(lbl.name);
    setIcon(lbl.icon);
    setColor(lbl.color);
    setKind(lbl.kind);
    setError(null);
    setFormOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError("Label name is required.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (editing) {
        await onUpdate(editing.id, { name: name.trim(), icon, color, kind });
      } else {
        await onCreate({ name: name.trim(), icon, color, kind });
      }
      setFormOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save label");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="bdg-section">
      <div className="bdg-section-head">
        <div>
          <h2 className="bdg-section-title">Custom Labels & Lucide Icons ({labels.length})</h2>
          <p className="bdg-section-sub">
            Pair imported Lucide icons with reusable tags to organize transactions and reports.
          </p>
        </div>
        <Button size="sm" variant="primary" onClick={openCreate}>
          <Plus size={14} /> New Label
        </Button>
      </div>

      <div className="bdg-label-grid">
        {labels.map((lbl) => {
          const tok = LABEL_COLOR_TOKENS[lbl.color];
          return (
            <div key={lbl.id} className="bdg-label-card">
              <div className="bdg-item-meta">
                <span className="bdg-icon-badge" style={{ background: tok.softBg, color: tok.cssVar }}>
                  <BudgetIcon name={lbl.icon} size={15} />
                </span>
                <div className="bdg-item-text">
                  <span className="bdg-item-title">{lbl.name}</span>
                  <span className="bdg-item-sub">{lbl.icon} • {lbl.kind}</span>
                </div>
              </div>
              <div style={{ display: "inline-flex", gap: "0.2rem" }}>
                <Button size="sm" variant="ghost" aria-label={`Edit label ${lbl.name}`} onClick={() => openEdit(lbl)}>
                  <Pencil size={13} />
                </Button>
                <Button size="sm" variant="ghost" aria-label={`Delete label ${lbl.name}`} onClick={() => void onDelete(lbl.id)}>
                  <Trash2 size={13} />
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      {formOpen ? (
        <div className="bdg-modal-backdrop" role="dialog" aria-modal="true" aria-label="Manage label">
          <form className="bdg-modal-panel" onSubmit={(e) => void handleSubmit(e)}>
            <div className="bdg-modal-head">
              <h2 className="bdg-modal-title">{editing ? "Edit Label" : "Create Label"}</h2>
              <Button type="button" size="sm" variant="ghost" onClick={() => setFormOpen(false)} aria-label="Close">
                <X size={16} />
              </Button>
            </div>

            <div className="bdg-form-grid">
              <div className="bdg-field">
                <label className="bdg-field-label" htmlFor="bdg-label-name">Name</label>
                <input
                  id="bdg-label-name"
                  type="text"
                  className="bdg-input"
                  placeholder="e.g. Cloud Hosting"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>

              <div className="bdg-field">
                <label className="bdg-field-label" htmlFor="bdg-label-kind">Applies To</label>
                <select
                  id="bdg-label-kind"
                  className="bdg-select"
                  value={kind}
                  onChange={(e) => setKind(e.target.value as BudgeterLabelKind)}
                >
                  <option value="both">Both</option>
                  <option value="expense">Expenses only</option>
                  <option value="income">Income only</option>
                </select>
              </div>

              <div className="bdg-field bdg-form-span-2">
                <span className="bdg-field-label">Icon & Color</span>
                <IconPicker value={icon} onChange={setIcon} color={color} onColorChange={setColor} />
              </div>
            </div>

            {error ? <p className="bdg-negative" style={{ margin: 0, fontSize: "0.82rem" }}>{error}</p> : null}

            <div className="bdg-modal-foot">
              <Button type="button" variant="secondary" onClick={() => setFormOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" disabled={saving}>
                {saving ? "Saving..." : editing ? "Save Label" : "Create Label"}
              </Button>
            </div>
          </form>
        </div>
      ) : null}
    </section>
  );
}

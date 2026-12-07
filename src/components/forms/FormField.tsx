"use client";

import React, { useId } from "react";

export interface FormFieldProps {
  label: string;
  required?: boolean;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}

type ControlProps = {
  children?: React.ReactNode;
  "aria-labelledby"?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean;
};

function labelControls(node: React.ReactNode, labelId: string, descriptionId?: string, invalid = false): React.ReactNode {
  return React.Children.map(node, (child) => {
    if (!React.isValidElement<ControlProps>(child)) return child;
    if (typeof child.type === "string" && ["input", "select", "textarea"].includes(child.type)) {
      return React.cloneElement(child, {
        "aria-labelledby": child.props["aria-labelledby"] ?? labelId,
        "aria-describedby": child.props["aria-describedby"] ?? descriptionId,
        "aria-invalid": invalid || undefined,
      });
    }
    if (child.props.children) {
      return React.cloneElement(child, {
        children: labelControls(child.props.children, labelId, descriptionId, invalid),
      });
    }
    return child;
  });
}

/** 五大表單共用欄位：把可見標籤和實際輸入控制建立無障礙關聯。 */
export function FormField({ label, required, error, hint, children }: FormFieldProps) {
  const baseId = useId();
  const labelId = `${baseId}-label`;
  const descriptionId = error || hint ? `${baseId}-description` : undefined;

  return (
    <div className="space-y-1.5">
      <span id={labelId} className="block text-xs font-semibold text-ink-muted">
        {label}{required && <span className="ml-1 text-danger">*</span>}
      </span>
      {labelControls(children, labelId, descriptionId, Boolean(error))}
      {hint && !error && <p id={descriptionId} className="text-xs text-ink-faint">{hint}</p>}
      {error && <p id={descriptionId} role="alert" className="flex items-center gap-1 text-xs text-danger">{error}</p>}
    </div>
  );
}

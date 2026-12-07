import { Fragment, useId, type ReactNode } from "react";

import { ArchiveBrandMark } from "./ArchiveBrandMark";

export function ArchiveFilter({
  children,
  label,
  options,
  value,
  onChange,
}: {
  children?: ReactNode;
  label: string;
  options: readonly (readonly [string, string, string])[];
  value: string;
  onChange: (value: string) => void;
}) {
  const name = useId();
  return (
    <fieldset className="archiveFilter">
      <legend>{label}</legend>
      <div className="archiveFilterOptions">
        {options.map(([id, text, icon]) => (
          <Fragment key={id}>
            <label>
              <input type="radio" name={name} value={id} checked={value === id} onChange={() => onChange(id)} />
              {icon === "GitHub" ? (
                <ArchiveBrandMark brand={icon} />
              ) : (
                <svg className="archiveFilterGlyph" viewBox="0 0 20 20" aria-hidden="true">
                  <path d={icon} />
                </svg>
              )}
              <span>{text}</span>

              <svg className="archiveFilterTick" viewBox="0 0 16 16" aria-hidden="true">
                <path d="m3 8 3.3 3.3L13 4.7" />
              </svg>
            </label>
            {id === value && children}
          </Fragment>
        ))}
      </div>
    </fieldset>
  );
}

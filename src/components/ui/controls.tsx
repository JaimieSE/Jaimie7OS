import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from 'react';

/** Rounded-rectangle push button. `isDefault` draws the thick outline that Return activates. */
export function Button({ isDefault, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { isDefault?: boolean }) {
  return <button type="button" className={`s7-button ${isDefault ? 's7-button--default' : ''} ${className}`} {...rest} />;
}

type ChoiceProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { label: ReactNode };

export function Checkbox({ label, ...rest }: ChoiceProps) {
  return (
    <label className="s7-choice">
      <input type="checkbox" className="s7-checkbox" {...rest} />
      <span>{label}</span>
    </label>
  );
}

export function Radio({ label, ...rest }: ChoiceProps) {
  return (
    <label className="s7-choice">
      <input type="radio" className="s7-radio" {...rest} />
      <span>{label}</span>
    </label>
  );
}

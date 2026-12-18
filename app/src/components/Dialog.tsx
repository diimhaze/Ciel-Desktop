import { useEffect, useId, useRef, type ButtonHTMLAttributes, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { isVisibleFocusable } from './focus';

/**
 * The app's popup: a scrim, a 14px card that fades in with a slight zoom, a
 * title, its content and a row of buttons on the right. ConfirmDialog (the
 * Automix warning, removing an addon) is one; so is anything that asks for
 * input (adding an addon). Rendered into <body>, so it can sit anywhere.
 *
 * Escape and a click on the scrim call [onClose]. Given [onSubmit], the card
 * is a form: Enter in a field submits it, and the primary button should be
 * `type="submit"`.
 */
export interface DialogProps {
  title: string;
  /** The text under the title, describing what the dialog is for. */
  description?: ReactNode;
  children?: ReactNode;
  /** The buttons, in reading order: Cancel first, the action last. */
  actions: ReactNode;
  onClose: () => void;
  onSubmit?: () => void;
  /** alertdialog for a question that interrupts; dialog for a task. */
  role?: 'dialog' | 'alertdialog';
}

export function Dialog({ title, description, children, actions, onClose, onSubmit, role = 'dialog' }: DialogProps) {
  const id = useId();
  const cardRef = useRef<HTMLElement | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const card = cardRef.current;
    card?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (!card || [...document.querySelectorAll('[data-ciel-dialog]')].at(-1) !== card) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        closeRef.current();
      } else if (e.key === 'Tab') {
        const controls = [...card.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
        )].filter(isVisibleFocusable);
        const first = controls[0];
        const last = controls.at(-1);
        if (!first || !last) {
          e.preventDefault();
          card.focus();
        } else if (e.shiftKey && (document.activeElement === first || document.activeElement === card)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  const card = 'ciel-dialog flex max-h-[calc(100dvh-32px)] w-[min(420px,calc(100vw-32px))] animate-zoom flex-col gap-4 overflow-y-auto overscroll-contain rounded-[20px] bg-page p-6 shadow-glass [&>*]:shrink-0';
  const body = (
    <>
      <h2 id={`${id}-title`} className="type-title-2-emphasized">
        {title}
      </h2>
      {description && (
        <div id={`${id}-body`} className="flex flex-col gap-2 type-body text-secondary">
          {description}
        </div>
      )}
      {children}
      <div className="mt-1 flex justify-end gap-2">{actions}</div>
    </>
  );
  const labelling = {
    role,
    'data-ciel-dialog': '',
    tabIndex: -1,
    ref: (el: HTMLElement | null) => { cardRef.current = el; },
    'aria-modal': true,
    'aria-labelledby': `${id}-title`,
    'aria-describedby': description ? `${id}-body` : undefined,
  } as const;

  return createPortal(
    <div
      className="fixed inset-0 z-(--z-modal) grid animate-fade place-items-center bg-scrim"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      {onSubmit ? (
        <form
          className={card}
          {...labelling}
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            onSubmit();
          }}
        >
          {body}
        </form>
      ) : (
        <div className={card} {...labelling}>
          {body}
        </div>
      )}
    </div>,
    document.body,
  );
}

const BUTTON_TONES = {
  primary: 'bg-key text-white hover:opacity-90',
  secondary: 'bg-quinary text-primary hover:bg-quaternary',
  destructive: 'bg-destructive text-white hover:opacity-90',
} as const;

/** A dialog's button: Cancel is `secondary`, the action `primary` (or `destructive`). */
export function DialogButton({
  tone = 'secondary',
  className = '',
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: keyof typeof BUTTON_TONES }) {
  return (
    <button
      type={type}
      className={`rounded-[14px] px-3.5 py-1.5 type-callout-emphasized disabled:opacity-45 disabled:hover:opacity-45 ${BUTTON_TONES[tone]} ${className}`}
      {...props}
    />
  );
}

/** A text field inside a dialog: full width, the settings fields' look. */
export const dialogField =
  'w-full rounded-[10px] border-0 bg-quinary px-3 py-[9px] type-body text-primary shadow-[inset_0_1px_2px_rgb(0_0_0/0.12)] outline-none placeholder:text-tertiary focus-visible:ring-2 focus-visible:ring-key/60';

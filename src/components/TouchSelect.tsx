import React, {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { IconCheck, IconChevronDown } from '@tabler/icons-react';

export interface TouchSelectOption<T extends string = string> {
  value: T;
  label: string;
  /** Optional semantic icon rendered on the left of the option label (and trigger) */
  icon?: React.ReactNode;
  /** Optional small color indicator dot for semantic options (e.g. note types) */
  dotColor?: string;
}

export interface TouchSelectProps<T extends string = string> {
  options: Array<TouchSelectOption<T>>;
  value: T;
  onChange: (value: T) => void;
  ariaLabel?: string;
  id?: string;
  align?: 'left' | 'right';
  menuMinWidth?: number;
  /** Optional prefix rendered inside the trigger before the active label */
  triggerPrefix?: React.ReactNode;
  /** Custom trigger classes (e.g. rounded-full badge style vs rounded-xl tonal style) */
  triggerClassName?: string;
  /** Optional wrapper classes */
  className?: string;
  /** Prevent focus theft on mousedown when nested inside editor popovers */
  preventFocusSteal?: boolean;
}

interface MenuPosition {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  placement: 'bottom' | 'top';
}

export function TouchSelect<T extends string = string>({
  options,
  value,
  onChange,
  ariaLabel,
  id,
  align = 'left',
  menuMinWidth = 200,
  triggerPrefix,
  triggerClassName,
  className = '',
  preventFocusSteal = false,
}: TouchSelectProps<T>) {
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIdx, setHighlightedIdx] = useState<number>(() =>
    Math.max(
      0,
      options.findIndex((o) => o.value === value)
    )
  );
  const [menuPos, setMenuPos] = useState<MenuPosition | null>(null);

  const generatedId = useId();
  const listboxId = `${id ?? generatedId}-listbox`;
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const selectedOption =
    options.find((o) => o.value === value) ?? options[0];

  const computePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;

    const rect = trigger.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const edgePadding = 12;
    const gap = 6;
    const width = Math.min(
      Math.max(rect.width, menuMinWidth),
      viewportW - edgePadding * 2
    );

    const estimatedMenuHeight = Math.min(
      320,
      options.length * 52 + Math.max(0, options.length - 1) * 4 + 14
    );
    const spaceBelow = viewportH - rect.bottom - edgePadding;
    const spaceAbove = rect.top - edgePadding;
    const shouldFlipUp = spaceBelow < estimatedMenuHeight && spaceAbove > spaceBelow;

    const preferredLeft = align === 'right' ? rect.right - width : rect.left;
    const clampedLeft = Math.max(
      edgePadding,
      Math.min(preferredLeft, viewportW - width - edgePadding)
    );

    if (shouldFlipUp) {
      setMenuPos({
        bottom: viewportH - rect.top + gap,
        left: clampedLeft,
        width,
        placement: 'top',
      });
    } else {
      setMenuPos({
        top: rect.bottom + gap,
        left: clampedLeft,
        width,
        placement: 'bottom',
      });
    }
  }, [align, menuMinWidth, options.length]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    computePosition();
  }, [isOpen, computePosition]);

  // Keep menu anchored on viewport resize/scroll; dismiss on outside tap or Escape
  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setIsOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setIsOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        setHighlightedIdx((prev) => (prev + 1) % options.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        setHighlightedIdx((prev) => (prev - 1 + options.length) % options.length);
      } else if (e.key === 'Home') {
        e.preventDefault();
        e.stopPropagation();
        setHighlightedIdx(0);
      } else if (e.key === 'End') {
        e.preventDefault();
        e.stopPropagation();
        setHighlightedIdx(options.length - 1);
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        const opt = options[highlightedIdx];
        if (opt) {
          onChange(opt.value);
        }
        setIsOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === 'Tab') {
        setIsOpen(false);
      }
    };

    const handleReposition = () => computePosition();

    document.addEventListener('pointerdown', handlePointerDown, true);
    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown, true);
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [isOpen, highlightedIdx, options, onChange, computePosition]);

  const openMenu = () => {
    const activeIdx = Math.max(
      0,
      options.findIndex((o) => o.value === value)
    );
    setHighlightedIdx(activeIdx);
    setIsOpen(true);
  };

  const handleToggle = () => {
    if (isOpen) {
      setIsOpen(false);
    } else {
      openMenu();
    }
  };

  const handleTriggerKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (isOpen) return;
    if (
      e.key === 'ArrowDown' ||
      e.key === 'ArrowUp' ||
      e.key === 'Enter' ||
      e.key === ' '
    ) {
      e.preventDefault();
      openMenu();
    }
  };

  const handleSelectOption = (nextVal: T) => {
    onChange(nextVal);
    setIsOpen(false);
    if (!preventFocusSteal) {
      triggerRef.current?.focus();
    }
  };

  const defaultTriggerClasses =
    'inline-flex items-center justify-between gap-2.5 min-h-[44px] pl-4 pr-3 rounded-xl text-sm font-medium bg-[var(--surface)] border border-[var(--border)] text-[var(--text-primary)] hover:bg-[var(--surface-muted)]/60 transition-colors cursor-pointer whitespace-nowrap focus:outline-none focus:ring-2 focus:ring-[var(--text-primary)]/15';

  const menuPortal =
    isOpen && menuPos && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel}
            data-touch-select-menu="true"
            onWheel={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onTouchMove={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            onPointerMove={(e) => e.stopPropagation()}
            style={{
              position: 'fixed',
              top: menuPos.top,
              bottom: menuPos.bottom,
              left: menuPos.left,
              width: menuPos.width,
            }}
            className="z-[70] rounded-2xl bg-[var(--surface)] border border-[var(--border)] shadow-[0_16px_40px_-10px_rgba(0,0,0,0.18)] p-1.5 max-h-80 overflow-y-auto overscroll-contain paper-scroll no-print"
          >
            <div className="space-y-1">
              {options.map((opt, idx) => {
                const isSelected = opt.value === value;
                const isHighlighted = idx === highlightedIdx;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setHighlightedIdx(idx)}
                    onMouseDown={(e) => {
                      if (preventFocusSteal) e.preventDefault();
                    }}
                    onClick={() => handleSelectOption(opt.value)}
                    className={`w-full min-h-[48px] px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left text-sm font-medium transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[var(--surface-muted)] text-[var(--text-primary)]'
                        : isHighlighted
                        ? 'bg-[var(--surface-muted)]/60 text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--surface-muted)]/55 hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      {opt.icon ? (
                        opt.icon
                      ) : opt.dotColor ? (
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: opt.dotColor }}
                          aria-hidden="true"
                        />
                      ) : null}
                      <span className="truncate">{opt.label}</span>
                    </span>

                    {isSelected && (
                      <IconCheck
                        className="w-4 h-4 text-[var(--text-primary)] shrink-0"
                        stroke={1.75}
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className={`relative inline-flex ${className}`}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listboxId : undefined}
        aria-label={ariaLabel}
        onMouseDown={(e) => {
          if (preventFocusSteal) e.preventDefault();
        }}
        onClick={handleToggle}
        onKeyDown={handleTriggerKeyDown}
        className={triggerClassName ?? defaultTriggerClasses}
      >
        <span className="inline-flex items-center gap-2 min-w-0">
          {triggerPrefix !== undefined ? triggerPrefix : selectedOption?.icon}
          <span className="truncate">{selectedOption?.label ?? ''}</span>
        </span>
        <IconChevronDown
          className={`w-4 h-4 shrink-0 opacity-70 transition-transform duration-150 ${
            isOpen ? 'rotate-180' : ''
          }`}
          stroke={1.75}
          aria-hidden="true"
        />
      </button>

      {menuPortal}
    </div>
  );
}

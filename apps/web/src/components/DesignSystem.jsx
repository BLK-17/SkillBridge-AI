import { cloneElement, isValidElement, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
    AlertCircle,
    AlertTriangle,
    ArrowDown,
    ArrowUp,
    ArrowUpDown,
    CheckCircle2,
    Inbox,
    Info,
    Loader2,
    X
} from 'lucide-react';

function getTabKey(item, index) {
    if (!item || typeof item !== 'object') {
        return String(index);
    }
    return String(item.key ?? item.id ?? item.value ?? index);
}

function getTabLabel(item) {
    if (!item || typeof item !== 'object') {
        return '';
    }
    return item.label ?? item.title ?? '';
}

function renderIconNode(IconProp, size = 18, className = '') {
    if (!IconProp) {
        return null;
    }
    if (isValidElement(IconProp)) {
        return IconProp;
    }
    const IconComp = IconProp;
    return <IconComp size={size} strokeWidth={2} className={className} aria-hidden="true" />;
}

function compareSortValues(aValue, bValue) {
    if (aValue === bValue) {
        return 0;
    }
    if (aValue === null || aValue === undefined || aValue === '') {
        return 1;
    }
    if (bValue === null || bValue === undefined || bValue === '') {
        return -1;
    }
    if (typeof aValue === 'number' && typeof bValue === 'number') {
        return aValue - bValue;
    }
    if (typeof aValue === 'boolean' && typeof bValue === 'boolean') {
        return Number(aValue) - Number(bValue);
    }
    const aNum = Number(aValue);
    const bNum = Number(bValue);
    if (!Number.isNaN(aNum) && !Number.isNaN(bNum) && String(aValue).trim() !== '' && String(bValue).trim() !== '') {
        return aNum - bNum;
    }
    return String(aValue).localeCompare(String(bValue), undefined, { numeric: true, sensitivity: 'base' });
}

export function GlassPanel({
    children,
    variant = 'default',
    padding = 'md',
    hover = false,
    as: Component = 'section',
    className = '',
    ...props
}) {
    const variantClasses = {
        default: 'glass-card',
        elevated: 'glass-panel',
        subtle: 'bg-paper/80 backdrop-blur-md border border-border rounded-card shadow-xs',
        teal: 'bg-tealLight/65 backdrop-blur-md border border-teal/20 rounded-card shadow-xs'
    };

    const paddingClasses = {
        none: '',
        sm: 'p-4',
        md: 'p-5 sm:p-6',
        lg: 'p-6 sm:p-8'
    };

    const hoverClass = hover ? 'hover:-translate-y-0.5 hover:shadow-md' : '';

    return (
        <Component
            className={`${variantClasses[variant] || variantClasses.default} ${paddingClasses[padding] ?? paddingClasses.md} ${hoverClass} ${className}`.trim()}
            {...props}
        >
            {children}
        </Component>
    );
}

export function Tabs({
    items,
    tabs,
    activeKey,
    value,
    defaultKey,
    onChange,
    ariaLabel = 'Workspace sections',
    variant = 'pills',
    className = ''
}) {
    const resolvedItems = useMemo(() => (Array.isArray(items) ? items : Array.isArray(tabs) ? tabs : []), [items, tabs]);
    const baseId = useId();
    const firstEnabledItem = resolvedItems.find((item) => !item?.disabled);
    const fallbackKey = firstEnabledItem ? getTabKey(firstEnabledItem, 0) : '';

    const [internalKey, setInternalKey] = useState(() => String(defaultKey ?? fallbackKey));

    const controlledValue = activeKey !== undefined ? activeKey : value;
    const currentKey = controlledValue !== undefined ? String(controlledValue) : internalKey;

    const tabRefs = useRef([]);

    const handleSelect = (nextKey) => {
        if (controlledValue === undefined) {
            setInternalKey(nextKey);
        }
        onChange?.(nextKey);
    };

    const handleKeyDown = (event, index) => {
        if (!resolvedItems.length) {
            return;
        }
        const enabledIndices = resolvedItems
            .map((item, idx) => (item?.disabled ? -1 : idx))
            .filter((idx) => idx !== -1);

        if (!enabledIndices.length) {
            return;
        }

        const currentPos = enabledIndices.indexOf(index);
        let nextIndex = null;

        if (event.key === 'ArrowRight') {
            const nextPos = currentPos === -1 ? 0 : (currentPos + 1) % enabledIndices.length;
            nextIndex = enabledIndices[nextPos];
        } else if (event.key === 'ArrowLeft') {
            const prevPos = currentPos === -1 ? 0 : (currentPos - 1 + enabledIndices.length) % enabledIndices.length;
            nextIndex = enabledIndices[prevPos];
        } else if (event.key === 'Home') {
            nextIndex = enabledIndices[0];
        } else if (event.key === 'End') {
            nextIndex = enabledIndices[enabledIndices.length - 1];
        }

        if (nextIndex !== null) {
            event.preventDefault();
            const targetItem = resolvedItems[nextIndex];
            const targetKey = getTabKey(targetItem, nextIndex);
            handleSelect(targetKey);
            tabRefs.current[nextIndex]?.focus();
        }
    };

    const activeItem = resolvedItems.find((item, idx) => getTabKey(item, idx) === currentKey) || resolvedItems[0];
    const activeIndex = activeItem ? resolvedItems.indexOf(activeItem) : -1;

    const containerClass =
        variant === 'underline'
            ? 'flex flex-wrap items-center gap-1 border-b border-border'
            : 'inline-flex flex-wrap items-center gap-1.5 rounded-btn border border-border bg-white/80 p-1.5 backdrop-blur-md';

    return (
        <div className={className}>
            <div role="tablist" aria-label={ariaLabel} className={containerClass}>
                {resolvedItems.map((item, index) => {
                    const itemKey = getTabKey(item, index);
                    const isActive = itemKey === currentKey;
                    const tabId = `${baseId}-tab-${itemKey}`;
                    const panelId = `${baseId}-panel-${itemKey}`;
                    const isDisabled = Boolean(item?.disabled);

                    const activeStyle =
                        variant === 'underline'
                            ? 'border-b-2 border-teal text-tealDark font-semibold -mb-px'
                            : 'bg-teal text-white shadow-sm font-semibold';

                    const inactiveStyle =
                        variant === 'underline'
                            ? 'border-b-2 border-transparent text-muted hover:text-ink font-medium -mb-px'
                            : 'text-ink-soft hover:bg-tealLight/65 hover:text-tealDark font-medium';

                    return (
                        <button
                            key={itemKey}
                            ref={(el) => {
                                tabRefs.current[index] = el;
                            }}
                            id={tabId}
                            type="button"
                            role="tab"
                            aria-selected={isActive}
                            aria-controls={panelId}
                            tabIndex={isActive ? 0 : -1}
                            disabled={isDisabled}
                            onClick={() => !isDisabled && handleSelect(itemKey)}
                            onKeyDown={(event) => handleKeyDown(event, index)}
                            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-body-sm transition-all disabled:cursor-not-allowed disabled:opacity-45 ${
                                isActive ? activeStyle : inactiveStyle
                            }`}
                        >
                            {item?.icon && renderIconNode(item.icon, 15)}
                            <span>{getTabLabel(item)}</span>
                            {(item?.badge !== undefined || item?.count !== undefined) && (
                                <span
                                    className={`mono inline-flex items-center justify-center rounded-full px-1.5 py-0.5 text-caption font-semibold ${
                                        isActive && variant !== 'underline'
                                            ? 'bg-white/20 text-white'
                                            : 'bg-tealLight text-tealDark'
                                    }`}
                                >
                                    {item.badge ?? item.count}
                                </span>
                            )}
                        </button>
                    );
                })}
            </div>

            {activeItem && activeItem.content !== undefined && (
                <div
                    role="tabpanel"
                    id={`${baseId}-panel-${getTabKey(activeItem, activeIndex)}`}
                    aria-labelledby={`${baseId}-tab-${getTabKey(activeItem, activeIndex)}`}
                    className="mt-4 focus:outline-none"
                >
                    {activeItem.content}
                </div>
            )}
        </div>
    );
}

export function Modal({
    open,
    isOpen,
    onClose,
    title,
    description,
    eyebrow,
    size = 'md',
    closeOnBackdrop = true,
    closeLabel = 'Close dialog',
    footer,
    children,
    className = ''
}) {
    const visible = Boolean(open ?? isOpen);
    const titleId = useId();
    const descId = useId();
    const closeButtonRef = useRef(null);
    const onCloseRef = useRef(onClose);

    useEffect(() => {
        onCloseRef.current = onClose;
    }, [onClose]);

    useEffect(() => {
        if (!visible || typeof document === 'undefined') {
            return undefined;
        }
        const previousFocused = document.activeElement;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        const handleKeyDown = (event) => {
            if (event.key === 'Escape') {
                onCloseRef.current?.();
            }
        };

        document.addEventListener('keydown', handleKeyDown);
        const frame =
            typeof requestAnimationFrame === 'function'
                ? requestAnimationFrame(() => {
                      closeButtonRef.current?.focus();
                  })
                : null;

        return () => {
            if (frame !== null && typeof cancelAnimationFrame === 'function') {
                cancelAnimationFrame(frame);
            }
            document.body.style.overflow = previousOverflow;
            document.removeEventListener('keydown', handleKeyDown);
            if (previousFocused && typeof previousFocused.focus === 'function') {
                previousFocused.focus();
            }
        };
    }, [visible]);

    if (!visible) {
        return null;
    }

    const sizeClasses = {
        sm: 'max-w-md',
        md: 'max-w-xl',
        lg: 'max-w-3xl',
        xl: 'max-w-5xl'
    };

    const handleBackdropMouseDown = (event) => {
        if (closeOnBackdrop && event.target === event.currentTarget) {
            onClose?.();
        }
    };

    return (
        <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-ink/40 p-4 backdrop-blur-sm"
            onMouseDown={handleBackdropMouseDown}
        >
            <div
                role="dialog"
                aria-modal="true"
                aria-labelledby={title ? titleId : undefined}
                aria-describedby={description ? descId : undefined}
                className={`glass-panel sb-fade-up relative flex max-h-[90vh] w-full flex-col overflow-hidden bg-white/95 ${
                    sizeClasses[size] || sizeClasses.md
                } ${className}`.trim()}
            >
                <div className="flex items-start justify-between gap-4 border-b border-borderSoft px-6 py-4">
                    <div className="min-w-0">
                        {eyebrow && (
                            <p className="workspace-eyebrow mb-1">{eyebrow}</p>
                        )}
                        {title && (
                            <h2 id={titleId} className="display text-display-md font-semibold text-ink">
                                {title}
                            </h2>
                        )}
                        {description && (
                            <p id={descId} className="mt-1 text-body-sm text-muted">
                                {description}
                            </p>
                        )}
                    </div>
                    <button
                        ref={closeButtonRef}
                        type="button"
                        onClick={() => onClose?.()}
                        aria-label={closeLabel}
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-white/80 text-muted transition-colors hover:border-teal hover:bg-tealLight hover:text-tealDark"
                    >
                        <X size={18} aria-hidden="true" />
                    </button>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
                    {children}
                </div>

                {footer && (
                    <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-borderSoft bg-paper/70 px-6 py-4">
                        {footer}
                    </div>
                )}
            </div>
        </div>
    );
}

export function Drawer({
    open,
    isOpen,
    onClose,
    title,
    description,
    eyebrow,
    side = 'right',
    size = 'md',
    closeOnBackdrop = true,
    closeLabel = 'Close panel',
    footer,
    children,
    className = ''
}) {
    const visible = Boolean(open ?? isOpen);
    const titleId = useId();
    const descId = useId();
    const closeButtonRef = useRef(null);
    const onCloseRef = useRef(onClose);

    useEffect(() => {
        onCloseRef.current = onClose;
    }, [onClose]);

    useEffect(() => {
        if (!visible || typeof document === 'undefined') {
            return undefined;
        }
        const previousFocused = document.activeElement;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        const handleKeyDown = (event) => {
            if (event.key === 'Escape') {
                onCloseRef.current?.();
            }
        };

        document.addEventListener('keydown', handleKeyDown);
        const frame =
            typeof requestAnimationFrame === 'function'
                ? requestAnimationFrame(() => {
                      closeButtonRef.current?.focus();
                  })
                : null;

        return () => {
            if (frame !== null && typeof cancelAnimationFrame === 'function') {
                cancelAnimationFrame(frame);
            }
            document.body.style.overflow = previousOverflow;
            document.removeEventListener('keydown', handleKeyDown);
            if (previousFocused && typeof previousFocused.focus === 'function') {
                previousFocused.focus();
            }
        };
    }, [visible]);

    if (!visible) {
        return null;
    }

    const sizeClasses = {
        sm: 'max-w-sm',
        md: 'max-w-md',
        lg: 'max-w-2xl'
    };

    const alignClass = side === 'left' ? 'justify-start' : 'justify-end';
    const borderClass = side === 'left' ? 'border-r' : 'border-l';

    return (
        <div
            className={`fixed inset-0 z-[60] flex ${alignClass} bg-ink/35 backdrop-blur-sm`}
            onMouseDown={(event) => {
                if (closeOnBackdrop && event.target === event.currentTarget) {
                    onClose?.();
                }
            }}
        >
            <aside
                role="dialog"
                aria-modal="true"
                aria-labelledby={title ? titleId : undefined}
                aria-describedby={description ? descId : undefined}
                className={`flex h-full w-full flex-col ${borderClass} border-border bg-white/95 shadow-xl backdrop-blur-md ${
                    sizeClasses[size] || sizeClasses.md
                } ${className}`.trim()}
            >
                <div className="flex items-start justify-between gap-4 border-b border-borderSoft px-6 py-4">
                    <div className="min-w-0">
                        {eyebrow && <p className="workspace-eyebrow mb-1">{eyebrow}</p>}
                        {title && (
                            <h2 id={titleId} className="display text-display-md font-semibold text-ink">
                                {title}
                            </h2>
                        )}
                        {description && (
                            <p id={descId} className="mt-1 text-body-sm text-muted">
                                {description}
                            </p>
                        )}
                    </div>
                    <button
                        ref={closeButtonRef}
                        type="button"
                        onClick={() => onClose?.()}
                        aria-label={closeLabel}
                        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-white/80 text-muted transition-colors hover:border-teal hover:bg-tealLight hover:text-tealDark"
                    >
                        <X size={18} aria-hidden="true" />
                    </button>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
                    {children}
                </div>

                {footer && (
                    <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-borderSoft bg-paper/75 px-6 py-4">
                        {footer}
                    </div>
                )}
            </aside>
        </div>
    );
}

export function EmptyState({
    icon: Icon = Inbox,
    title = 'Nothing here yet',
    description,
    action,
    secondaryAction,
    compact = false,
    className = ''
}) {
    const renderAction = (item, variant) => {
        if (!item) {
            return null;
        }
        if (isValidElement(item)) {
            return item;
        }
        if (typeof item === 'object' && item.label) {
            return (
                <ActionButton
                    variant={item.variant || variant}
                    size="sm"
                    onClick={item.onClick}
                    disabled={item.disabled}
                    icon={item.icon}
                >
                    {item.label}
                </ActionButton>
            );
        }
        return item;
    };

    return (
        <div
            className={`empty-state ${compact ? 'py-8 px-5' : 'py-12 px-6'} ${className}`.trim()}
            role="region"
            aria-label={title}
        >
            <div className="college-empty-icon" aria-hidden="true">
                {renderIconNode(Icon, 22)}
            </div>
            <h3 className="display text-display-sm font-semibold text-ink">{title}</h3>
            {description && (
                <p className="mt-1.5 max-w-md text-body-sm leading-relaxed text-muted">
                    {description}
                </p>
            )}
            {(action || secondaryAction) && (
                <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                    {renderAction(action, 'primary')}
                    {renderAction(secondaryAction, 'secondary')}
                </div>
            )}
        </div>
    );
}

export function DataTable({
    columns = [],
    rows,
    data,
    keyField = 'id',
    rowKey,
    initialSortKey = null,
    initialSortDir = 'asc',
    onRowClick,
    emptyState,
    emptyTitle = 'No records found',
    emptyDescription = 'There are no items matching the current view.',
    caption,
    stickyHeader = false,
    className = ''
}) {
    const resolvedRows = useMemo(() => (Array.isArray(rows) ? rows : Array.isArray(data) ? data : []), [rows, data]);
    const [sortKey, setSortKey] = useState(initialSortKey);
    const [sortDir, setSortDir] = useState(initialSortDir === 'desc' ? 'desc' : 'asc');

    const activeColumn = useMemo(
        () => columns.find((col) => col.key === sortKey),
        [columns, sortKey]
    );

    const sortedRows = useMemo(() => {
        if (!sortKey || !activeColumn || activeColumn.sortable === false) {
            return resolvedRows;
        }
        const copy = [...resolvedRows];
        copy.sort((rowA, rowB) => {
            const valA = activeColumn.sortValue ? activeColumn.sortValue(rowA) : rowA?.[sortKey];
            const valB = activeColumn.sortValue ? activeColumn.sortValue(rowB) : rowB?.[sortKey];
            const cmp = compareSortValues(valA, valB);
            return sortDir === 'desc' ? -cmp : cmp;
        });
        return copy;
    }, [resolvedRows, sortKey, sortDir, activeColumn]);

    const handleSortToggle = (column) => {
        if (column.sortable === false) {
            return;
        }
        if (sortKey === column.key) {
            setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
        } else {
            setSortKey(column.key);
            setSortDir('asc');
        }
    };

    if (!sortedRows.length) {
        return (
            emptyState || (
                <EmptyState
                    title={emptyTitle}
                    description={emptyDescription}
                    compact
                    className={className}
                />
            )
        );
    }

    const alignClass = (align) => {
        if (align === 'right') return 'text-right';
        if (align === 'center') return 'text-center';
        return 'text-left';
    };

    return (
        <div className={`college-table-wrap glass-card overflow-x-auto bg-white/85 ${className}`.trim()}>
            <table className="college-table w-full">
                {caption && <caption className="sb-sr-only">{caption}</caption>}
                <thead className={stickyHeader ? 'sticky top-0 z-10 bg-paper/95 backdrop-blur-sm' : undefined}>
                    <tr>
                        {columns.map((column) => {
                            const isSortable = column.sortable !== false;
                            const isSorted = isSortable && sortKey === column.key;
                            const ariaSort = isSortable
                                ? isSorted
                                    ? sortDir === 'desc'
                                        ? 'descending'
                                        : 'ascending'
                                    : 'none'
                                : undefined;

                            return (
                                <th
                                    key={column.key}
                                    scope="col"
                                    aria-sort={ariaSort}
                                    style={column.width ? { width: column.width } : undefined}
                                    className={alignClass(column.align)}
                                >
                                    {isSortable ? (
                                        <button
                                            type="button"
                                            onClick={() => handleSortToggle(column)}
                                            className={`inline-flex items-center gap-1.5 font-semibold uppercase tracking-wide text-muted transition-colors hover:text-tealDark ${
                                                column.align === 'right' ? 'flex-row-reverse' : ''
                                            }`}
                                        >
                                            <span>{column.label ?? column.header ?? column.key}</span>
                                            {isSorted ? (
                                                sortDir === 'desc' ? (
                                                    <ArrowDown size={13} className="text-teal" aria-hidden="true" />
                                                ) : (
                                                    <ArrowUp size={13} className="text-teal" aria-hidden="true" />
                                                )
                                            ) : (
                                                <ArrowUpDown size={12} className="opacity-60" aria-hidden="true" />
                                            )}
                                        </button>
                                    ) : (
                                        <span>{column.label ?? column.header ?? column.key}</span>
                                    )}
                                </th>
                            );
                        })}
                    </tr>
                </thead>
                <tbody>
                    {sortedRows.map((row, rowIndex) => {
                        const key =
                            typeof rowKey === 'function'
                                ? rowKey(row, rowIndex)
                                : row?.[keyField] ?? rowIndex;

                        const clickable = typeof onRowClick === 'function';

                        return (
                            <tr
                                key={key}
                                onClick={clickable ? () => onRowClick(row, rowIndex) : undefined}
                                onKeyDown={
                                    clickable
                                        ? (event) => {
                                              if (event.key === 'Enter' || event.key === ' ') {
                                                  event.preventDefault();
                                                  onRowClick(row, rowIndex);
                                              }
                                          }
                                        : undefined
                                }
                                tabIndex={clickable ? 0 : undefined}
                                className={clickable ? 'cursor-pointer hover:bg-tealLight/35 focus-visible:bg-tealLight/40' : undefined}
                            >
                                {columns.map((column) => {
                                    const rawValue = row?.[column.key];
                                    const cellContent = column.render ? column.render(rawValue, row, rowIndex) : rawValue ?? '—';
                                    return (
                                        <td key={column.key} className={alignClass(column.align)}>
                                            {cellContent}
                                        </td>
                                    );
                                })}
                            </tr>
                        );
                    })}
                </tbody>
            </table>
        </div>
    );
}

export function SkeletonBlock({
    lines = 3,
    variant = 'text',
    width,
    height,
    label = 'Loading content',
    className = ''
}) {
    if (variant === 'circle') {
        const size = width || height || 44;
        return (
            <div
                role="status"
                aria-busy="true"
                aria-label={label}
                style={{ width: size, height: size }}
                className={`skeleton sb-pulse-skeleton rounded-full ${className}`.trim()}
            >
                <span className="sb-sr-only">{label}</span>
            </div>
        );
    }

    if (variant === 'card' || variant === 'rect' || variant === 'block') {
        return (
            <div
                role="status"
                aria-busy="true"
                aria-label={label}
                style={{ width: width || '100%', height: height || (variant === 'card' ? '140px' : '48px') }}
                className={`skeleton sb-pulse-skeleton rounded-card ${className}`.trim()}
            >
                <span className="sb-sr-only">{label}</span>
            </div>
        );
    }

    const lineWidths = ['100%', '92%', '78%', '86%', '64%'];
    const count = Math.max(1, Number(lines) || 1);

    return (
        <div role="status" aria-busy="true" aria-label={label} className={`space-y-2.5 ${className}`.trim()}>
            <span className="sb-sr-only">{label}</span>
            {Array.from({ length: count }).map((_, index) => (
                <div
                    key={index}
                    style={{ width: width || lineWidths[index % lineWidths.length], height: height || '14px' }}
                    className="skeleton sb-pulse-skeleton rounded-md"
                />
            ))}
        </div>
    );
}

export function LoadingSpinner({
    size = 'md',
    label = 'Loading...',
    inline = false,
    className = ''
}) {
    const iconSizes = {
        sm: 16,
        md: 22,
        lg: 32
    };

    const px = iconSizes[size] || iconSizes.md;

    return (
        <span
            role="status"
            aria-live="polite"
            className={`${inline ? 'inline-flex' : 'flex'} items-center justify-center gap-2 text-body-sm text-muted ${className}`.trim()}
        >
            <Loader2 size={px} className="animate-spin text-teal" aria-hidden="true" />
            {label ? <span>{label}</span> : <span className="sb-sr-only">Loading</span>}
        </span>
    );
}

export function ToastBanner({
    variant = 'info',
    type,
    title,
    message,
    children,
    onDismiss,
    dismissLabel = 'Dismiss notification',
    action,
    className = ''
}) {
    const rawTone = String(type || variant || 'info').toLowerCase();
    const normalizedTone =
        rawTone === 'danger' || rawTone === 'coral'
            ? 'error'
            : rawTone === 'amber'
            ? 'warning'
            : rawTone === 'teal'
            ? 'success'
            : rawTone;

    const styles = {
        info: {
            container: 'border-border bg-white/90 text-ink',
            iconWrap: 'bg-slate-100 text-ink-soft',
            Icon: Info,
            live: 'polite',
            role: 'status'
        },
        success: {
            container: 'border-teal/25 bg-tealLight/90 text-tealDark',
            iconWrap: 'bg-white/80 text-teal',
            Icon: CheckCircle2,
            live: 'polite',
            role: 'status'
        },
        warning: {
            container: 'border-amber/30 bg-amberLight/90 text-ink',
            iconWrap: 'bg-white/80 text-amber',
            Icon: AlertTriangle,
            live: 'polite',
            role: 'status'
        },
        error: {
            container: 'border-coral/30 bg-coralLight/95 text-ink',
            iconWrap: 'bg-white/80 text-coral',
            Icon: AlertCircle,
            live: 'assertive',
            role: 'alert'
        }
    };

    const config = styles[normalizedTone] || styles.info;
    const StatusIcon = config.Icon;

    return (
        <div
            role={config.role}
            aria-live={config.live}
            aria-atomic="true"
            className={`glass-card flex items-start gap-3 rounded-btn border px-4 py-3.5 shadow-sm ${config.container} ${className}`.trim()}
        >
            <span
                aria-hidden="true"
                className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${config.iconWrap}`}
            >
                <StatusIcon size={16} strokeWidth={2.2} />
            </span>

            <div className="min-w-0 flex-1 text-body-sm">
                {title && <p className="font-semibold text-ink">{title}</p>}
                {message && <p className={title ? 'mt-0.5 text-ink-soft' : 'text-ink-soft'}>{message}</p>}
                {children}
                {action && <div className="mt-2">{action}</div>}
            </div>

            {onDismiss && (
                <button
                    type="button"
                    onClick={onDismiss}
                    aria-label={dismissLabel}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-black/5 hover:text-ink"
                >
                    <X size={15} aria-hidden="true" />
                </button>
            )}
        </div>
    );
}

export function FormField({
    id,
    label,
    hint,
    helperText,
    error,
    required = false,
    children,
    className = ''
}) {
    const generatedId = useId();
    const fieldId = id || generatedId;
    const resolvedHint = hint ?? helperText;
    const hintId = resolvedHint ? `${fieldId}-hint` : undefined;
    const errorId = error ? `${fieldId}-error` : undefined;
    const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined;

    let renderedControl = children;
    if (isValidElement(children) && typeof children.type === 'string') {
        const extraProps = {};
        if (!children.props.id) {
            extraProps.id = fieldId;
        }
        if (describedBy && !children.props['aria-describedby']) {
            extraProps['aria-describedby'] = describedBy;
        }
        if (error && children.props['aria-invalid'] === undefined) {
            extraProps['aria-invalid'] = true;
        }
        if (Object.keys(extraProps).length > 0) {
            renderedControl = cloneElement(children, extraProps);
        }
    }

    return (
        <div className={`flex flex-col gap-1.5 ${className}`.trim()}>
            {label && (
                <label htmlFor={fieldId} className="text-body-sm font-semibold text-ink">
                    <span>{label}</span>
                    {required && (
                        <span className="ml-1 text-coral" aria-hidden="true">
                            *
                        </span>
                    )}
                </label>
            )}

            {renderedControl}

            {resolvedHint && !error && (
                <p id={hintId} className="text-caption leading-normal text-muted">
                    {resolvedHint}
                </p>
            )}

            {error && (
                <p id={errorId} role="alert" className="text-caption font-medium leading-normal text-coral">
                    {error}
                </p>
            )}
        </div>
    );
}

export function ActionButton({
    variant = 'primary',
    size = 'md',
    loading = false,
    disabled = false,
    icon,
    iconRight,
    type = 'button',
    children,
    className = '',
    ...props
}) {
    const variantClasses = {
        primary: 'bg-teal text-white border-transparent shadow-sm hover:bg-tealDark',
        secondary: 'bg-white text-tealDark border-border hover:bg-tealLight hover:border-teal',
        outline: 'bg-white text-tealDark border-border hover:bg-tealLight hover:border-teal',
        ghost: 'bg-transparent text-ink-soft border-transparent hover:bg-tealLight/60 hover:text-tealDark',
        danger: 'bg-coral text-white border-transparent shadow-sm hover:opacity-95',
        amber: 'bg-amberLight text-ink border-amber/30 hover:bg-amber/20'
    };

    const sizeClasses = {
        sm: 'min-h-[34px] px-3 py-1.5 text-body-sm rounded-lg',
        md: 'min-h-[40px] px-4 py-2 text-body rounded-btn',
        lg: 'min-h-[46px] px-5 py-2.5 text-body rounded-btn'
    };

    const isDisabled = Boolean(disabled || loading);

    return (
        <button
            type={type}
            disabled={isDisabled}
            aria-busy={loading || undefined}
            className={`inline-flex items-center justify-center gap-2 border font-semibold transition-all disabled:cursor-not-allowed disabled:opacity-55 ${
                variantClasses[variant] || variantClasses.primary
            } ${sizeClasses[size] || sizeClasses.md} ${className}`.trim()}
            {...props}
        >
            {loading ? (
                <Loader2 size={16} className="animate-spin" aria-hidden="true" />
            ) : (
                icon && renderIconNode(icon, 16)
            )}
            <span>{children}</span>
            {!loading && iconRight && renderIconNode(iconRight, 16)}
        </button>
    );
}

export function MetricGrid({
    items,
    metrics,
    columns = 4,
    children,
    className = ''
}) {
    const resolvedItems = Array.isArray(items) ? items : Array.isArray(metrics) ? metrics : [];
    const colClass =
        columns === 2
            ? 'sb-grid-2'
            : columns === 3
            ? 'sb-grid-3'
            : 'sb-metric-grid';

    const toneClasses = {
        teal: 'bg-tealLight/80 text-tealDark border-teal/20',
        coral: 'bg-coralLight/85 text-coral border-coral/25',
        amber: 'bg-amberLight/85 text-amber border-amber/25',
        slate: 'bg-slate-100 text-slate-700 border-slate-200'
    };

    if (children && !resolvedItems.length) {
        return <div className={`${colClass} ${className}`.trim()}>{children}</div>;
    }

    return (
        <div className={`${colClass} ${className}`.trim()}>
            {resolvedItems.map((item, index) => {
                const key = item.id ?? item.label ?? index;
                const badgeTone = toneClasses[item.tone] || toneClasses.teal;
                return (
                    <div
                        key={key}
                        className="glass-card flex flex-col justify-between gap-3 bg-white/85 p-4 sm:p-5"
                    >
                        <div className="flex items-start justify-between gap-3">
                            <span className="text-caption font-bold uppercase tracking-wider text-muted">
                                {item.label}
                            </span>
                            {item.icon && (
                                <span
                                    aria-hidden="true"
                                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-tealLight text-tealDark"
                                >
                                    {renderIconNode(item.icon, 16)}
                                </span>
                            )}
                        </div>

                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <span className="mono text-2xl font-semibold leading-tight text-ink">
                                {item.value}
                            </span>
                            {item.delta && (
                                <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-caption font-semibold ${badgeTone}`}>
                                    {item.delta}
                                </span>
                            )}
                        </div>

                        {item.hint && (
                            <p className="text-caption leading-normal text-muted">{item.hint}</p>
                        )}
                    </div>
                );
            })}
        </div>
    );
}

export function ProgressRing({
    value = 0,
    max = 100,
    size = 84,
    strokeWidth = 8,
    label,
    sublabel,
    tone = 'teal',
    showValue = true,
    className = ''
}) {
    const safeMax = max > 0 ? max : 100;
    const clamped = Math.min(safeMax, Math.max(0, Number(value) || 0));
    const percentage = Math.round((clamped / safeMax) * 100);
    const radius = Math.max(1, (size - strokeWidth) / 2);
    const circumference = 2 * Math.PI * radius;
    const dashOffset = circumference - (percentage / 100) * circumference;

    const strokeColors = {
        teal: 'var(--sb-teal, #2f6f62)',
        coral: 'var(--sb-coral, #e2643c)',
        amber: 'var(--sb-amber, #c7861a)',
        ink: 'var(--sb-ink, #16232e)'
    };

    const strokeColor = strokeColors[tone] || strokeColors.teal;

    return (
        <div className={`inline-flex flex-col items-center gap-2 ${className}`.trim()}>
            <div
                role="progressbar"
                aria-valuenow={percentage}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={label || 'Completion progress'}
                style={{ width: size, height: size }}
                className="relative inline-flex items-center justify-center"
            >
                <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
                    <circle
                        cx={size / 2}
                        cy={size / 2}
                        r={radius}
                        fill="none"
                        stroke="var(--sb-border, #dce6e2)"
                        strokeWidth={strokeWidth}
                    />
                    <circle
                        cx={size / 2}
                        cy={size / 2}
                        r={radius}
                        fill="none"
                        stroke={strokeColor}
                        strokeWidth={strokeWidth}
                        strokeLinecap="round"
                        strokeDasharray={circumference}
                        strokeDashoffset={dashOffset}
                        style={{ transition: 'stroke-dashoffset 360ms cubic-bezier(0.22, 1, 0.36, 1)' }}
                    />
                </svg>
                {showValue && (
                    <span className="mono absolute text-body-sm font-semibold text-ink">
                        {percentage}%
                    </span>
                )}
            </div>
            {(label || sublabel) && (
                <div className="text-center">
                    {label && <div className="text-body-sm font-semibold text-ink">{label}</div>}
                    {sublabel && <div className="text-caption text-muted">{sublabel}</div>}
                </div>
            )}
        </div>
    );
}

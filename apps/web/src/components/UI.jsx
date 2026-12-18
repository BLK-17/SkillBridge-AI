export {
    GlassPanel,
    Tabs,
    Modal,
    Drawer,
    DataTable,
    EmptyState,
    SkeletonBlock,
    LoadingSpinner,
    ToastBanner,
    FormField,
    ActionButton,
    MetricGrid,
    ProgressRing
} from './DesignSystem';

export function Card({ children, className = '' }) {
    return (
        <section className={`card workspace-card p-5 sm:p-6 ${className}`}>
            {children}
        </section>
    );
}

export function Header({ eyebrow, title, description, children }) {
    return (
        <header className="workspace-header mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div className="min-w-0 flex-1">
                {eyebrow && (
                    <p className="workspace-eyebrow mb-1.5">
                        {eyebrow}
                    </p>
                )}
                <h1 className="display font-semibold text-ink leading-snug tracking-tight">
                    {title}
                </h1>
                {description && (
                    <p className="text-sm text-muted mt-1.5 leading-relaxed max-w-3xl">
                        {description}
                    </p>
                )}
            </div>
            {children && (
                <div className="workspace-header-actions shrink-0">
                    {children}
                </div>
            )}
        </header>
    );
}

export function Bar({ value, need = 100, className = '' }) {
    const safeNeed = need > 0 ? need : 100;
    const percentage = Math.min(100, Math.max(0, (Number(value || 0) / safeNeed) * 100));

    return (
        <div
            className={`workspace-progress h-2 bg-tealLight rounded-full overflow-hidden ${className}`}
            role="progressbar"
            aria-valuenow={Math.round(percentage)}
            aria-valuemin={0}
            aria-valuemax={100}
        >
            <div
                className="h-full rounded-full bg-teal transition-all duration-300"
                style={{ width: `${percentage}%` }}
            />
        </div>
    );
}

export function Stat({ value, label, hint, className = '' }) {
    return (
        <div className={`workspace-stat bg-tealLight rounded-xl p-4 sm:p-5 text-center ${className}`}>
            <div className="mono text-2xl sm:text-3xl font-semibold text-teal leading-tight">
                {value}
            </div>
            <div className="text-xs font-semibold text-muted mt-1.5 tracking-wide">
                {label}
            </div>
            {hint && (
                <div className="text-caption text-muted mt-1 font-normal leading-normal">
                    {hint}
                </div>
            )}
        </div>
    );
}

export function QuickAction({ Icon, label, description, onClick, className = '' }) {
    return (
        <button
            type="button"
            onClick={onClick}
            className={`quick-action ${className}`}
        >
            <span className="quick-action-icon" aria-hidden="true">
                {Icon && <Icon size={17} strokeWidth={2} />}
            </span>
            <span className="min-w-0 text-left">
                <span className="quick-action-label">{label}</span>
                {description && (
                    <span className="quick-action-description">{description}</span>
                )}
            </span>
        </button>
    );
}

export function Badge({ children, variant = 'default', className = '' }) {
    const variants = {
        default: 'bg-tealLight text-teal border-teal/20',
        teal: 'bg-tealLight text-teal border-teal/20',
        success: 'bg-tealLight text-tealDark border-teal/25',
        amber: 'bg-amberLight text-amber border-amber/20',
        warning: 'bg-amberLight text-amber border-amber/25',
        coral: 'bg-coralLight text-coral border-coral/20',
        error: 'bg-coralLight text-coral border-coral/25',
        slate: 'bg-slate-100 text-slate-700 border-slate-200'
    };

    const chosen = variants[variant] || variants.default;

    return (
        <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border leading-tight ${chosen} ${className}`}>
            {children}
        </span>
    );
}

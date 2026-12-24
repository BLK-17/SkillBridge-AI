import { Link } from 'react-router-dom';
import { ArrowLeft, Compass, Layers3 } from 'lucide-react';

function getWorkspaceHome(user) {
    const role = String(user?.role || '').trim().toLowerCase();
    if (role === 'student' || role === 'college' || role === 'industry' || role === 'admin') {
        return `/${role}`;
    }
    return '/login';
}

export default function NotFound({ user }) {
    const workspaceHref = getWorkspaceHome(user);
    const signedIn = Boolean(user?.role);

    return (
        <main className="min-h-screen bg-paper auth-page-bg flex flex-col items-center justify-center px-4 py-16">
            <div className="w-full max-w-lg text-center space-y-6">
                <Link
                    to="/"
                    className="inline-flex items-center gap-2.5 text-xl font-bold tracking-tight text-ink"
                    aria-label="SkillBridge AI Home"
                >
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-teal text-white shadow-sm">
                        <Layers3 size={19} aria-hidden="true" />
                    </span>
                    <span className="display">
                        SkillBridge<span className="text-coral">.</span>
                    </span>
                </Link>

                <div className="card p-8 sm:p-10 space-y-4">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-tealLight text-teal">
                        <Compass size={24} aria-hidden="true" />
                    </div>
                    <p className="mono text-xs font-bold uppercase tracking-widest text-teal">
                        Error 404
                    </p>
                    <h1 className="display text-3xl font-semibold text-ink">
                        Page not found
                    </h1>
                    <p className="text-sm text-muted leading-relaxed">
                        The link you opened does not exist or may have moved. Return to the homepage or continue to your workspace.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                        <Link to="/" className="btn btn-outline">
                            <ArrowLeft size={16} aria-hidden="true" />
                            Back to Home
                        </Link>
                        <Link to={workspaceHref} className="btn btn-primary">
                            {signedIn ? 'Open Workspace' : 'Sign In'}
                        </Link>
                    </div>
                </div>
            </div>
        </main>
    );
}

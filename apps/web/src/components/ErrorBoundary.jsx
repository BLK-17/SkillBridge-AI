import React from 'react';
import { AlertTriangle, RefreshCw, Home, RotateCcw } from 'lucide-react';

export default class ErrorBoundary extends React.Component {
    constructor(props) {
        super(props);
        this.state = {
            hasError: false,
            error: null,
            errorInfo: null
        };
    }

    static getDerivedStateFromError(error) {
        return {
            hasError: true,
            error
        };
    }

    componentDidCatch(error, errorInfo) {
        this.setState({
            errorInfo
        });
        console.error('SkillBridge React ErrorBoundary caught an error:', error, errorInfo);
    }

    handleReset = () => {
        this.setState({
            hasError: false,
            error: null,
            errorInfo: null
        });
    };

    handleReload = () => {
        window.location.reload();
    };

    handleGoHome = () => {
        window.location.href = '/';
    };

    render() {
        if (this.state.hasError) {
            if (this.props.fallback) {
                return this.props.fallback;
            }

            const errorMessage =
                this.state.error?.message || 'An unexpected application error occurred.';

            return (
                <div className="min-h-screen bg-paper flex items-center justify-center p-6 text-ink">
                    <div className="max-w-lg w-full card p-8 shadow-sm text-center">
                        <div className="w-16 h-16 rounded-full bg-red-50 text-red-600 mx-auto flex items-center justify-center mb-5 border border-red-200">
                            <AlertTriangle size={30} />
                        </div>

                        <h1 className="text-2xl font-semibold text-ink mb-2 display">
                            Something went wrong
                        </h1>

                        <p className="text-sm text-muted mb-6 leading-relaxed">
                            {this.props.message ||
                                'A view-level error occurred while rendering this screen. Your data is safe.'}
                        </p>

                        <div className="bg-paper border border-borderSoft rounded-xl p-3.5 mb-6 text-left">
                            <p className="text-xs font-mono text-red-700 break-all leading-normal">
                                {errorMessage}
                            </p>
                        </div>

                        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                            <button
                                type="button"
                                onClick={this.handleReset}
                                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-teal hover:bg-tealDark text-white rounded-xl text-sm font-medium transition-colors shadow-sm"
                            >
                                <RotateCcw size={15} />
                                Try again
                            </button>

                            <button
                                type="button"
                                onClick={this.handleReload}
                                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white hover:bg-tealLight text-teal border border-teal/30 rounded-xl text-sm font-medium transition-colors"
                            >
                                <RefreshCw size={15} />
                                Reload
                            </button>

                            <button
                                type="button"
                                onClick={this.handleGoHome}
                                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white hover:bg-slate-100 text-slate-600 border border-slate-300 rounded-xl text-sm font-medium transition-colors"
                            >
                                <Home size={15} />
                                Home
                            </button>
                        </div>
                    </div>
                </div>
            );
        }

        return this.props.children;
    }
}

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
                <div className="min-h-screen bg-[#f5f6f3] flex items-center justify-center p-6 text-[#16232e]">
                    <div className="max-w-lg w-full bg-white rounded-2xl border border-[#dce6e2] p-8 shadow-sm text-center">
                        <div className="w-16 h-16 rounded-full bg-[#fbeae8] text-[#c93b2b] mx-auto flex items-center justify-center mb-5 border border-[#f5c6cb]">
                            <AlertTriangle size={30} />
                        </div>

                        <h1 className="text-2xl font-semibold text-[#132d3d] mb-2 display">
                            Something went wrong
                        </h1>

                        <p className="text-sm text-[#6b776e] mb-6 leading-relaxed">
                            {this.props.message ||
                                'A view-level error occurred while rendering this screen. Your data is safe.'}
                        </p>

                        <div className="bg-[#f9faf9] border border-[#e2ece8] rounded-xl p-3.5 mb-6 text-left">
                            <p className="text-xs font-mono text-[#8a382c] break-all leading-normal">
                                {errorMessage}
                            </p>
                        </div>

                        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                            <button
                                type="button"
                                onClick={this.handleReset}
                                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#2f6f62] hover:bg-[#275c51] text-white rounded-xl text-sm font-medium transition-colors shadow-sm"
                            >
                                <RotateCcw size={15} />
                                Try again
                            </button>

                            <button
                                type="button"
                                onClick={this.handleReload}
                                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white hover:bg-[#eaf5f1] text-[#28695e] border border-[#b9d5cd] rounded-xl text-sm font-medium transition-colors"
                            >
                                <RefreshCw size={15} />
                                Reload
                            </button>

                            <button
                                type="button"
                                onClick={this.handleGoHome}
                                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-white hover:bg-[#f1f3f2] text-[#475569] border border-[#cbd5e1] rounded-xl text-sm font-medium transition-colors"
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

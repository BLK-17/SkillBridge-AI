import { useState } from 'react';
import {
    Link,
    useLocation,
    useNavigate
} from 'react-router-dom';

import { login } from '../lib/api';


function getRolePath(role) {
    const normalizedRole =
        String(role || '').trim().toLowerCase();

    if (normalizedRole === 'student') {
        return '/student';
    }

    if (normalizedRole === 'college') {
        return '/college';
    }

    if (normalizedRole === 'industry') {
        return '/industry';
    }

    return '/login';
}


function getSafeDestination(role, requestedPath) {
    const rolePath = getRolePath(role);

    if (
        requestedPath &&
        (
            requestedPath === rolePath ||
            requestedPath.startsWith(`${rolePath}/`)
        )
    ) {
        return requestedPath;
    }

    return rolePath;
}


export default function Login() {

    const navigate = useNavigate();
    const location = useLocation();

    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');


    /*
     * ============================================================
     * LOGIN
     * ============================================================
     */

    const handleSubmit = async (event) => {

        event.preventDefault();

        if (loading) {
            return;
        }

        setError('');


        const normalizedEmail =
            email.trim().toLowerCase();


        if (!normalizedEmail) {
            setError('Email is required.');
            return;
        }


        if (!password) {
            setError('Password is required.');
            return;
        }


        try {

            setLoading(true);


            /*
             * login() is responsible for:
             *
             * 1. Calling backend
             * 2. Saving token
             * 3. Saving user
             * 4. Dispatching auth change event
             */
            const result =
                await login({
                    email: normalizedEmail,
                    password
                });


            const user =
                result?.user;


            if (!user) {
                throw new Error(
                    'Login succeeded but user information was not returned.'
                );
            }


            const role =
                String(
                    user.role || ''
                )
                    .trim()
                    .toLowerCase();


            /*
             * Make sure backend returned a valid application role.
             */
            if (
                ![
                    'student',
                    'college',
                    'industry'
                ].includes(role)
            ) {

                throw new Error(
                    'Your account has an invalid role. Please contact the administrator.'
                );
            }


            /*
             * If the user originally requested a protected
             * page belonging to their role, return there.
             *
             * Otherwise use the role dashboard.
             */
            const requestedPath =
                location.state?.from?.pathname;


            const destination =
                getSafeDestination(
                    role,
                    requestedPath
                );


            /*
             * Navigate only AFTER authentication has
             * successfully completed.
             */
            navigate(
                destination,
                {
                    replace: true
                }
            );

        } catch (requestError) {

            console.error(
                'Login error:',
                requestError
            );


            setError(
                requestError?.message ||
                'Unable to sign in. Please check your credentials.'
            );

        } finally {

            setLoading(false);
        }
    };


    /*
     * ============================================================
     * UI
     * ============================================================
     */

    return (
        <main className="min-h-screen bg-paper flex items-center justify-center px-4 py-10">

            <div className="w-full max-w-md">

                {/* Brand */}

                <div className="text-center mb-8">

                    <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-ink text-white font-bold text-xl mb-4 shadow-sm">
                        SB
                    </div>

                    <h1 className="display text-3xl font-semibold text-ink tracking-tight">
                        SkillBridge AI
                    </h1>

                    <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                        Intelligent career growth,
                        powered by your skills.
                    </p>

                </div>


                {/* Login Card */}

                <div className="bg-white border border-border rounded-2xl shadow-sm p-6 sm:p-8">

                    <div className="mb-6">

                        <h2 className="display text-xl font-semibold text-ink tracking-tight">
                            Welcome back
                        </h2>

                        <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                            Sign in to continue to your
                            SkillBridge workspace.
                        </p>

                    </div>


                    {/* Error */}

                    {error && (

                        <div
                            role="alert"
                            className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 leading-normal"
                        >
                            {error}
                        </div>

                    )}


                    <form
                        onSubmit={handleSubmit}
                        className="space-y-5"
                    >

                        {/* Email */}

                        <div>

                            <label
                                htmlFor="email"
                                className="block text-sm font-semibold text-slate-700 mb-1.5"
                            >
                                Email
                            </label>

                            <input
                                id="email"
                                name="email"
                                type="email"
                                autoComplete="email"
                                value={email}
                                onChange={(event) =>
                                    setEmail(
                                        event.target.value
                                    )
                                }
                                placeholder="you@example.com"
                                disabled={loading}
                                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-teal focus:ring-2 focus:ring-teal/20 disabled:bg-slate-100 transition-colors"
                            />

                        </div>


                        {/* Password */}

                        <div>

                            <label
                                htmlFor="password"
                                className="block text-sm font-semibold text-slate-700 mb-1.5"
                            >
                                Password
                            </label>

                            <input
                                id="password"
                                name="password"
                                type="password"
                                autoComplete="current-password"
                                value={password}
                                onChange={(event) =>
                                    setPassword(
                                        event.target.value
                                    )
                                }
                                placeholder="Enter your password"
                                disabled={loading}
                                className="w-full border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm outline-none focus:border-teal focus:ring-2 focus:ring-teal/20 disabled:bg-slate-100 transition-colors"
                            />

                        </div>


                        {/* Submit */}

                        <button
                            type="submit"
                            disabled={loading}
                            className="w-full btn btn-primary min-h-[42px] disabled:opacity-60 disabled:cursor-not-allowed"
                        >

                            {loading
                                ? 'Signing in...'
                                : 'Sign in'}

                        </button>

                    </form>


                    {/* Quick Demo Accounts Helper */}
                    <div className="mt-6 pt-5 border-t border-slate-100">
                        <p className="text-xs font-semibold text-slate-600 mb-2.5 uppercase tracking-wide">
                            Quick Demo Accounts (Click to fill):
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                            <button
                                type="button"
                                onClick={() => {
                                    setEmail('collegedemo@skillbridge.com');
                                    setPassword('College@123');
                                    setError('');
                                }}
                                className="px-3 py-2 text-xs font-semibold text-teal bg-tealLight hover:bg-teal/20 border border-teal/30 rounded-xl text-left transition-colors"
                            >
                                🏫 College Demo
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setEmail('studentdemo@skillbridge.com');
                                    setPassword('Student@123');
                                    setError('');
                                }}
                                className="px-3 py-2 text-xs font-semibold text-teal bg-tealLight hover:bg-teal/20 border border-teal/30 rounded-xl text-left transition-colors"
                            >
                                🎓 Student Demo
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setEmail('industrydemo@skillbridge.com');
                                    setPassword('Industry@123');
                                    setError('');
                                }}
                                className="px-3 py-2 text-xs font-semibold text-teal bg-tealLight hover:bg-teal/20 border border-teal/30 rounded-xl text-left transition-colors"
                            >
                                🏢 Industry Demo
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setEmail('logintest@skillbridge.test');
                                    setPassword('SkillBridge123!');
                                    setError('');
                                }}
                                className="px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-xl text-left transition-colors"
                            >
                                ⚙️ Dev Account
                            </button>
                        </div>
                    </div>

                </div>


                {/* Registration */}

                <div className="text-center mt-6">

                    <p className="text-sm text-slate-600">

                        Don't have an account?{' '}

                        <Link
                            to="/register"
                            className="font-semibold text-teal hover:underline"
                        >
                            Create one
                        </Link>

                    </p>

                </div>

            </div>

        </main>
    );
}
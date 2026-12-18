import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { register } from '../lib/api';

export default function Register() {
    const navigate = useNavigate();

    const [form, setForm] = useState({
        name: '',
        email: '',
        password: '',
        role: 'college'
    });

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');

    const handleChange = (event) => {
        const { name, value } = event.target;

        setForm((current) => ({
            ...current,
            [name]: value
        }));
    };

    const handleSubmit = async (event) => {
        event.preventDefault();

        setError('');

        const name = form.name.trim();
        const email = form.email.trim().toLowerCase();

        if (!name) {
            setError('Name is required.');
            return;
        }

        if (!email) {
            setError('Email is required.');
            return;
        }

        if (!form.password) {
            setError('Password is required.');
            return;
        }

        if (form.password.length < 8 || new globalThis.TextEncoder().encode(form.password).length > 72) {
            setError('Password must contain at least 8 characters and at most 72 UTF-8 bytes.');
            return;
        }

        setLoading(true);

        try {
            const result = await register({
                name,
                email,
                password: form.password,
                role: form.role
            });

            /*
             * Registration should return an authenticated user.
             * api.js saves the token/user through saveAuth().
             */
            if (!result?.user) {
                throw new Error(
                    result?.error ||
                    result?.message ||
                    'Registration failed.'
                );
            }

            const role = String(
                result.user.role || form.role
            ).trim().toLowerCase();

            /*
             * Redirect according to the account created.
             */
            if (role === 'college') {
                navigate('/college', {
                    replace: true
                });
                return;
            }

            if (role === 'industry') {
                navigate('/industry', {
                    replace: true
                });
                return;
            }

            navigate('/student', {
                replace: true
            });

        } catch (err) {
            console.error(
                'Registration error:',
                err
            );

            setError(
                err?.message ||
                'Unable to create account.'
            );

        } finally {
            setLoading(false);
        }
    };

    return (
        <main className="min-h-screen bg-paper auth-page-bg flex items-center justify-center px-4 py-10">

            <div className="w-full max-w-md">

                {/* Header */}
                <div className="text-center mb-8">

                    <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-ink text-white font-bold text-xl mb-4 shadow-sm">
                        SB
                    </div>

                    <h1 className="display text-3xl font-semibold text-ink tracking-tight">
                        Create your account
                    </h1>

                    <p className="text-sm text-muted mt-1.5 leading-relaxed">
                        Join SkillBridge AI
                    </p>

                </div>

                {/* Form */}
                <form
                    onSubmit={handleSubmit}
                    className="card shadow-sm p-6 sm:p-8 space-y-5"
                >

                    {/* Error */}
                    {error && (
                        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 leading-normal">
                            {error}
                        </div>
                    )}

                    {/* Name */}
                    <div>

                        <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                            Name
                        </label>

                        <input
                            type="text"
                            name="name"
                            value={form.name}
                            onChange={handleChange}
                            placeholder="Enter your name"
                            autoComplete="name"
                            disabled={loading}
                            className="w-full rounded-xl border border-border px-3.5 py-2.5 text-sm outline-none focus:border-teal focus:ring-2 focus:ring-teal/20 disabled:bg-slate-100 transition-colors"
                        />

                    </div>

                    {/* Email */}
                    <div>

                        <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                            Email
                        </label>

                        <input
                            type="email"
                            name="email"
                            value={form.email}
                            onChange={handleChange}
                            placeholder="you@example.com"
                            autoComplete="email"
                            disabled={loading}
                            className="w-full rounded-xl border border-border px-3.5 py-2.5 text-sm outline-none focus:border-teal focus:ring-2 focus:ring-teal/20 disabled:bg-slate-100 transition-colors"
                        />

                    </div>

                    {/* Password */}
                    <div>

                        <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                            Password
                        </label>

                        <input
                            type="password"
                            name="password"
                            value={form.password}
                            onChange={handleChange}
                            placeholder="At least 8 characters"
                            minLength={8}
                            autoComplete="new-password"
                            disabled={loading}
                            className="w-full rounded-xl border border-border px-3.5 py-2.5 text-sm outline-none focus:border-teal focus:ring-2 focus:ring-teal/20 disabled:bg-slate-100 transition-colors"
                        />

                    </div>

                    {/* Role */}
                    <div>

                        <label className="block text-sm font-semibold text-slate-700 mb-1.5">
                            Account type
                        </label>

                        <select
                            name="role"
                            value={form.role}
                            onChange={handleChange}
                            disabled={loading}
                            className="w-full rounded-xl border border-border px-3.5 py-2.5 text-sm bg-white outline-none focus:border-teal focus:ring-2 focus:ring-teal/20 disabled:bg-slate-100 transition-colors"
                        >

                            <option value="college">
                                College
                            </option>

                            <option value="student">
                                Student
                            </option>

                            <option value="industry">
                                Industry
                            </option>

                        </select>

                    </div>

                    {/* Submit */}
                    <button
                        type="submit"
                        disabled={loading}
                        className="w-full btn btn-primary min-h-[40px] disabled:opacity-60 disabled:cursor-not-allowed"
                    >
                        {loading
                            ? 'Creating account...'
                            : 'Create account'}
                    </button>

                    {/* Login */}
                    <div className="text-center text-sm text-muted">

                        Already have an account?{' '}

                        <Link
                            to="/login"
                            className="font-semibold text-teal hover:underline"
                        >
                            Login
                        </Link>

                    </div>

                </form>

            </div>

        </main>
    );
}

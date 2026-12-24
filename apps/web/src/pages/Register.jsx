import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Check, Eye, EyeOff, Layers3 } from 'lucide-react';
import { register } from '../lib/api';
import './login-product.css';

export default function Register() {
    const navigate = useNavigate();

    const [form, setForm] = useState({
        name: '',
        email: '',
        password: '',
        role: 'college'
    });

    const [showPassword, setShowPassword] = useState(false);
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

        if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            setError('Enter a valid email address.');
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

    const errorId = error ? 'register-error' : undefined;

    return (
        <main className="product-login">
            <section className="login-story" aria-label="About SkillBridge">
                <Link to="/" className="product-wordmark">
                    <span><Layers3 size={21} aria-hidden="true" /></span>
                    SkillBridge<span className="wordmark-dot">.</span>
                </Link>
                <div className="login-story-content">
                    <span className="login-kicker">LEARN WITH DIRECTION. GROW WITH PROOF.</span>
                    <h1>Your potential.<br />A clearer path<br /><em>forward.</em></h1>
                    <p>Create your workspace to align skills, practice, projects, and verified career readiness in one place.</p>
                    <div className="login-path" aria-label="How SkillBridge works">
                        {[
                            ['01', 'Understand your skills', 'Start with an assessment and a target role.'],
                            ['02', 'Build something meaningful', 'Practise through guided learning and projects.'],
                            ['03', 'Show what you can do', 'Collect feedback and reviewed skill evidence.']
                        ].map(([step, title, detail]) => (
                            <div key={step}>
                                <span>{step === '03' ? <Check size={15} aria-hidden="true" /> : step}</span>
                                <div>
                                    <strong>{title}</strong>
                                    <p>{detail}</p>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
                <footer>One shared space for students, colleges and industry.</footer>
                <div className="login-orbit" aria-hidden="true" />
            </section>

            <section className="login-form-side">
                <div className="login-topline">
                    Already have an account? <Link to="/login">Sign in <ArrowRight size={13} aria-hidden="true" /></Link>
                </div>

                <div className="login-form-wrap">
                    <span className="login-kicker">CREATE YOUR WORKSPACE</span>
                    <h2>Get started.</h2>
                    <p className="login-intro">Join SkillBridge AI as a student, college, or industry partner.</p>

                    {error && (
                        <div id="register-error" className="login-error" role="alert">
                            {error}
                        </div>
                    )}

                    <form onSubmit={handleSubmit} noValidate={false}>
                        <label htmlFor="register-name">Full name</label>
                        <input
                            id="register-name"
                            type="text"
                            name="name"
                            value={form.name}
                            onChange={handleChange}
                            placeholder="Enter your name"
                            autoComplete="name"
                            required
                            maxLength={200}
                            aria-invalid={Boolean(error && !form.name.trim())}
                            aria-describedby={errorId}
                            disabled={loading}
                        />

                        <label htmlFor="register-email">Email address</label>
                        <input
                            id="register-email"
                            type="email"
                            name="email"
                            value={form.email}
                            onChange={handleChange}
                            placeholder="you@example.com"
                            autoComplete="email"
                            required
                            maxLength={254}
                            aria-invalid={Boolean(error && !form.email.trim())}
                            aria-describedby={errorId}
                            disabled={loading}
                        />

                        <label htmlFor="register-password">Password</label>
                        <div className="login-password">
                            <input
                                id="register-password"
                                type={showPassword ? 'text' : 'password'}
                                name="password"
                                value={form.password}
                                onChange={handleChange}
                                placeholder="At least 8 characters"
                                minLength={8}
                                maxLength={72}
                                autoComplete="new-password"
                                required
                                aria-invalid={Boolean(error && form.password.length < 8)}
                                aria-describedby={errorId}
                                disabled={loading}
                            />
                            <button
                                type="button"
                                aria-label={showPassword ? 'Hide password' : 'Show password'}
                                aria-pressed={showPassword}
                                onClick={() => setShowPassword((prev) => !prev)}
                                disabled={loading}
                            >
                                {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                            </button>
                        </div>

                        <label htmlFor="register-role">Account type</label>
                        <select
                            id="register-role"
                            name="role"
                            value={form.role}
                            onChange={handleChange}
                            required
                            disabled={loading}
                        >
                            <option value="college">College</option>
                            <option value="student">Student</option>
                            <option value="industry">Industry</option>
                        </select>

                        <button className="login-submit" type="submit" disabled={loading}>
                            {loading ? 'Creating account…' : 'Create account'}
                            <ArrowRight size={18} aria-hidden="true" />
                        </button>
                    </form>

                    <p className="login-footer-note">Your account opens the workspace for your selected role.</p>
                </div>

                <footer className="login-bottom">
                    SkillBridge AI <span>Skills. Practice. Evidence.</span>
                </footer>
            </section>
        </main>
    );
}

import { ArrowRight, Check, Eye, EyeOff, Layers3, GraduationCap, Building2, BriefcaseBusiness } from 'lucide-react';
import './login-product.css';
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

    if (normalizedRole === 'admin') {
        return '/admin';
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
    const [showPassword, setShowPassword] = useState(false);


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
                    'industry',
                    'admin'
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
        <main className="product-login">
            <section className="login-story" aria-label="About SkillBridge">
                <Link to="/login" className="product-wordmark"><span><Layers3 size={21}/></span>SkillBridge<span className="wordmark-dot">.</span></Link>
                <div className="login-story-content">
                    <span className="login-kicker">LEARN WITH DIRECTION. GROW WITH PROOF.</span>
                    <h1>Your potential.<br/>A clearer path<br/><em>forward.</em></h1>
                    <p>Bring your skills, learning and project evidence together. Build a career story you can stand behind.</p>
                    <div className="login-path" aria-label="How SkillBridge works">
                        {[['01','Understand your skills','Start with an assessment and a target role.'],['02','Build something meaningful','Practise through guided learning and projects.'],['03','Show what you can do','Collect feedback and reviewed skill evidence.']].map(([step,title,detail])=><div key={step}><span>{step==='03'?<Check size={15}/>:step}</span><div><strong>{title}</strong><p>{detail}</p></div></div>)}
                    </div>
                </div>
                <footer>One shared space for students, colleges and industry.</footer>
                <div className="login-orbit" aria-hidden="true"/>
            </section>
            <section className="login-form-side">
                <div className="login-topline">New to SkillBridge? <Link to="/register">Create an account <ArrowRight size={13}/></Link></div>
                <div className="login-form-wrap">
                    <span className="login-kicker">YOUR WORKSPACE IS WAITING</span>
                    <h2>Good to see you.</h2>
                    <p className="login-intro">Sign in to pick up where you left off.</p>
                    {error&&<div className="login-error" role="alert">{error}</div>}
                    <form onSubmit={handleSubmit}>
                        <label htmlFor="email">Email address</label>
                        <input id="email" name="email" type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@college.edu" disabled={loading}/>
                        <label htmlFor="password">Password</label>
                        <div className="login-password"><input id="password" name="password" type={showPassword?'text':'password'} autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)} placeholder="Enter your password" disabled={loading}/><button type="button" aria-label={showPassword?'Hide password':'Show password'} aria-pressed={showPassword} onClick={()=>setShowPassword(!showPassword)}>{showPassword?<EyeOff size={18}/>:<Eye size={18}/>}</button></div>
                        <button className="login-submit" type="submit" disabled={loading}>{loading?'Signing in…':'Sign in to workspace'}<ArrowRight size={18}/></button>
                    </form>
                    <div className="login-divider"><span>JUST EXPLORING?</span></div>
                    <details className="login-demo"><summary>Explore a demonstration account <span>+</span></summary><p>Sample accounts for exploring the product. Their records are demonstration data, not real pilot results. Choose an account, then sign in.</p><div>{[['Student','studentdemo@skillbridge.com','Student@123',GraduationCap],['College','collegedemo@skillbridge.com','College@123',Building2],['Industry','industrydemo@skillbridge.com','Industry@123',BriefcaseBusiness]].map(([role,demoEmail,demoPassword,Icon])=><button key={role} type="button" disabled={loading} onClick={()=>{setEmail(demoEmail);setPassword(demoPassword);setError('');}}><Icon size={18}/>{role}</button>)}</div></details>
                    <p className="login-footer-note">Your account opens the workspace for your role.</p>
                </div>
                <footer className="login-bottom">SkillBridge AI <span>Skills. Practice. Evidence.</span></footer>
            </section>
        </main>
    );
}

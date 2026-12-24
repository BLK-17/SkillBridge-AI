import StudentJourney from './components/student/StudentJourney';
import AssessmentCenter from './components/student/AssessmentCenter';
import {
    BrowserRouter,
    Routes,
    Route,
    Navigate,
    useParams,
    useLocation
} from 'react-router-dom';

import { lazy, Suspense, useEffect, useState } from 'react';

import Layout from './components/Layout';
import ErrorBoundary from './components/ErrorBoundary';

const Student = lazy(() => import('./pages/Student'));
const College = lazy(() => import('./pages/College'));
const Industry = lazy(() => import('./pages/Industry'));
const Login = lazy(() => import('./pages/Login'));
const Register = lazy(() => import('./pages/Register'));
const Landing = lazy(() => import('./pages/Landing'));
const CertificateVerifyPage = lazy(() => import('./pages/CertificateVerifyPage'));
const EvidencePacketView = lazy(() => import('./pages/EvidencePacketView'));
const Admin = lazy(() => import('./pages/Admin'));
const Faculty = lazy(() => import('./pages/Faculty'));
const NotFound = lazy(() => import('./pages/NotFound'));

import {
    getCurrentUser,
    getMe,
    getToken,
    clearAuth,
    onAuthChanged
} from './lib/api';

import './index.css';


/*
 * ============================================================
 * AUTH STATE
 * ============================================================
 */

function useAuth() {
    const [sessionError, setSessionError] = useState('');

    const [user, setUser] = useState(
        () => getCurrentUser()
    );

    const [loading, setLoading] = useState(
        () => Boolean(getToken())
    );


    useEffect(() => {

        let mounted = true;


        /*
         * Validate the currently stored session
         */
        async function validateSession() {

            const token = getToken();


            if (!token) {

                if (mounted) {
                    setUser(null);
                    setLoading(false);
                    setSessionError('');
                }

                return;
            }


            /*
             * While validating, keep the current user if one
             * already exists. This prevents unnecessary redirects.
             */
            if (mounted) {
                setLoading(true);
                setSessionError('');
            }


            try {

                const result = await getMe();


                if (!mounted || token !== getToken()) {
                    return;
                }


                const authenticatedUser =
                    result?.user ||
                    result;


                if (
                    authenticatedUser &&
                    authenticatedUser.role
                ) {

                    setUser(
                        authenticatedUser
                    );

                } else {

                    clearAuth();
                    setUser(null);
                }


            } catch (error) {

                console.warn(
                    'Session validation failed:',
                    error
                );


                if (mounted && token === getToken()) {
                    if (error.status === 401) {
                        clearAuth();
                        setUser(null);
                    } else {
                        setSessionError('We could not verify your session. Please retry when the service is available.');
                    }
                }


            } finally {

                if (mounted && token === getToken()) {
                    setLoading(false);
                }
            }
        }


        /*
         * Initial session check
         */
        validateSession();


        /*
         * ======================================================
         * AUTH CHANGE LISTENER
         * ======================================================
         *
         * login/register calls saveAuth().
         *
         * api.js dispatches:
         *
         *     skillbridge-auth-changed
         *
         * This listener immediately updates App.jsx.
         */

        const handleAuthChanged = async () => {

            if (!mounted) {
                return;
            }


            const token = getToken();


            /*
             * User logged out
             */
            if (!token) {

                setUser(null);
                setLoading(false);
                setSessionError('');

                return;
            }


            /*
             * New login / registration detected
             */
            setLoading(true);
            setSessionError('');


            try {

                const result =
                    await getMe();


                if (!mounted || token !== getToken()) {
                    return;
                }


                const authenticatedUser =
                    result?.user ||
                    result;


                if (
                    authenticatedUser &&
                    authenticatedUser.role
                ) {

                    setUser(
                        authenticatedUser
                    );

                } else {

                    clearAuth();
                    setUser(null);
                }


            } catch (error) {

                console.warn(
                    'Authentication refresh failed:',
                    error
                );


                if (mounted && token === getToken()) {
                    if (error.status === 401) {
                        clearAuth();
                        setUser(null);
                    } else {
                        setSessionError('We could not verify your session. Please retry when the service is available.');
                    }
                }


            } finally {

                if (mounted && token === getToken()) {
                    setLoading(false);
                }
            }
        };


        /*
         * Subscribe to authentication changes
         */
        const unsubscribe =
            onAuthChanged(
                handleAuthChanged
            );


        /*
         * Cleanup
         */
        return () => {

            mounted = false;

            if (
                typeof unsubscribe ===
                'function'
            ) {
                unsubscribe();
            }
        };

    }, []);


    return {
        user,
        loading,
        sessionError,
        setUser
    };
}


/*
 * ============================================================
 * AUTH LOADING
 * ============================================================
 */

function AuthLoading() {

    return (
        <main className="min-h-screen bg-paper flex items-center justify-center px-4">

            <div className="text-center">

                <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-ink text-white font-bold text-xl mb-4">
                    SB
                </div>

                <h1 className="text-xl font-semibold text-ink">
                    SkillBridge AI
                </h1>

                <p className="text-sm text-muted mt-2">
                    Checking your session...
                </p>

            </div>

        </main>
    );
}


/*
 * ============================================================
 * PROTECTED ROUTE
 * ============================================================
 */

function ProtectedRoute({
    user,
    loading,
    sessionError,
    children
}) {

    const location =
        useLocation();


    if (loading) {
        return <AuthLoading />;
    }

    if (sessionError) {
        return <main className="min-h-screen bg-paper flex flex-col gap-4 items-center justify-center px-6 text-center">
            <p role="alert">{sessionError}</p>
            <button type="button" className="rounded-lg bg-ink text-white px-5 py-3" onClick={() => window.location.reload()}>Retry session check</button>
        </main>;
    }


    if (!user) {

        return (
            <Navigate
                to="/login"
                state={{
                    from: location
                }}
                replace
            />
        );
    }


    return children;
}


/*
 * ============================================================
 * LOGIN ROUTE
 * ============================================================
 */

function LoginRoute() {

    return <Login />;
}


/*
 * ============================================================
 * REGISTER ROUTE
 * ============================================================
 */

function RegisterRoute() {

    return <Register />;
}


/*
 * ============================================================
 * ROLE ROUTE
 * ============================================================
 */

function RoleRoute({
    role,
    user,
    children
}) {

    if (!user) {

        return (
            <Navigate
                to="/login"
                replace
            />
        );
    }


    /*
     * Prevent a student from opening /industry
     * and prevent an industry account from opening /student.
     */
    if (
        String(user.role)
            .toLowerCase() !==
        String(role)
            .toLowerCase()
    ) {

        return (
            <Navigate
                to={`/${user.role}`}
                replace
            />
        );
    }


    return children;
}


/*
 * ============================================================
 * HOME
 * ============================================================
 */

function HomeRedirect() {

    return (
        <Navigate
            to="/login"
            replace
        />
    );
}


/*
 * ============================================================
 * STUDENT
 * ============================================================
 */

function StudentRoute({ user }) {

    const { section } =
        useParams();


    return (
        <RoleRoute
            role="student"
            user={user}
        >

            {(!section || section === 'journey') ? <StudentJourney /> : section === 'assessments' ? <AssessmentCenter /> : <Student section={section || 'dashboard'} />}

        </RoleRoute>
    );
}


/*
 * ============================================================
 * COLLEGE
 * ============================================================
 */

function CollegeRoute({ user }) {

    const { section } =
        useParams();


    return (
        <RoleRoute
            role="college"
            user={user}
        >

            <College
                section={
                    section ||
                    'curriculum'
                }
            />

        </RoleRoute>
    );
}


/*
 * ============================================================
 * INDUSTRY
 * ============================================================
 */

function IndustryRoute({ user }) {

    const { section } =
        useParams();


    return (
        <RoleRoute
            role="industry"
            user={user}
        >

            <Industry
                section={
                    section ||
                    'talent'
                }
            />

        </RoleRoute>
    );
}

function AdminRoute({ user }) {

    const { section } =
        useParams();


    return (
        <RoleRoute
            role="admin"
            user={user}
        >

            <Admin
                section={
                    section ||
                    'overview'
                }
            />

        </RoleRoute>
    );
}

function FacultyRoute({ user }) {

    const { section } =
        useParams();


    return (
        <RoleRoute
            role="faculty"
            user={user}
        >

            <Faculty
                section={
                    section ||
                    'overview'
                }
            />

        </RoleRoute>
    );
}


/*
 * ============================================================
 * APP
 * ============================================================
 */

export default function App() {

    const {
        user,
        loading,
        sessionError,
        setUser
    } = useAuth();


    return (
        <ErrorBoundary>
            <BrowserRouter>

                <Suspense
                    fallback={
                        <div className="min-h-screen flex items-center justify-center bg-paper text-slate-500 text-sm">
                            Loading SkillBridge...
                        </div>
                    }
                >
                    <Routes>

                    {/* ==================================================
                        PUBLIC ROUTES
                    ================================================== */}

                    <Route
                        path="/"
                        element={
                            <Landing />
                        }
                    />

                    <Route
                        path="/verify"
                        element={
                            <CertificateVerifyPage />
                        }
                    />

                    <Route
                        path="/verify/:code"
                        element={
                            <CertificateVerifyPage />
                        }
                    />

                    <Route
                        path="/evidence/:token"
                        element={
                            <EvidencePacketView />
                        }
                    />

                    <Route
                        path="/login"
                        element={
                            <LoginRoute />
                        }
                    />

                    <Route
                        path="/register"
                        element={
                            <RegisterRoute />
                        }
                    />


                    {/* ==================================================
                        PROTECTED APPLICATION
                    ================================================== */}

                    <Route
                        element={
                            <ProtectedRoute
                                user={user}
                                loading={loading}
                                sessionError={sessionError}
                            >

                                <Layout
                                    onLogout={() => {

                                        clearAuth();

                                        setUser(null);
                                    }}
                                />

                            </ProtectedRoute>
                        }
                    >

                        {/* ==================================================
                            ROOT
                        ================================================== */}

                        <Route
                            path="/app"
                            element={
                                <HomeRedirect />
                            }
                        />


                        {/* ==================================================
                            STUDENT
                        ================================================== */}

                        <Route
                            path="/student"
                            element={
                                <StudentRoute
                                    user={user}
                                />
                            }
                        />

                        <Route
                            path="/student/:section"
                            element={
                                <StudentRoute
                                    user={user}
                                />
                            }
                        />


                        {/* ==================================================
                            COLLEGE
                        ================================================== */}

                        <Route
                            path="/college"
                            element={
                                <CollegeRoute
                                    user={user}
                                />
                            }
                        />

                        <Route
                            path="/college/:section"
                            element={
                                <CollegeRoute
                                    user={user}
                                />
                            }
                        />


                        {/* ==================================================
                            INDUSTRY
                        ================================================== */}

                        <Route
                            path="/industry"
                            element={
                                <IndustryRoute
                                    user={user}
                                />
                            }
                        />

                        <Route
                            path="/industry/:section"
                            element={
                                <IndustryRoute
                                    user={user}
                                />
                            }
                        />

                        {/* ==================================================
                            ADMIN
                        ================================================== */}

                        <Route
                            path="/admin"
                            element={
                                <AdminRoute
                                    user={user}
                                />
                            }
                        />

                        <Route
                            path="/admin/:section"
                            element={
                                <AdminRoute
                                    user={user}
                                />
                            }
                        />

                        {/* ==================================================
                            FACULTY
                        ================================================== */}

                        <Route
                            path="/faculty"
                            element={
                                <FacultyRoute
                                    user={user}
                                />
                            }
                        />

                        <Route
                            path="/faculty/:section"
                            element={
                                <FacultyRoute
                                    user={user}
                                />
                            }
                        />

                    </Route>


                    {/* ==================================================
                        UNKNOWN ROUTES
                    ================================================== */}

                    <Route
                        path="*"
                        element={
                            <NotFound user={user} />
                        }
                    />

                    </Routes>
                </Suspense>

            </BrowserRouter>
        </ErrorBoundary>
    );
}

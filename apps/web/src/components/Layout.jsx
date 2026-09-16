import {
    NavLink,
    Outlet,
    useNavigate
} from 'react-router-dom';

import {
    UserRound,
    LayoutDashboard,
    BrainCircuit,
    FileText,
    GraduationCap,
    Network,
    ClipboardCheck,
    Search,
    MessageCircle,
    BookOpen,
    LogOut,
    Menu,
    X,
    Rocket,
    Target,
    Trophy,
    TrendingUp,
    Lightbulb,
    Users,
    BriefcaseBusiness,
    MessageSquare,
    AlertTriangle
} from 'lucide-react';

import {
    getCurrentUser,
    logout
} from '../lib/api';

import { useState } from 'react';


/*
 * ============================================================
 * SKILLBRIDGE AI
 * MAIN APPLICATION LAYOUT
 * ============================================================
 *
 * Roles:
 *   Student
 *   College
 *   Industry
 *
 * The layout intentionally keeps the existing routing structure
 * and adds the Early Warning System to the College workspace.
 * ============================================================
 */


/*
 * ============================================================
 * ROLE NAVIGATION
 * ============================================================
 */

const groups = {

    /*
     * ========================================================
     * STUDENT
     * ========================================================
     */

    student: [

        [
            'dashboard',
            'Dashboard',
            LayoutDashboard
        ],

        [
            'profile',
            'Career Profile',
            UserRound
        ],

        [
            'skills',
            'My Skills',
            BrainCircuit
        ],

        [
            'learn',
            'Learning Roadmap',
            BookOpen
        ],

        [
            'graph',
            'Skill Graph',
            Network
        ],

        [
            'assessments',
            'Assessments',
            ClipboardCheck
        ],

        [
            'resume',
            'Resume Analyzer',
            FileText
        ],

        [
            'mentor',
            'AI Career Mentor',
            MessageCircle
        ],

        [
            'projects',
            'Project Lab',
            Rocket
        ],

        [
            'simulator',
            'Career Simulator',
            Target
        ],

        [
            'achievements',
            'Achievements',
            Trophy
        ]

    ],


    /*
     * ========================================================
     * COLLEGE
     * ========================================================
     */

    college: [

        [
            'dashboard',
            'Dashboard',
            LayoutDashboard
        ],

        [
            'curriculum',
            'Curriculum Alignment',
            GraduationCap
        ],

        [
            'whatif',
            'Curriculum What-if',
            Target
        ],

        [
            'demand',
            'Industry Demand',
            BrainCircuit
        ],

        [
            'emerging',
            'Emerging Skills',
            TrendingUp
        ],

        [
            'gaps',
            'Skill Gap Insights',
            Lightbulb
        ],

        [
            'placements',
            'Placement Outcomes',
            BriefcaseBusiness
        ],

        [
            'talent',
            'Talent Pipeline',
            Users
        ],

        [
            'feedback',
            'Employer Feedback',
            MessageSquare
        ],
        [
            'early-warning',
            'Early Warning System',
            AlertTriangle
        ],
        [
            'curriculum-actions',
            'Curriculum Action Center',
            Target
        ],
        [
            'heatmap',
            'District Skill Heatmap',
            Network
        ]

    ],


    /*
     * ========================================================
     * INDUSTRY
     * ========================================================
     */

    industry: [

        [
            'talent',
            'Overview',
            LayoutDashboard
        ],

        [
            'jobs',
            'Job Postings',
            FileText
        ],
        [
            'hiring-map',
            'Hiring Opportunity Map',
            Network
        ],
        [
            'demand',
            'Skill Demand',
            BrainCircuit
        ],

        [
            'emerging',
            'Emerging Skills',
            Rocket
        ],

        [
            'districts',
            'District Intelligence',
            Network
        ],

        [
            'search',
            'Verified Talent',
            Search
        ],

        [
            'connect',
            'College Connections',
            MessageCircle
        ],

        [
            'feedback',
            'Employer Feedback',
            ClipboardCheck
        ],

        [
            'assist',
            'AI Copilot',
            BrainCircuit
        ]

    ]

};


/*
 * ============================================================
 * ROLE LABEL
 * ============================================================
 */

function getRoleLabel(role) {

    if (role === 'student') {
        return 'Student';
    }

    if (role === 'college') {
        return 'College';
    }

    if (role === 'industry') {
        return 'Industry';
    }

    return 'Workspace';
}


/*
 * ============================================================
 * ROLE DESCRIPTION
 * ============================================================
 */

function getRoleDescription(role) {

    if (role === 'student') {
        return 'Career growth workspace';
    }

    if (role === 'college') {
        return 'Academic intelligence workspace';
    }

    if (role === 'industry') {
        return 'Talent intelligence workspace';
    }

    return 'Skill intelligence workspace';
}


/*
 * ============================================================
 * NAVIGATION ITEM
 * ============================================================
 */

function NavigationItem({
    role,
    id,
    label,
    Icon,
    onNavigate
}) {

    return (

        <NavLink
            to={`/${role}/${id}`}
            onClick={onNavigate}
            className={({ isActive }) =>
                [
                    'flex items-center gap-3',
                    'px-3 py-2.5',
                    'rounded-xl',
                    'text-sm font-medium',
                    'transition-all duration-200',

                    isActive
                        ? 'bg-teal/20 text-white font-semibold shadow-sm border border-teal/30'
                        : 'text-slate-300 hover:bg-white/10 hover:text-white'

                ].join(' ')
            }
        >

            <Icon
                size={17}
                strokeWidth={2}
                className="shrink-0"
            />

            <span className="truncate leading-normal">
                {label}
            </span>

        </NavLink>

    );
}


/*
 * ============================================================
 * LAYOUT
 * ============================================================
 */

export default function Layout({
    onLogout
}) {

    const navigate = useNavigate();

    const [
        mobileOpen,
        setMobileOpen
    ] = useState(false);

    const user =
        getCurrentUser();

    const role =
        user?.role || 'student';

    const roleItems =
        groups[role] || [];


    /*
     * ========================================================
     * LOGOUT
     * ========================================================
     */

    const handleLogout = () => {

        logout();

        if (onLogout) {
            onLogout();
        }

        setMobileOpen(false);

        navigate(
            '/login',
            {
                replace: true
            }
        );

    };


    /*
     * ========================================================
     * NAVIGATION
     * ========================================================
     */

    const handleNavigation = () => {

        setMobileOpen(false);

    };


    /*
     * ========================================================
     * SIDEBAR CONTENT
     * ========================================================
     */

    const SidebarContent = () => (

        <div className="h-full flex flex-col">

            {/* ================================================
                BRAND
               ================================================= */}

            <div className="mb-7">

                <div className="text-2xl display font-semibold text-white tracking-tight">

                    SkillBridge

                    <span className="text-amber">
                        .
                    </span>

                </div>

                <p className="text-xs text-slate-400 mt-1 leading-normal font-normal">
                    AI-powered skill intelligence
                </p>

            </div>


            {/* ================================================
                CURRENT ROLE
               ================================================= */}

            <div className="
                rounded-xl
                bg-white/5
                border
                border-white/10
                px-3
                py-3
                mb-6
            ">

                <div className="flex items-center gap-2.5">

                    <div className="
                        w-8
                        h-8
                        rounded-lg
                        bg-teal/20
                        flex
                        items-center
                        justify-center
                        shrink-0
                    ">

                        <UserRound
                            size={16}
                            className="text-teal"
                        />

                    </div>

                    <div className="min-w-0 flex-1">

                        <p className="
                            text-xs
                            font-semibold
                            text-white
                            truncate
                            leading-snug
                        ">
                            {getRoleLabel(role)}
                        </p>

                        <p className="
                            text-xs
                            text-slate-400
                            truncate
                            leading-snug
                            mt-0.5
                        ">
                            {getRoleDescription(role)}
                        </p>

                    </div>

                </div>

            </div>


            {/* ================================================
                NAVIGATION
               ================================================= */}

            <nav className="
                flex-1
                overflow-y-auto
                pr-1
            ">

                <p className="
                    text-xs
                    font-semibold
                    uppercase
                    tracking-wider
                    text-slate-400
                    px-3
                    mb-2.5
                ">
                    Workspace
                </p>


                <div className="space-y-1">

                    {roleItems.map(
                        ([
                            id,
                            label,
                            Icon
                        ]) => (

                            <NavigationItem
                                key={id}
                                role={role}
                                id={id}
                                label={label}
                                Icon={Icon}
                                onNavigate={
                                    handleNavigation
                                }
                            />

                        )
                    )}

                </div>

            </nav>


            {/* ================================================
                USER / LOGOUT
               ================================================= */}

            <div className="
                pt-4
                mt-4
                border-t
                border-white/10
            ">

                <div className="mb-3 px-2">

                    <p className="
                        text-xs
                        font-medium
                        text-white
                        truncate
                        leading-snug
                    ">
                        {user?.name ||
                            'SkillBridge User'}
                    </p>

                    <p className="
                        text-xs
                        text-slate-400
                        truncate
                        mt-0.5
                        leading-snug
                    ">
                        {user?.email || ''}
                    </p>

                </div>


                <button
                    type="button"
                    onClick={handleLogout}
                    className="
                        w-full
                        flex
                        items-center
                        justify-center
                        gap-2
                        px-3
                        py-2.5
                        rounded-xl
                        text-sm
                        font-medium
                        text-slate-300
                        hover:text-white
                        hover:bg-white/10
                        transition-all
                        duration-200
                    "
                >

                    <LogOut
                        size={16}
                        strokeWidth={2}
                    />

                    Sign out

                </button>


                <p className="
                    text-xs
                    text-slate-500
                    leading-relaxed
                    mt-4
                    px-2
                ">
                    SkillBridge AI · Intelligent career ecosystem
                </p>

            </div>

        </div>

    );


    /*
     * ============================================================
     * MAIN LAYOUT
     * ============================================================
     */

    return (

        <div className="
            min-h-screen
            flex
            bg-paper
        ">


            {/* ==================================================
                DESKTOP SIDEBAR
               ================================================== */}

            <aside
                className="
                    hidden
                    md:flex
                    md:sticky
                    md:top-0
                    md:h-screen
                    w-64
                    shrink-0
                    bg-ink
                    text-white
                    p-5
                    flex-col
                "
            >

                <SidebarContent />

            </aside>


            {/* ==================================================
                MOBILE OVERLAY
               ================================================== */}

            {mobileOpen && (

                <div
                    className="
                        fixed
                        inset-0
                        z-40
                        bg-black/60
                        backdrop-blur-sm
                        md:hidden
                        pointer-events-auto
                        touch-none
                    "
                    onClick={(e) => {
                        e.stopPropagation();
                        setMobileOpen(false);
                    }}
                    onTouchMove={(e) => {
                        e.preventDefault();
                    }}
                    aria-hidden="true"
                />

            )}


            {/* ==================================================
                MOBILE SIDEBAR
               ================================================== */}

            <aside
                className={`
                    fixed
                    inset-y-0
                    left-0
                    z-50
                    w-72
                    bg-ink
                    text-white
                    p-5
                    transform
                    transition-transform
                    duration-300
                    md:hidden
                    pointer-events-auto
                    shadow-2xl

                    ${mobileOpen
                        ? 'translate-x-0'
                        : '-translate-x-full'
                    }
                `}
                onClick={(e) => e.stopPropagation()}
            >

                <div className="
                    flex
                    justify-end
                    mb-2
                ">

                    <button
                        type="button"
                        onClick={() =>
                            setMobileOpen(false)
                        }
                        className="
                            p-2
                            rounded-lg
                            text-white/60
                            hover:text-white
                            hover:bg-white/10
                        "
                        aria-label="Close navigation"
                    >

                        <X size={20} />

                    </button>

                </div>


                <SidebarContent />

            </aside>


            {/* ==================================================
                MAIN
               ================================================== */}

            <main className="
                flex-1
                min-w-0
            ">


                {/* ==================================================
                    MOBILE HEADER
                   ================================================== */}

                <header
                    className="
                        md:hidden
                        sticky
                        top-0
                        z-30
                        bg-ink
                        text-white
                        px-4
                        py-3
                        border-b
                        border-white/10
                    "
                >

                    <div className="
                        flex
                        items-center
                        justify-between
                    ">


                        <div className="
                            flex
                            items-center
                            gap-3
                        ">

                            <button
                                type="button"
                                onClick={() =>
                                    setMobileOpen(true)
                                }
                                className="
                                    p-2
                                    rounded-lg
                                    text-white/70
                                    hover:text-white
                                    hover:bg-white/10
                                "
                                aria-label="Open navigation menu"
                                aria-expanded={mobileOpen}
                                aria-controls="mobile-navigation"
                            >

                                <Menu size={20} />

                            </button>


                            <div>

                                <div className="
                                    text-xl
                                    display
                                    font-semibold
                                ">

                                    SkillBridge

                                    <span className="text-amber">
                                        .
                                    </span>

                                </div>

                                <p className="
                                    text-xs
                                    font-medium
                                    text-slate-400
                                ">
                                    {getRoleLabel(role)}
                                </p>

                            </div>

                        </div>


                        <button
                            type="button"
                            onClick={handleLogout}
                            className="
                                p-2
                                rounded-lg
                                text-white/60
                                hover:text-white
                                hover:bg-white/10
                            "
                            aria-label="Sign out"
                        >

                            <LogOut size={19} />

                        </button>

                    </div>

                </header>


                {/* ==================================================
                    PAGE CONTENT
                   ================================================== */}

                <div className="workspace-content">
                    <Outlet />
                </div>

            </main>

        </div>

    );

}

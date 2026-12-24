import {NavLink,Outlet,useNavigate,useLocation,Link} from 'react-router-dom';
import {UserRound,LayoutDashboard,BrainCircuit,FileText,GraduationCap,Network,ClipboardCheck,Search,MessageCircle,BookOpen,LogOut,Menu,X,Rocket,Target,Trophy,TrendingUp,Lightbulb,Users,BriefcaseBusiness,MessageSquare,AlertTriangle,Layers3,ChevronRight,ArrowUpRight,Download,Code2,Award,Flame,Bell,LifeBuoy,ShieldCheck,Building2,Video,FolderGit2,Calendar} from 'lucide-react';
import {getCurrentUser,logout} from '../lib/api';
import {useState,useEffect,useRef} from 'react';
import KeyboardShortcuts from './KeyboardShortcuts';
import LanguageSelector from './LanguageSelector';
import NotificationBell from './NotificationBell';
import AsyncJobsDrawer from './AsyncJobsDrawer';
import StudentCopilot from './student/StudentCopilot';
import './workspace-shell.css';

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

        ['journey', 'My Journey', Target],
        ['enrollment', 'College Enrollment', GraduationCap],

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
            'interview',
            'Interview Kit',
            Target
        ],

        [
            'mock-interview',
            'Mock Interview',
            MessageSquare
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
        ],
        ['goals', 'Learning Goals', Target],
        ['recommendations', 'Course & Project Recs', Lightbulb],
        ['resume-studio', 'Resume & ATS Studio', FileText],
        ['interview-analytics', 'Video & Interview Stats', Video],
        ['coding', 'Coding Arena', Code2],
        ['drives', 'Placement Drives', Building2],
        ['mentoring', 'Faculty Mentoring', GraduationCap],
        ['jobs', 'Jobs & Internships', BriefcaseBusiness],
        ['github', 'GitHub Portfolio', FolderGit2],
        ['certificates', 'Certificates & QR', Award],
        ['gamification', 'XP, Streaks & Badges', Flame],
        ['notifications', 'Notifications', Bell],
        ['support', 'Support Tickets', LifeBuoy],

        [
            'reports',
            'Reports & Exports',
            Download
        ]

    ],


    /*
     * ========================================================
     * COLLEGE
     * ========================================================
     */

    college: [
        ['enrollment', 'Student Enrollment', Users],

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
            'project-reviews',
            'Project Reviews & Pilot',
            Target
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
        ],
        ['drives', 'Placement Drives', Building2],
        ['partners', 'Company Partners', BriefcaseBusiness],
        ['integrations', 'Webhooks & Connectors', Layers3],
        ['notifications', 'Notifications', Bell],
        ['support', 'Support Tickets', LifeBuoy],
        [
            'reports',
            'Reports & Exports',
            Download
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
        ],
        ['pipeline', 'Recruiter Pipeline', Users],
        ['workforce', 'Workforce Analytics', TrendingUp],
        ['talent-discovery', 'Talent Discovery', Search],
        ['notifications', 'Notifications', Bell],
        ['support', 'Support Tickets', LifeBuoy],

        [
            'reports',
            'Reports & Exports',
            Download
        ]

    ],

    admin: [
        ['overview', 'Super Admin Console', ShieldCheck],
        ['audit', 'Audit & Compliance', ClipboardCheck],
        ['workers', 'Workers & Queues', Layers3],
        ['notifications', 'Notifications', Bell],
        ['support', 'Support Tickets', LifeBuoy]
    ],

    faculty: [
        ['overview', 'Faculty Overview', GraduationCap],
        ['students', 'Assigned Students', Users],
        ['reviews', 'Student Review', ClipboardCheck],
        ['annotations', 'Annotations', MessageSquare],
        ['remediation', 'Remediation Tasks', BookOpen],
        ['drift', 'Cohort Drift', AlertTriangle],
        ['office-hours', 'Office Hours', Calendar],
        ['notifications', 'Notifications', Bell],
        ['support', 'Support Tickets', LifeBuoy]
    ]

};

function category(role,key){
 if(role==='student')return ['dashboard','journey','profile','goals'].includes(key)?'Overview':['skills','learn','graph','assessments','recommendations','coding'].includes(key)?'Learn & practise':['notifications','support','reports'].includes(key)?'Workspace & exports':'Build your career';
 if(role==='college')return ['dashboard','curriculum','whatif','demand','emerging','gaps'].includes(key)?'Academic planning':['notifications','support','reports'].includes(key)?'Workspace & exports':'Students & outcomes';
 if(role==='admin')return ['notifications','support'].includes(key)?'Communications':'Platform governance';
 if(role==='faculty')return ['notifications','support'].includes(key)?'Communications':['office-hours'].includes(key)?'Mentoring':'Faculty workspace';
 return ['dashboard','talent','jobs','demand','workforce'].includes(key)?'Workforce planning':['notifications','support','reports'].includes(key)?'Workspace & exports':'Discover & connect';
}
export default function Layout({onLogout}){
 const navigate=useNavigate(),location=useLocation();
 const [mobileOpen,setMobileOpen]=useState(false),[search,setSearch]=useState('');
 const panel=useRef(null),menu=useRef(null),searchInput=useRef(null);
 const user=getCurrentUser(),role=user?.role||'student',items=groups[role]||[];
 const roleLabel=role.charAt(0).toUpperCase()+role.slice(1);
 const active=location.pathname.split('/')[2]||(role==='student'?'journey':role==='college'?'curriculum':role==='admin'?'overview':role==='faculty'?'overview':'talent');
 const pageLabel=items.find(([key])=>key===active)?.[1]||'Workspace';
 const demo=['studentdemo@skillbridge.com','collegedemo@skillbridge.com','industrydemo@skillbridge.com'].includes(user?.email);
 const home=role==='student'?'/student/journey':role==='college'?'/college/dashboard':role==='admin'?'/admin/overview':role==='faculty'?'/faculty/overview':'/industry/talent';
 const closeMenu=()=>{setMobileOpen(false);menu.current?.focus();};
 useEffect(()=>{
  if(!mobileOpen)return;
  const previous=document.body.style.overflow;document.body.style.overflow='hidden';searchInput.current?.focus();
  const handler=e=>{
   if(e.key==='Escape'){setMobileOpen(false);menu.current?.focus();}
   if(e.key==='Tab'){
    const nodes=[...panel.current.querySelectorAll('a,button,input')].filter(n=>!n.disabled&&n.getClientRects().length);
    const first=nodes[0],last=nodes.at(-1);
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}
    else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}
   }
  };
  document.addEventListener('keydown',handler);return()=>{document.body.style.overflow=previous;document.removeEventListener('keydown',handler);};
 },[mobileOpen]);
 const [signOutError,setSignOutError]=useState('');
 const [signingOut,setSigningOut]=useState(false);
 const signOut=async()=>{if(signingOut)return;setSigningOut(true);setSignOutError('');try{if(await logout()){onLogout?.();setMobileOpen(false);navigate('/login',{replace:true});}}catch(error){setSignOutError(error.message||'Unable to sign out securely. Please retry.');}finally{setSigningOut(false);}};
 const filtered=items.filter(([,label])=>label.toLowerCase().includes(search.toLowerCase().trim()));
 const sections=[...new Set(filtered.map(([key])=>category(role,key)))];
 return <div className="product-workspace">
  <a className="workspace-skip" href="#workspace-main">Skip to content</a>
  {signOutError&&<div role="alert">{signOutError}</div>}
  {mobileOpen&&<button className="workspace-scrim" aria-label="Close navigation overlay" onClick={closeMenu}/>}
  <aside ref={panel} id="workspace-navigation" className={'product-sidebar'+(mobileOpen?' is-open':'')} aria-label="Workspace navigation">
   <Link to={home} className="workspace-brand" onClick={()=>setMobileOpen(false)}><span><Layers3 size={21}/></span>SkillBridge<span className="workspace-brand-dot">.</span></Link>
   <button className="workspace-close" aria-label="Close navigation" onClick={closeMenu}><X size={19}/></button>
   <div className="workspace-role"><span className="workspace-role-icon">{role==='student'||role==='faculty'?<GraduationCap size={19}/>:role==='college'?<BookOpen size={19}/>:<BriefcaseBusiness size={19}/>}</span><div><strong>{roleLabel} workspace</strong><span>{role==='student'?'Your next chapter starts here':role==='college'?'Learning meets opportunity':role==='faculty'?'Mentoring meets readiness':'Skills meet opportunity'}</span></div></div>
   <label className="workspace-search"><Search size={15}/><input ref={searchInput} value={search} onChange={e=>setSearch(e.target.value)} placeholder="Find a page…" aria-label="Find a workspace page"/>{search&&<button onClick={()=>setSearch('')} aria-label="Clear page search"><X size={13}/></button>}</label>
   <nav className="workspace-navigation" aria-label="Primary">{sections.map(section=><div className="workspace-nav-group" key={section}><h2>{section}</h2>{filtered.filter(([key])=>category(role,key)===section).map(([key,label,Icon])=><NavLink key={key} to={'/'+role+'/'+key} className={()=>'workspace-nav-link'+(active===key?' is-active':'')} onClick={()=>{setMobileOpen(false);setSearch('');}}><Icon size={17}/><span>{label}</span>{active===key&&<span className="workspace-active-dot"/>}</NavLink>)}</div>)}{!filtered.length&&<p className="workspace-no-pages">No matching pages. Try “skills” or clear your search.</p>}</nav>
   <div className="workspace-account"><span className="workspace-avatar">{String(user?.name||roleLabel).split(' ').map(n=>n[0]).join('').slice(0,2).toUpperCase()}</span><div><strong>{user?.name||roleLabel}</strong><span>{demo?'Demonstration account':roleLabel+' account'}</span></div><button onClick={signOut} aria-label="Sign out" title="Sign out"><LogOut size={17}/></button></div>
  </aside>
  <div className="workspace-body"><header className="workspace-topbar"><div><button ref={menu} className="workspace-menu" aria-label="Open navigation menu" aria-expanded={mobileOpen} aria-controls="workspace-navigation" onClick={()=>setMobileOpen(true)}><Menu size={20}/></button><span>{roleLabel} workspace</span><ChevronRight size={13}/><strong>{pageLabel}</strong></div><div className="flex items-center gap-3"><LanguageSelector compact/><AsyncJobsDrawer/><NotificationBell onOpenAll={()=>navigate('/'+role+'/notifications')}/><Link to={role==='student'?'/student/profile':home} className="workspace-top-link">{role==='student'?'My profile':'Workspace home'}<ArrowUpRight size={14}/></Link></div></header>
   {demo&&<div className="workspace-demo-bar"><span>DEMO WORKSPACE</span> You’re exploring a sample account. Records here are not real pilot results.<Link to="/register">Create your account <ArrowUpRight size={12}/></Link></div>}
   <main id="workspace-main" tabIndex={-1} className="workspace-content"><KeyboardShortcuts/><Outlet/></main>
   {role==='student'&&<StudentCopilot navigate={navigate}/>}
  </div>
 </div>;
}

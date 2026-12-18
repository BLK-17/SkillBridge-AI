import { query as defaultQuery } from '../db.js';

export const SUPPORTED_LOCALES = ['en', 'te', 'hi', 'mr'];

export const REPORT_LOCALE_META = {
    en: { code: 'en', intlLocale: 'en-IN', name: 'English', nativeName: 'English' },
    te: { code: 'te', intlLocale: 'te-IN', name: 'Telugu', nativeName: 'తెలుగు' },
    hi: { code: 'hi', intlLocale: 'hi-IN', name: 'Hindi', nativeName: 'हिन्दी' },
    mr: { code: 'mr', intlLocale: 'mr-IN', name: 'Marathi', nativeName: 'मराठी' }
};

export function normalizeLocale(input) {
    const raw = String(input || 'en').trim().toLowerCase();
    const base = raw.split(/[-_]/)[0];
    return SUPPORTED_LOCALES.includes(base) ? base : 'en';
}

export const REPORT_LABELS = {
    en: {
        localeDisplay: 'English (en-IN)',
        generatedAt: 'Generated At',
        reportLocale: 'Report Locale',
        dataSource: 'Data Source',
        statusLabels: {
            covered: 'Covered',
            partially_covered: 'Partially Covered',
            not_covered: 'Not Covered',
            completed: 'Completed',
            active: 'Active',
            in_progress: 'In Progress',
            draft: 'Draft',
            placed: 'Placed',
            internship: 'Internship',
            offer: 'Offer',
            approved: 'Approved',
            pending: 'Pending'
        },
        student: {
            templateTitle: 'Student Career & Readiness Report',
            templateDescription: 'Skills readiness, target-role gaps, assessment scores, mock interview performance, and roadmap progress.',
            subtitle: 'Comprehensive readiness, skill gaps, assessments, and roadmap summary',
            sheetName: 'Student Career Readiness',
            meta: {
                studentName: 'Student Name',
                email: 'Email',
                targetRole: 'Target Role',
                degreeBranch: 'Degree & Branch',
                academicPeriod: 'Academic Period',
                weeklyCommitment: 'Weekly Study Hours',
                skillReadiness: 'Skill Readiness',
                assessmentsCompleted: 'Assessments Completed'
            },
            sections: {
                summaryHeading: 'Readiness Summary',
                summaryText: 'Metrics below are computed directly from recorded user skills, assessments, mock interviews, and adaptive roadmap progress.',
                skillsHeading: 'Recorded Skills & Proficiency Gaps',
                assessmentsHeading: 'Assessment & Interview History',
                roadmapHeading: 'Roadmap & Placement Outcomes'
            },
            columns: {
                skill: 'Skill',
                category: 'Category',
                currentLevel: 'Current Level (%)',
                targetLevel: 'Target Level (%)',
                gap: 'Skill Gap (%)',
                confidence: 'Confidence (%)',
                source: 'Source',
                assessmentName: 'Assessment / Interview',
                type: 'Record Type',
                score: 'Score',
                date: 'Date'
            }
        },
        college: {
            templateTitle: 'College Placement & Curriculum Alignment Report',
            templateDescription: 'Institutional curriculum coverage against live industry skill demand, skill gaps, student enrollments, and placement outcomes.',
            subtitle: 'Institutional curriculum alignment, demand gaps, and placement overview',
            sheetName: 'Curriculum Alignment',
            meta: {
                institution: 'Institution',
                institutionCode: 'Institution Code',
                department: 'Department',
                coursesCount: 'Total Courses',
                mappedSkillsCount: 'Mapped Skills',
                alignmentScore: 'Curriculum Alignment',
                enrolledStudents: 'Approved Enrollments',
                placedOutcomes: 'Recorded Placements'
            },
            sections: {
                summaryHeading: 'Institutional Alignment Summary',
                summaryText: 'Compares mapped college course skills against live industry job postings, demand scores, and recorded placement outcomes.',
                demandHeading: 'Market Demand vs Curriculum Coverage',
                coursesHeading: 'Registered College Courses'
            },
            columns: {
                skill: 'Skill',
                category: 'Category',
                demandScore: 'Demand Score',
                postings: 'Job Postings',
                openings: 'Total Openings',
                courseCount: 'Covering Courses',
                coverageWeight: 'Max Coverage Weight',
                status: 'Coverage Status',
                courses: 'Mapped Courses'
            }
        },
        industry: {
            templateTitle: 'Industry Workforce & Demand Report',
            templateDescription: 'Employer hiring demand, critical skill shortages, growth signals, district opportunities, and college talent alignment.',
            subtitle: 'Live labor market demand, shortage signals, and district workforce trends',
            sheetName: 'Workforce Demand',
            meta: {
                company: 'Organization',
                industrySector: 'Industry Sector',
                activePostings: 'Active Job Postings',
                totalOpenings: 'Total Openings',
                trackedSkills: 'Tracked Skills',
                activeRoles: 'Active Job Roles',
                activeDistricts: 'Active Districts',
                employersCount: 'Hiring Employers'
            },
            sections: {
                summaryHeading: 'Workforce Market Overview',
                summaryText: 'Aggregated from active job postings, employer skill surveys, demand scores, and institutional curriculum supply.',
                skillsHeading: 'High-Demand & Shortage Skills',
                districtsHeading: 'District Hiring Demand Breakdown'
            },
            columns: {
                skill: 'Skill',
                category: 'Category',
                postings: 'Active Postings',
                openings: 'Total Openings',
                demandScore: 'Demand Score',
                growthScore: 'Growth Score',
                shortageScore: 'Shortage Score',
                collegeCourses: 'College Courses',
                coverageStatus: 'Supply Status'
            }
        }
    },
    te: {
        localeDisplay: 'తెలుగు (te-IN)',
        generatedAt: 'రూపొందించిన తేదీ',
        reportLocale: 'భాష / లోకేల్',
        dataSource: 'డేటా మూలం',
        statusLabels: {
            covered: 'కవర్ చేయబడింది',
            partially_covered: 'పాక్షికంగా కవర్',
            not_covered: 'కవర్ కాలేదు',
            completed: 'పూర్తయింది',
            active: 'సక్రియం',
            in_progress: 'ప్రగతిలో ఉంది',
            draft: 'డ్రాఫ్ట్',
            placed: 'ప్లేస్‌మెంట్ పొందారు',
            internship: 'ఇంటర్న్‌షిప్',
            offer: 'ఆఫర్',
            approved: 'ఆమోదించబడింది',
            pending: 'పెండింగ్‌లో ఉంది'
        },
        student: {
            templateTitle: 'విద్యార్థి కెరీర్ మరియు సంసిద్ధత నివేదిక',
            templateDescription: 'నైపుణ్య సంసిద్ధత, లక్ష్య పాత్ర లోపాలు, అసెస్‌మెంట్ స్కోర్లు, మాక్ ఇంటర్వ్యూ మరియు రోడ్‌మ్యాప్ ప్రగతి.',
            subtitle: 'నైపుణ్య సంసిద్ధత, అసెస్‌మెంట్లు మరియు అభ్యాస రోడ్‌మ్యాప్ సారాంశం',
            sheetName: 'విద్యార్థి కెరీర్ నివేదిక',
            meta: {
                studentName: 'విద్యార్థి పేరు',
                email: 'ఇమెయిల్',
                targetRole: 'లక్ష్య ఉద్యోగ పాత్ర',
                degreeBranch: 'డిగ్రీ మరియు విభాగం',
                academicPeriod: 'విద్యా సంవత్సరం',
                weeklyCommitment: 'వారానికి అధ్యయన గంటలు',
                skillReadiness: 'నైపుణ్య సంసిద్ధత',
                assessmentsCompleted: 'పూర్తయిన అసెస్‌మెంట్లు'
            },
            sections: {
                summaryHeading: 'సంసిద్ధత సారాంశం',
                summaryText: 'నమోదు చేసిన నైపుణ్యాలు, అసెస్‌మెంట్లు, మాక్ ఇంటర్వ్యూలు మరియు రోడ్‌మ్యాప్ ప్రగతి ఆధారంగా లెక్కించిన నివేదిక.',
                skillsHeading: 'నైపుణ్యాలు మరియు అంతరాలు',
                assessmentsHeading: 'అసెస్‌మెంట్ మరియు ఇంటర్వ్యూ చరిత్ర',
                roadmapHeading: 'రోడ్‌మ్యాప్ మరియు ప్లేస్‌మెంట్ ఫలితాలు'
            },
            columns: {
                skill: 'నైపుణ్యం',
                category: 'వర్గం',
                currentLevel: 'ప్రస్తుత స్థాయి (%)',
                targetLevel: 'లక్ష్య స్థాయి (%)',
                gap: 'నైపుణ్య అంతరం (%)',
                confidence: 'నమ్మకం (%)',
                source: 'మూలం',
                assessmentName: 'అసెస్‌మెంట్ / ఇంటర్వ్యూ',
                type: 'రకం',
                score: 'స్కోరు',
                date: 'తేదీ'
            }
        },
        college: {
            templateTitle: 'కళాశాల ప్లేస్‌మెంట్ మరియు పాఠ్యప్రణాళిక సమన్వయ నివేదిక',
            templateDescription: 'పరిశ్రమ నైపుణ్య డిమాండ్‌తో కళాశాల కోర్సుల సమన్వయం, నైపుణ్య అంతరాలు మరియు ప్లేస్‌మెంట్ ఫలితాలు.',
            subtitle: 'పాఠ్యప్రణాళిక సమన్వయం, డిమాండ్ అంతరాలు మరియు ప్లేస్‌మెంట్ సారాంశం',
            sheetName: 'పాఠ్యప్రణాళిక సమన్వయం',
            meta: {
                institution: 'సంస్థ పేరు',
                institutionCode: 'సంస్థ కోడ్',
                department: 'విభాగం',
                coursesCount: 'మొత్తం కోర్సులు',
                mappedSkillsCount: 'మ్యాప్ చేసిన నైపుణ్యాలు',
                alignmentScore: 'పాఠ్యప్రణాళిక సమన్వయం',
                enrolledStudents: 'ఆమోదించబడిన విద్యార్థులు',
                placedOutcomes: 'ప్లేస్‌మెంట్ రికార్డులు'
            },
            sections: {
                summaryHeading: 'సంస్థాగత సమన్వయ సారాంశం',
                summaryText: 'కళాశాల కోర్సు నైపుణ్యాలను పరిశ్రమ ఉద్యోగ ప్రకటనలు మరియు ప్లేస్‌మెంట్ డేటాతో పోల్చిన నివేదిక.',
                demandHeading: 'మార్కెట్ డిమాండ్ మరియు కోర్సు కవరేజ్',
                coursesHeading: 'నమోదైన కళాశాల కోర్సులు'
            },
            columns: {
                skill: 'నైపుణ్యం',
                category: 'వర్గం',
                demandScore: 'డిమాండ్ స్కోరు',
                postings: 'ఉద్యోగ ప్రకటనలు',
                openings: 'మొత్తం ఖాళీలు',
                courseCount: 'కవర్ చేసే కోర్సులు',
                coverageWeight: 'కవరేజ్ బరువు',
                status: 'కవరేజ్ స్థితి',
                courses: 'సంబంధిత కోర్సులు'
            }
        },
        industry: {
            templateTitle: 'పరిశ్రమ శ్రామిక శక్తి మరియు డిమాండ్ నివేదిక',
            templateDescription: 'నియామక డిమాండ్, నైపుణ్య కొరత, వృద్ధి సంకేతాలు, జిల్లాల వారీ అవకాశాలు మరియు కళాశాల సరఫరా.',
            subtitle: 'ప్రత్యక్ష మార్కెట్ డిమాండ్, కొరత సంకేతాలు మరియు జిల్లాల వారీ ధోరణులు',
            sheetName: 'పరిశ్రమ డిమాండ్',
            meta: {
                company: 'సంస్థ',
                industrySector: 'పరిశ్రమ రంగం',
                activePostings: 'సక్రియ ఉద్యోగ ప్రకటనలు',
                totalOpenings: 'మొత్తం ఖాళీలు',
                trackedSkills: 'ట్రాక్ చేసిన నైపుణ్యాలు',
                activeRoles: 'సక్రియ ఉద్యోగ పాత్రలు',
                activeDistricts: 'సక్రియ జిల్లాలు',
                employersCount: 'నియామక సంస్థలు'
            },
            sections: {
                summaryHeading: 'శ్రామిక శక్తి మార్కెట్ సారాంశం',
                summaryText: 'సక్రియ ఉద్యోగ ప్రకటనలు, నియామక సర్వేలు మరియు విద్యా సంస్థల సరఫరా ఆధారంగా నివేదిక.',
                skillsHeading: 'అధిక డిమాండ్ మరియు కొరత నైపుణ్యాలు',
                districtsHeading: 'జిల్లాల వారీ నియామక డిమాండ్'
            },
            columns: {
                skill: 'నైపుణ్యం',
                category: 'వర్గం',
                postings: 'ఉద్యోగ ప్రకటనలు',
                openings: 'మొత్తం ఖాళీలు',
                demandScore: 'డిమాండ్ స్కోరు',
                growthScore: 'వృద్ధి స్కోరు',
                shortageScore: 'కొరత స్కోరు',
                collegeCourses: 'కళాశాల కోర్సులు',
                coverageStatus: 'సరఫరా స్థితి'
            }
        }
    },
    hi: {
        localeDisplay: 'हिन्दी (hi-IN)',
        generatedAt: 'निर्माण तिथि',
        reportLocale: 'भाषा / लोकेल',
        dataSource: 'डेटा स्रोत',
        statusLabels: {
            covered: 'शामिल',
            partially_covered: 'आंशिक रूप से शामिल',
            not_covered: 'शामिल नहीं',
            completed: 'पूर्ण',
            active: 'सक्रिय',
            in_progress: 'प्रगति पर',
            draft: 'ड्राफ्ट',
            placed: 'चयनित',
            internship: 'इंटर्नशिप',
            offer: 'प्रस्ताव',
            approved: 'स्वीकृत',
            pending: 'लंबित'
        },
        student: {
            templateTitle: 'छात्र करियर और तत्परता रिपोर्ट',
            templateDescription: 'कौशल तत्परता, लक्ष्य भूमिका अंतर, मूल्यांकन स्कोर, मॉक इंटरव्यू प्रदर्शन और रोडमैप प्रगति।',
            subtitle: 'कौशल तत्परता, अंतर विश्लेषण, मूल्यांकन और रोडमैप सारांश',
            sheetName: 'छात्र करियर तत्परता',
            meta: {
                studentName: 'छात्र का नाम',
                email: 'ईमेल',
                targetRole: 'लक्ष्य भूमिका',
                degreeBranch: 'डिग्री और शाखा',
                academicPeriod: 'शैक्षणिक अवधि',
                weeklyCommitment: 'साप्ताहिक अध्ययन घंटे',
                skillReadiness: 'कौशल तत्परता',
                assessmentsCompleted: 'पूर्ण मूल्यांकन'
            },
            sections: {
                summaryHeading: 'तत्परता सारांश',
                summaryText: 'ये आंकड़े रिकॉर्ड किए गए कौशल, मूल्यांकन, मॉक इंटरव्यू और रोडमैप प्रगति से सीधे गणना किए गए हैं।',
                skillsHeading: 'रिकॉर्ड कौशल और अंतर',
                assessmentsHeading: 'मूल्यांकन और इंटरव्यू इतिहास',
                roadmapHeading: 'रोडमैप और प्लेसमेंट परिणाम'
            },
            columns: {
                skill: 'कौशल',
                category: 'श्रेणी',
                currentLevel: 'वर्तमान स्तर (%)',
                targetLevel: 'लक्ष्य स्तर (%)',
                gap: 'कौशल अंतर (%)',
                confidence: 'विश्वास (%)',
                source: 'स्रोत',
                assessmentName: 'मूल्यांकन / इंटरव्यू',
                type: 'रिकॉर्ड प्रकार',
                score: 'स्कोर',
                date: 'तिथि'
            }
        },
        college: {
            templateTitle: 'कॉलेज प्लेसमेंट और पाठ्यक्रम संरेखण रिपोर्ट',
            templateDescription: 'उद्योग कौशल मांग के विरुद्ध पाठ्यक्रम कवरेज, कौशल अंतर, छात्र नामांकन और प्लेसमेंट परिणाम।',
            subtitle: 'संस्थागत पाठ्यक्रम संरेखण, मांग अंतर और प्लेसमेंट अवलोकन',
            sheetName: 'पाठ्यक्रम संरेखण',
            meta: {
                institution: 'संस्थान',
                institutionCode: 'संस्थान कोड',
                department: 'विभाग',
                coursesCount: 'कुल पाठ्यक्रम',
                mappedSkillsCount: 'मैप किए गए कौशल',
                alignmentScore: 'पाठ्यक्रम संरेखण',
                enrolledStudents: 'स्वीकृत नामांकन',
                placedOutcomes: 'प्लेसमेंट रिकॉर्ड'
            },
            sections: {
                summaryHeading: 'संस्थागत संरेखण सारांश',
                summaryText: 'कॉलेज पाठ्यक्रम कौशल की तुलना लाइव उद्योग नौकरी मांग और रिकॉर्ड प्लेसमेंट परिणामों से की गई है।',
                demandHeading: 'बाजार मांग बनाम पाठ्यक्रम कवरेज',
                coursesHeading: 'पंजीकृत कॉलेज पाठ्यक्रम'
            },
            columns: {
                skill: 'कौशल',
                category: 'श्रेणी',
                demandScore: 'मांग स्कोर',
                postings: 'नौकरी पोस्टिंग',
                openings: 'कुल रिक्तियां',
                courseCount: 'कवर करने वाले कोर्स',
                coverageWeight: 'कवरेज भार',
                status: 'कवरेज स्थिति',
                courses: 'मैप किए गए कोर्स'
            }
        },
        industry: {
            templateTitle: 'उद्योग कार्यबल और मांग रिपोर्ट',
            templateDescription: 'नियोक्ता भर्ती मांग, कौशल कमी संकेत, विकास रुझान, जिलावार अवसर और कॉलेज आपूर्ति संरेखण।',
            subtitle: 'लाइव श्रम बाजार मांग, कमी संकेत और जिलावार कार्यबल रुझान',
            sheetName: 'कार्यबल मांग',
            meta: {
                company: 'संगठन',
                industrySector: 'उद्योग क्षेत्र',
                activePostings: 'सक्रिय पोस्टिंग',
                totalOpenings: 'कुल रिक्तियां',
                trackedSkills: 'ट्रैक किए गए कौशल',
                activeRoles: 'सक्रिय भूमिकाएं',
                activeDistricts: 'सक्रिय जिले',
                employersCount: 'भर्ती नियोक्ता'
            },
            sections: {
                summaryHeading: 'कार्यबल बाजार अवलोकन',
                summaryText: 'सक्रिय नौकरी पोस्टिंग, नियोक्ता सर्वेक्षण, मांग स्कोर और कॉलेज पाठ्यक्रम आपूर्ति से संकलित।',
                skillsHeading: 'उच्च-मांग और कमी वाले कौशल',
                districtsHeading: 'जिलावार भर्ती मांग विवरण'
            },
            columns: {
                skill: 'कौशल',
                category: 'श्रेणी',
                postings: 'सक्रिय पोस्टिंग',
                openings: 'कुल रिक्तियां',
                demandScore: 'मांग स्कोर',
                growthScore: 'विकास स्कोर',
                shortageScore: 'कमी स्कोर',
                collegeCourses: 'कॉलेज कोर्स',
                coverageStatus: 'आपूर्ति स्थिति'
            }
        }
    },
    mr: {
        localeDisplay: 'मराठी (mr-IN)',
        generatedAt: 'निर्मिती दिनांक',
        reportLocale: 'भाषा / लोकेल',
        dataSource: 'डेटा स्रोत',
        statusLabels: {
            covered: 'समाविष्ट',
            partially_covered: 'अंशतः समाविष्ट',
            not_covered: 'समाविष्ट नाही',
            completed: 'पूर्ण',
            active: 'सक्रिय',
            in_progress: 'प्रगतीपथावर',
            draft: 'मसुदा',
            placed: 'निवड झालेली',
            internship: 'इंटर्नशिप',
            offer: 'ऑफर',
            approved: 'मंजूर',
            pending: 'प्रलंबित'
        },
        student: {
            templateTitle: 'विद्यार्थी करिअर आणि सज्जता अहवाल',
            templateDescription: 'कौशल्य सज्जता, लक्ष्य भूमिकेतील तफावत, मूल्यांकन गुण, मॉक मुलाखत आणि रोडमॅप प्रगती.',
            subtitle: 'कौशल्य सज्जता, तफावत विश्लेषण, मूल्यांकन आणि रोडमॅप सारांश',
            sheetName: 'विद्यार्थी करिअर सज्जता',
            meta: {
                studentName: 'विद्यार्थ्याचे नाव',
                email: 'ईमेल',
                targetRole: 'लक्ष्य भूमिका',
                degreeBranch: 'पदवी आणि शाखा',
                academicPeriod: 'शैक्षणिक वर्ष',
                weeklyCommitment: 'साप्ताहिक अभ्यास तास',
                skillReadiness: 'कौशल्य सज्जता',
                assessmentsCompleted: 'पूर्ण मूल्यांकने'
            },
            sections: {
                summaryHeading: 'सज्जता सारांश',
                summaryText: 'नोंदवलेली कौशल्ये, मूल्यांकने, मॉक मुलाखती आणि रोडमॅप प्रगतीवरून थेट मोजलेला अहवाल.',
                skillsHeading: 'नोंदवलेली कौशल्ये आणि तफावत',
                assessmentsHeading: 'मूल्यांकन आणि मुलाखत इतिहास',
                roadmapHeading: 'रोडमॅप आणि प्लेसमेंट निकाल'
            },
            columns: {
                skill: 'कौशल्य',
                category: 'वर्ग',
                currentLevel: 'सध्याची पातळी (%)',
                targetLevel: 'लक्ष्य पातळी (%)',
                gap: 'कौशल्य तफावत (%)',
                confidence: 'आत्मविश्वास (%)',
                source: 'स्रोत',
                assessmentName: 'मूल्यांकन / मुलाखत',
                type: 'नोंद प्रकार',
                score: 'गुण',
                date: 'दिनांक'
            }
        },
        college: {
            templateTitle: 'महाविद्यालय प्लेसमेंट आणि अभ्यासक्रम संरेखन अहवाल',
            templateDescription: 'उद्योग कौशल्य मागणीनुसार अभ्यासक्रम व्याप्ती, कौशल्य तफावत, विद्यार्थी नोंदणी आणि प्लेसमेंट निकाल.',
            subtitle: 'संस्थात्मक अभ्यासक्रम संरेखन, मागणी तफावत आणि प्लेसमेंट आढावा',
            sheetName: 'अभ्यासक्रम संरेखन',
            meta: {
                institution: 'संस्था',
                institutionCode: 'संस्था कोड',
                department: 'विभाग',
                coursesCount: 'एकूण अभ्यासक्रम',
                mappedSkillsCount: 'जोडलेली कौशल्ये',
                alignmentScore: 'अभ्यासक्रम संरेखन',
                enrolledStudents: 'मंजूर नोंदणी',
                placedOutcomes: 'प्लेसमेंट नोंदी'
            },
            sections: {
                summaryHeading: 'संस्थात्मक संरेखन सारांश',
                summaryText: 'महाविद्यालयीन अभ्यासक्रम कौशल्यांची थेट उद्योग मागणी आणि प्लेसमेंट निकालांशी तुलना.',
                demandHeading: 'बाजार मागणी आणि अभ्यासक्रम व्याप्ती',
                coursesHeading: 'नोंदणीकृत महाविद्यालयीन अभ्यासक्रम'
            },
            columns: {
                skill: 'कौशल्य',
                category: 'वर्ग',
                demandScore: 'मागणी गुण',
                postings: 'नोकरी जाहिराती',
                openings: 'एकूण जागा',
                courseCount: 'समाविष्ट अभ्यासक्रम',
                coverageWeight: 'कव्हरेज भार',
                status: 'कव्हरेज स्थिती',
                courses: 'संबंधित अभ्यासक्रम'
            }
        },
        industry: {
            templateTitle: 'उद्योग मनुष्यबळ आणि मागणी अहवाल',
            templateDescription: 'उद्योगाची भरती मागणी, कौशल्य टंचाई, वाढीचे संकेत, जिल्हावार संधी आणि महाविद्यालयीन पुरवठा.',
            subtitle: 'थेट कामगार बाजार मागणी, टंचाई संकेत आणि जिल्हावार कल',
            sheetName: 'मनुष्यबळ मागणी',
            meta: {
                company: 'संस्था',
                industrySector: 'उद्योग क्षेत्र',
                activePostings: 'सक्रिय जाहिराती',
                totalOpenings: 'एकूण जागा',
                trackedSkills: 'ट्रॅक केलेली कौशल्ये',
                activeRoles: 'सक्रिय भूमिका',
                activeDistricts: 'सक्रिय जिल्हे',
                employersCount: 'भरती करणारे उद्योग'
            },
            sections: {
                summaryHeading: 'मनुष्यबळ बाजार आढावा',
                summaryText: 'सक्रिय नोकरी जाहिराती, नियोक्ता सर्वेक्षण, मागणी गुण आणि महाविद्यालयीन अभ्यासक्रमांवर आधारित.',
                skillsHeading: 'उच्च-मागणी आणि टंचाई असलेली कौशल्ये',
                districtsHeading: 'जिल्हावार भरती मागणी तपशील'
            },
            columns: {
                skill: 'कौशल्य',
                category: 'वर्ग',
                postings: 'सक्रिय जाहिराती',
                openings: 'एकूण जागा',
                demandScore: 'मागणी गुण',
                growthScore: 'वाढ गुण',
                shortageScore: 'टंचाई गुण',
                collegeCourses: 'महाविद्यालय अभ्यासक्रम',
                coverageStatus: 'पुरवठा स्थिती'
            }
        }
    }
};

function toNumber(value, fallback = 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
}

function formatDateIso(value) {
    if (!value) return '-';
    const d = new Date(value);
    return Number.isFinite(d.getTime()) ? d.toISOString().slice(0, 10) : String(value);
}

async function safeQuery(dbQuery, sql, params = []) {
    try {
        const res = await dbQuery(sql, params);
        return res?.rows || [];
    } catch (error) {
        if (error?.code === '42P01' || error?.code === '42703') {
            return [];
        }
        throw error;
    }
}

function notFoundError(message) {
    const err = new Error(message);
    err.statusCode = 404;
    return err;
}

/**
 * Selects label dictionary: native locale for CSV/XLSX (UTF-8),
 * and WinAnsi-safe English labels + explicit locale metadata for Type1 PDF.
 */
function resolveLabelsForFormat(locale, format) {
    const normLocale = normalizeLocale(locale);
    const meta = REPORT_LOCALE_META[normLocale];
    if (format === 'pdf' && normLocale !== 'en') {
        return {
            normLocale,
            meta,
            labels: REPORT_LABELS.en,
            pdfLocaleNote: `${meta.intlLocale} (${meta.name})`
        };
    }
    return {
        normLocale,
        meta,
        labels: REPORT_LABELS[normLocale],
        pdfLocaleNote: `${meta.intlLocale} (${meta.name})`
    };
}

export function getTemplatesForRole(role, locale = 'en') {
    const normRole = String(role || '').trim().toLowerCase();
    const normLocale = normalizeLocale(locale);
    const dict = REPORT_LABELS[normLocale];

    const catalog = [
        {
            id: 'student_career',
            role: 'student',
            endpoint: '/reports/student/career',
            title: dict.student.templateTitle,
            description: dict.student.templateDescription,
            formats: ['pdf', 'csv', 'xlsx'],
            filenameBase: 'skillbridge-student-career-report'
        },
        {
            id: 'college_curriculum',
            role: 'college',
            endpoint: '/reports/college/curriculum',
            title: dict.college.templateTitle,
            description: dict.college.templateDescription,
            formats: ['pdf', 'csv', 'xlsx'],
            filenameBase: 'skillbridge-college-curriculum-report'
        },
        {
            id: 'industry_workforce',
            role: 'industry',
            endpoint: '/reports/industry/workforce',
            title: dict.industry.templateTitle,
            description: dict.industry.templateDescription,
            formats: ['pdf', 'csv', 'xlsx'],
            filenameBase: 'skillbridge-industry-workforce-report'
        }
    ];

    return {
        locale: normLocale,
        localeMeta: REPORT_LOCALE_META[normLocale],
        supportedLocales: SUPPORTED_LOCALES.map((code) => REPORT_LOCALE_META[code]),
        templates: normRole ? catalog.filter((item) => item.role === normRole) : catalog
    };
}

/**
 * Builds the Student Career & Readiness Report from PostgreSQL records.
 */
export async function buildStudentCareerReport({
    userId,
    locale = 'en',
    format = 'pdf',
    generatedAt = new Date().toISOString(),
    deps = {}
} = {}) {
    const dbQuery = deps.query || defaultQuery;
    const { normLocale, labels, pdfLocaleNote } = resolveLabelsForFormat(locale, format);
    const t = labels.student;

    const [profileRows, skillRows, assessmentRows, interviewRows, roadmapRows, placementRows] = await Promise.all([
        safeQuery(
            dbQuery,
            `SELECT u.id, u.name, u.email, sp.degree, sp.branch, sp.academic_year,
                    sp.semester, sp.target_role, sp.hours_per_week, sp.target_timeline_weeks
             FROM users u
             LEFT JOIN student_profiles sp ON sp.user_id = u.id
             WHERE u.id = $1 AND u.role = 'student'
             LIMIT 1`,
            [userId]
        ),
        safeQuery(
            dbQuery,
            `SELECT s.id AS skill_id, s.name AS skill_name, s.category,
                    us.current_level, us.target_level, us.source, us.confidence
             FROM user_skills us
             INNER JOIN skills s ON s.id = us.skill_id
             WHERE us.user_id = $1
             ORDER BY (us.target_level - us.current_level) DESC, s.name ASC`,
            [userId]
        ),
        safeQuery(
            dbQuery,
            `SELECT id, name, score, max_score, completed_at
             FROM assessments
             WHERE user_id = $1
             ORDER BY completed_at DESC NULLS LAST, created_at DESC
             LIMIT 25`,
            [userId]
        ),
        safeQuery(
            dbQuery,
            `SELECT id, target_role, interview_type, status, overall_score, created_at
             FROM interview_sessions
             WHERE user_id = $1
             ORDER BY created_at DESC
             LIMIT 20`,
            [userId]
        ),
        safeQuery(
            dbQuery,
            `SELECT r.id, r.version, r.status, r.target_role,
                    COUNT(rn.id)::int AS node_count,
                    COALESCE(AVG(rn.progress), 0) AS average_progress
             FROM roadmaps r
             LEFT JOIN roadmap_nodes rn ON rn.roadmap_id = r.id
             WHERE r.user_id = $1
             GROUP BY r.id
             ORDER BY r.version DESC
             LIMIT 5`,
            [userId]
        ),
        safeQuery(
            dbQuery,
            `SELECT id, placement_status, salary, placement_date, feedback_score
             FROM placement_outcomes
             WHERE student_user_id = $1
             ORDER BY created_at DESC
             LIMIT 10`,
            [userId]
        )
    ]);

    const student = profileRows[0];
    if (!student) {
        throw notFoundError('Student account not found.');
    }

    const skillCount = skillRows.length;
    const avgCurrent = skillCount
        ? skillRows.reduce((sum, r) => sum + toNumber(r.current_level), 0) / skillCount
        : 0;
    const avgTarget = skillCount
        ? skillRows.reduce((sum, r) => sum + toNumber(r.target_level), 0) / skillCount
        : 0;
    const readinessPct = avgTarget > 0 ? Math.round((avgCurrent / avgTarget) * 100) : 0;

    const activeRoadmap = roadmapRows.find((r) => r.status === 'active') || roadmapRows[0] || null;

    const metadata = {
        [t.meta.studentName]: student.name || '-',
        [t.meta.email]: student.email || '-',
        [t.meta.targetRole]: student.target_role || '-',
        [t.meta.degreeBranch]: [student.degree, student.branch].filter(Boolean).join(' / ') || '-',
        [t.meta.academicPeriod]: [student.academic_year, student.semester ? `Sem ${student.semester}` : null].filter(Boolean).join(', ') || '-',
        [t.meta.weeklyCommitment]: student.hours_per_week ? `${toNumber(student.hours_per_week)} hrs/wk` : '-',
        [t.meta.skillReadiness]: `${readinessPct}%`,
        [t.meta.assessmentsCompleted]: String(assessmentRows.length),
        [labels.reportLocale]: format === 'pdf' ? pdfLocaleNote : labels.localeDisplay
    };

    const skillColumns = [
        { key: 'skillName', label: t.columns.skill },
        { key: 'category', label: t.columns.category },
        { key: 'currentLevel', label: t.columns.currentLevel },
        { key: 'targetLevel', label: t.columns.targetLevel },
        { key: 'gap', label: t.columns.gap },
        { key: 'confidence', label: t.columns.confidence },
        { key: 'source', label: t.columns.source }
    ];

    const skillTableRows = skillRows.map((row) => {
        const current = Math.round(toNumber(row.current_level));
        const target = Math.round(toNumber(row.target_level));
        const gap = Math.max(0, target - current);
        return {
            skillName: row.skill_name || '-',
            category: row.category || '-',
            currentLevel: current,
            targetLevel: target,
            gap,
            confidence: row.confidence === null || row.confidence === undefined ? '-' : Math.round(toNumber(row.confidence)),
            source: row.source || 'self_reported'
        };
    });

    const assessmentColumns = [
        { key: 'name', label: t.columns.assessmentName },
        { key: 'type', label: t.columns.type },
        { key: 'score', label: t.columns.score },
        { key: 'date', label: t.columns.date }
    ];

    const combinedHistory = [
        ...assessmentRows.map((row) => ({
            name: row.name || '-',
            type: 'Assessment',
            score: row.max_score > 0 ? `${Math.round(toNumber(row.score))}/${Math.round(toNumber(row.max_score))}` : `${Math.round(toNumber(row.score))}`,
            date: formatDateIso(row.completed_at)
        })),
        ...interviewRows.map((row) => ({
            name: `${row.interview_type || 'Mock'} (${row.target_role || '-'})`,
            type: `Interview (${labels.statusLabels[row.status] || row.status || '-'})`,
            score: row.overall_score === null || row.overall_score === undefined ? '-' : `${Math.round(toNumber(row.overall_score))}%`,
            date: formatDateIso(row.created_at)
        }))
    ];

    const roadmapSummaryItems = [
        {
            label: 'Active Roadmap',
            value: activeRoadmap
                ? `v${activeRoadmap.version} (${labels.statusLabels[activeRoadmap.status] || activeRoadmap.status}) - ${Math.round(toNumber(activeRoadmap.average_progress))}% across ${toNumber(activeRoadmap.node_count)} nodes`
                : 'No roadmap recorded'
        },
        {
            label: 'Completed Interviews',
            value: `${interviewRows.filter((i) => i.status === 'completed').length} / ${interviewRows.length}`
        },
        {
            label: 'Placement Outcomes',
            value: placementRows.length
                ? placementRows.map((p) => `${labels.statusLabels[p.placement_status] || p.placement_status} (${formatDateIso(p.placement_date)})`).join('; ')
                : 'No placement outcomes recorded'
        }
    ];

    return {
        templateId: 'student_career',
        locale: normLocale,
        filenameBase: `skillbridge-student-career-${normLocale}`,
        title: t.templateTitle,
        subtitle: t.subtitle,
        generatedAt,
        metadata,
        sections: [
            {
                heading: t.sections.summaryHeading,
                description: t.sections.summaryText,
                keyValues: roadmapSummaryItems
            },
            {
                heading: t.sections.skillsHeading,
                table: { columns: skillColumns, rows: skillTableRows }
            },
            {
                heading: t.sections.assessmentsHeading,
                table: { columns: assessmentColumns, rows: combinedHistory }
            }
        ],
        table: {
            sheetName: t.sheetName,
            columns: skillColumns,
            rows: skillTableRows
        }
    };
}

/**
 * Builds the College Placement & Curriculum Alignment Report from PostgreSQL records.
 */
export async function buildCollegeCurriculumReport({
    userId,
    locale = 'en',
    format = 'pdf',
    generatedAt = new Date().toISOString(),
    deps = {}
} = {}) {
    const dbQuery = deps.query || defaultQuery;
    const { normLocale, labels, pdfLocaleNote } = resolveLabelsForFormat(locale, format);
    const t = labels.college;

    const [profileRows, demandRows, coverageRows, courseRows, snapshotRows, enrollmentRows, placementRows] = await Promise.all([
        safeQuery(
            dbQuery,
            `SELECT u.id, u.name, u.email, cp.institution_name, cp.institution_code,
                    cp.department, cp.designation
             FROM users u
             LEFT JOIN college_profiles cp ON cp.user_id = u.id
             WHERE u.id = $1 AND u.role = 'college'
             LIMIT 1`,
            [userId]
        ),
        safeQuery(
            dbQuery,
            `WITH job_signal AS (
                SELECT jps.skill_id, COUNT(DISTINCT jp.id)::int AS posting_count,
                       COALESCE(SUM(COALESCE(jp.openings, 0)), 0)::int AS total_openings
                FROM job_posting_skills jps
                INNER JOIN job_postings jp ON jp.id = jps.job_posting_id
                GROUP BY jps.skill_id
             ), demand_signal AS (
                SELECT skill_id, ROUND(AVG(demand_score)::numeric, 2) AS demand_score
                FROM skill_demand_scores
                GROUP BY skill_id
             )
             SELECT s.id AS skill_id, s.name AS skill_name, s.category,
                    COALESCE(js.posting_count, 0)::int AS posting_count,
                    COALESCE(js.total_openings, 0)::int AS total_openings,
                    COALESCE(ds.demand_score, 0) AS demand_score
             FROM skills s
             LEFT JOIN job_signal js ON js.skill_id = s.id
             LEFT JOIN demand_signal ds ON ds.skill_id = s.id
             WHERE js.skill_id IS NOT NULL OR ds.skill_id IS NOT NULL
             ORDER BY COALESCE(ds.demand_score, 0) DESC, COALESCE(js.posting_count, 0) DESC, s.name ASC
             LIMIT 50`,
            []
        ),
        safeQuery(
            dbQuery,
            `SELECT csm.skill_id,
                    COUNT(DISTINCT cc.id)::int AS course_count,
                    COALESCE(MAX(csm.coverage_weight), 0) AS coverage_weight,
                    STRING_AGG(DISTINCT cc.name, ', ' ORDER BY cc.name) AS course_names
             FROM course_skill_mappings csm
             INNER JOIN college_courses cc ON cc.id = csm.course_id
             WHERE cc.college_user_id = $1
             GROUP BY csm.skill_id`,
            [userId]
        ),
        safeQuery(
            dbQuery,
            `SELECT cc.id, cc.name, cc.description,
                    COUNT(csm.skill_id)::int AS mapped_skills
             FROM college_courses cc
             LEFT JOIN course_skill_mappings csm ON csm.course_id = cc.id
             WHERE cc.college_user_id = $1
             GROUP BY cc.id
             ORDER BY cc.name ASC`,
            [userId]
        ),
        safeQuery(
            dbQuery,
            `SELECT alignment_pct, covered_skills, total_demand_skills, course_count, created_at
             FROM alignment_snapshots
             WHERE college_user_id = $1
             ORDER BY created_at DESC
             LIMIT 1`,
            [userId]
        ),
        safeQuery(
            dbQuery,
            `SELECT status, COUNT(*)::int AS count
             FROM college_enrollments
             WHERE college_id = $1
             GROUP BY status`,
            [userId]
        ),
        safeQuery(
            dbQuery,
            `SELECT placement_status, COUNT(*)::int AS count,
                    ROUND(AVG(salary)::numeric, 2) AS avg_salary
             FROM placement_outcomes
             WHERE institution_user_id = $1
             GROUP BY placement_status`,
            [userId]
        )
    ]);

    const college = profileRows[0];
    if (!college) {
        throw notFoundError('College account not found.');
    }

    const coverageMap = new Map(coverageRows.map((row) => [String(row.skill_id), row]));
    const enrichedDemand = demandRows.map((row) => {
        const cov = coverageMap.get(String(row.skill_id));
        const courseCount = toNumber(cov?.course_count);
        const weight = toNumber(cov?.coverage_weight);
        let statusKey = 'not_covered';
        if (courseCount > 0 && weight >= 0.75) statusKey = 'covered';
        else if (courseCount > 0) statusKey = 'partially_covered';

        return {
            skillName: row.skill_name || '-',
            category: row.category || '-',
            demandScore: Math.round(toNumber(row.demand_score)),
            postings: toNumber(row.posting_count),
            openings: toNumber(row.total_openings),
            courseCount,
            coverageWeight: Number(weight.toFixed(2)),
            statusKey,
            status: labels.statusLabels[statusKey] || statusKey,
            courses: cov?.course_names || '-'
        };
    });

    const coveredCount = enrichedDemand.filter((item) => item.statusKey === 'covered').length;
    const computedAlignment = enrichedDemand.length
        ? Math.round((coveredCount / enrichedDemand.length) * 100)
        : toNumber(snapshotRows[0]?.alignment_pct);

    const approvedEnrollments = enrollmentRows
        .filter((r) => r.status === 'approved')
        .reduce((sum, r) => sum + toNumber(r.count), 0);
    const placedTotal = placementRows
        .filter((r) => ['placed', 'offer', 'internship'].includes(r.placement_status))
        .reduce((sum, r) => sum + toNumber(r.count), 0);

    const metadata = {
        [t.meta.institution]: college.institution_name || college.name || '-',
        [t.meta.institutionCode]: college.institution_code || '-',
        [t.meta.department]: college.department || '-',
        [t.meta.coursesCount]: String(courseRows.length),
        [t.meta.mappedSkillsCount]: String(coverageRows.length),
        [t.meta.alignmentScore]: `${computedAlignment}%`,
        [t.meta.enrolledStudents]: String(approvedEnrollments),
        [t.meta.placedOutcomes]: String(placedTotal),
        [labels.reportLocale]: format === 'pdf' ? pdfLocaleNote : labels.localeDisplay
    };

    const columns = [
        { key: 'skillName', label: t.columns.skill },
        { key: 'category', label: t.columns.category },
        { key: 'demandScore', label: t.columns.demandScore },
        { key: 'postings', label: t.columns.postings },
        { key: 'openings', label: t.columns.openings },
        { key: 'courseCount', label: t.columns.courseCount },
        { key: 'coverageWeight', label: t.columns.coverageWeight },
        { key: 'status', label: t.columns.status },
        { key: 'courses', label: t.columns.courses }
    ];

    const courseColumns = [
        { key: 'name', label: 'Course Name' },
        { key: 'mappedSkills', label: 'Mapped Skills' },
        { key: 'description', label: 'Description' }
    ];
    const courseTableRows = courseRows.map((c) => ({
        name: c.name || '-',
        mappedSkills: toNumber(c.mapped_skills),
        description: c.description || '-'
    }));

    return {
        templateId: 'college_curriculum',
        locale: normLocale,
        filenameBase: `skillbridge-college-curriculum-${normLocale}`,
        title: t.templateTitle,
        subtitle: t.subtitle,
        generatedAt,
        metadata,
        sections: [
            {
                heading: t.sections.summaryHeading,
                description: t.sections.summaryText,
                keyValues: [
                    { label: t.meta.alignmentScore, value: `${computedAlignment}% (${coveredCount}/${enrichedDemand.length} tracked demand skills)` },
                    { label: t.meta.enrolledStudents, value: String(approvedEnrollments) },
                    { label: t.meta.placedOutcomes, value: String(placedTotal) }
                ]
            },
            {
                heading: t.sections.demandHeading,
                table: { columns, rows: enrichedDemand }
            },
            {
                heading: t.sections.coursesHeading,
                table: { columns: courseColumns, rows: courseTableRows }
            }
        ],
        table: {
            sheetName: t.sheetName,
            columns,
            rows: enrichedDemand
        }
    };
}

/**
 * Builds the Industry Workforce & Demand Report from PostgreSQL records.
 */
export async function buildIndustryWorkforceReport({
    userId,
    locale = 'en',
    format = 'pdf',
    generatedAt = new Date().toISOString(),
    deps = {}
} = {}) {
    const dbQuery = deps.query || defaultQuery;
    const { normLocale, labels, pdfLocaleNote } = resolveLabelsForFormat(locale, format);
    const t = labels.industry;

    const [profileRows, overviewRows, skillDemandRows, districtRows] = await Promise.all([
        safeQuery(
            dbQuery,
            `SELECT u.id, u.name, u.email, ip.company_name, ip.industry,
                    ip.designation, ip.company_size
             FROM users u
             LEFT JOIN industry_profiles ip ON ip.user_id = u.id
             WHERE u.id = $1 AND u.role = 'industry'
             LIMIT 1`,
            [userId]
        ),
        safeQuery(
            dbQuery,
            `SELECT COUNT(DISTINCT jp.id)::int AS total_jobs,
                    COALESCE(SUM(COALESCE(jp.openings, 0)), 0)::int AS total_openings,
                    COUNT(DISTINCT jp.job_role_id)::int AS active_roles,
                    COUNT(DISTINCT jp.district_id)::int AS active_districts,
                    COUNT(DISTINCT jp.company_name)::int AS employers
             FROM job_postings jp
             WHERE jp.observed_at IS NULL OR jp.observed_at >= NOW() - INTERVAL '180 days'`,
            []
        ),
        safeQuery(
            dbQuery,
            `WITH job_signal AS (
                SELECT jps.skill_id, COUNT(DISTINCT jp.id)::int AS posting_count,
                       COALESCE(SUM(COALESCE(jp.openings, 0)), 0)::int AS total_openings
                FROM job_posting_skills jps
                INNER JOIN job_postings jp ON jp.id = jps.job_posting_id
                GROUP BY jps.skill_id
             ), demand_signal AS (
                SELECT skill_id,
                       ROUND(AVG(demand_score)::numeric, 2) AS demand_score,
                       ROUND(AVG(growth_score)::numeric, 2) AS growth_score,
                       ROUND(AVG(shortage_score)::numeric, 2) AS shortage_score
                FROM skill_demand_scores
                GROUP BY skill_id
             ), college_supply AS (
                SELECT csm.skill_id,
                       COUNT(DISTINCT cc.id)::int AS course_count,
                       COALESCE(MAX(csm.coverage_weight), 0) AS coverage_weight
                FROM course_skill_mappings csm
                INNER JOIN college_courses cc ON cc.id = csm.course_id
                GROUP BY csm.skill_id
             )
             SELECT s.id AS skill_id, s.name AS skill_name, s.category,
                    COALESCE(js.posting_count, 0)::int AS posting_count,
                    COALESCE(js.total_openings, 0)::int AS total_openings,
                    COALESCE(ds.demand_score, 0) AS demand_score,
                    COALESCE(ds.growth_score, 0) AS growth_score,
                    COALESCE(ds.shortage_score, 0) AS shortage_score,
                    COALESCE(cs.course_count, 0)::int AS college_courses,
                    COALESCE(cs.coverage_weight, 0) AS coverage_weight
             FROM skills s
             LEFT JOIN job_signal js ON js.skill_id = s.id
             LEFT JOIN demand_signal ds ON ds.skill_id = s.id
             LEFT JOIN college_supply cs ON cs.skill_id = s.id
             WHERE js.skill_id IS NOT NULL OR ds.skill_id IS NOT NULL
             ORDER BY COALESCE(ds.demand_score, 0) DESC, COALESCE(js.total_openings, 0) DESC, s.name ASC
             LIMIT 50`,
            []
        ),
        safeQuery(
            dbQuery,
            `SELECT d.name AS district_name, d.state,
                    COUNT(DISTINCT jp.id)::int AS postings,
                    COALESCE(SUM(COALESCE(jp.openings, 0)), 0)::int AS openings
             FROM districts d
             INNER JOIN job_postings jp ON jp.district_id = d.id
             WHERE jp.observed_at IS NULL OR jp.observed_at >= NOW() - INTERVAL '180 days'
             GROUP BY d.id, d.name, d.state
             ORDER BY openings DESC, postings DESC
             LIMIT 20`,
            []
        )
    ]);

    const industryUser = profileRows[0];
    if (!industryUser) {
        throw notFoundError('Industry account not found.');
    }

    const overview = overviewRows[0] || {};
    const skillTableRows = skillDemandRows.map((row) => {
        const courses = toNumber(row.college_courses);
        const weight = toNumber(row.coverage_weight);
        let statusKey = 'not_covered';
        if (courses > 0 && weight >= 0.75) statusKey = 'covered';
        else if (courses > 0) statusKey = 'partially_covered';

        return {
            skillName: row.skill_name || '-',
            category: row.category || '-',
            postings: toNumber(row.posting_count),
            openings: toNumber(row.total_openings),
            demandScore: Math.round(toNumber(row.demand_score)),
            growthScore: Math.round(toNumber(row.growth_score)),
            shortageScore: Math.round(toNumber(row.shortage_score)),
            collegeCourses: courses,
            coverageStatus: labels.statusLabels[statusKey] || statusKey
        };
    });

    const metadata = {
        [t.meta.company]: industryUser.company_name || industryUser.name || '-',
        [t.meta.industrySector]: industryUser.industry || '-',
        [t.meta.activePostings]: String(toNumber(overview.total_jobs)),
        [t.meta.totalOpenings]: String(toNumber(overview.total_openings)),
        [t.meta.trackedSkills]: String(skillTableRows.length),
        [t.meta.activeRoles]: String(toNumber(overview.active_roles)),
        [t.meta.activeDistricts]: String(toNumber(overview.active_districts)),
        [t.meta.employersCount]: String(toNumber(overview.employers)),
        [labels.reportLocale]: format === 'pdf' ? pdfLocaleNote : labels.localeDisplay
    };

    const columns = [
        { key: 'skillName', label: t.columns.skill },
        { key: 'category', label: t.columns.category },
        { key: 'postings', label: t.columns.postings },
        { key: 'openings', label: t.columns.openings },
        { key: 'demandScore', label: t.columns.demandScore },
        { key: 'growthScore', label: t.columns.growthScore },
        { key: 'shortageScore', label: t.columns.shortageScore },
        { key: 'collegeCourses', label: t.columns.collegeCourses },
        { key: 'coverageStatus', label: t.columns.coverageStatus }
    ];

    const districtColumns = [
        { key: 'district', label: 'District' },
        { key: 'state', label: 'State' },
        { key: 'postings', label: 'Active Postings' },
        { key: 'openings', label: 'Total Openings' }
    ];
    const districtTableRows = districtRows.map((row) => ({
        district: row.district_name || '-',
        state: row.state || '-',
        postings: toNumber(row.postings),
        openings: toNumber(row.openings)
    }));

    return {
        templateId: 'industry_workforce',
        locale: normLocale,
        filenameBase: `skillbridge-industry-workforce-${normLocale}`,
        title: t.templateTitle,
        subtitle: t.subtitle,
        generatedAt,
        metadata,
        sections: [
            {
                heading: t.sections.summaryHeading,
                description: t.sections.summaryText,
                keyValues: [
                    { label: t.meta.activePostings, value: String(toNumber(overview.total_jobs)) },
                    { label: t.meta.totalOpenings, value: String(toNumber(overview.total_openings)) },
                    { label: t.meta.activeDistricts, value: String(toNumber(overview.active_districts)) }
                ]
            },
            {
                heading: t.sections.skillsHeading,
                table: { columns, rows: skillTableRows }
            },
            {
                heading: t.sections.districtsHeading,
                table: { columns: districtColumns, rows: districtTableRows }
            }
        ],
        table: {
            sheetName: t.sheetName,
            columns,
            rows: skillTableRows
        }
    };
}

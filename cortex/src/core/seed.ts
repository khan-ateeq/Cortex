// DEMO seed data. Every client, competitor, count and MOM here is invented and labelled DEMO.
// Dates are relative to "now" so the demo never goes stale.
import type { Activity, AppState, Client, ClientService, Competitor, FitJudgement, Mom, MomInsight, Platform, Quality, UserAccount } from './types';
import { templateNarrative } from './report';
import { defaultConfig, defaultServices } from './defaults';
import { addDays, isoDate } from './util';

export function makeSeed(now: Date = new Date()): AppState {
  const ago = (d: number) => isoDate(addDays(now, -d));
  const ahead = (d: number) => isoDate(addDays(now, d));
  const nowIso = now.toISOString();

  const ams = [
    { id: 'am_riya', name: 'Riya Kapoor', email: 'riya.demo@example.com', role: 'AM' as const, leadId: 'lead_arjun', demo: true },
    { id: 'am_kabir', name: 'Kabir Mehta', email: 'kabir.demo@example.com', role: 'AM' as const, leadId: 'lead_arjun', demo: true },
    { id: 'lead_arjun', name: 'Arjun Rao', email: 'arjun.demo@example.com', role: 'Lead' as const, leadId: null, demo: true },
  ];

  const client = (c: Omit<Client, 'demo' | 'links' | 'feasibility'> & Partial<Pick<Client, 'links' | 'feasibility'>>): Client => ({
    links: [],
    feasibility: {},
    ...c,
    demo: true,
  });

  const clients: Client[] = [
    client({
      id: 'cl_fintrail',
      country: 'India',
      hoursPerMonth: 14,
      name: 'Fintrail Money',
      website: 'https://example.com/demo/fintrail',
      industry: 'finance',
      amId: 'am_riya',
      status: 'active',
      onboardingDate: ago(200),
      monthlyRetainer: 145000,
      performanceNotes: 'Organic traffic up 34% MoM; AI SEO citations grew from 8 to 19; Zeddofy thread engagement hit 4.2% CTR.',
      trackerMetrics: [
        { label: 'Organic Traffic', value: '+34% MoM', period: 'Current month' },
        { label: 'AI Citations', value: '19 / mo', period: 'Current month' },
        { label: 'Leads Attributed', value: '412', period: 'Current month' },
      ],
      upsellWins: [
        { id: 'uw_f1', serviceId: 'reddify', serviceName: 'Zeddofy (Reddit growth)', monthlyValue: 30000, unitsAdded: 15, amId: 'am_riya', date: ago(18), note: 'Expanded Zeddofy scope from 15 to 30 threads + comments/mo after 4.2% CTR result.' },
      ],
      summary: 'Personal finance app. Buys AI SEO and Zeddofy. Wants to be the app people recommend when someone asks where to start investing.',
      readiness: { budget: 'yes', decisionMaker: 'yes', relationship: 'strong', deliveryPerformance: 0.85, nextDecisionDate: null },
      links: [
        { label: 'Scope of work (DEMO)', url: 'https://example.com/demo/fintrail/sow' },
        { label: 'Monthly report, last month (DEMO)', url: 'https://example.com/demo/fintrail/report' },
      ],
    }),
    client({
      id: 'cl_littlenest',
      country: 'UAE',
      hoursPerMonth: 10,
      name: 'Little Nest Baby Co',
      website: 'https://example.com/demo/littlenest',
      industry: 'baby_products',
      amId: 'am_riya',
      status: 'active',
      onboardingDate: ago(120),
      monthlyRetainer: 85000,
      performanceNotes: 'Average review rating improved from 4.1 to 4.6 across UAE marketplaces; repeat orders up 18%.',
      trackerMetrics: [
        { label: 'Avg Review Rating', value: '4.6 ★', period: 'Current month' },
        { label: 'Verified Reviews Added', value: '18', period: 'Current month' },
        { label: 'Repeat Orders', value: '+18% MoM', period: 'Current month' },
      ],
      summary: 'Baby care products sold online. Buys Scrub for reviews. Parents compare products on YouTube and Instagram before buying.',
      readiness: { budget: 'unclear', decisionMaker: 'yes', relationship: 'neutral', deliveryPerformance: null, nextDecisionDate: ahead(75) },
      links: [{ label: 'Scope of work (DEMO)', url: 'https://example.com/demo/littlenest/sow' }],
    }),
    client({
      id: 'cl_learnleap',
      country: 'India',
      hoursPerMonth: 8,
      name: 'LearnLeap Academy',
      website: 'https://example.com/demo/learnleap',
      industry: 'edtech',
      amId: 'am_kabir',
      status: 'at_risk',
      onboardingDate: ago(260),
      monthlyRetainer: 95000,
      performanceNotes: 'Delivery slipped to 9/15 contracted units; organic signups flat (-4% MoM). Needs recovery sprint before upsell.',
      trackerMetrics: [
        { label: 'Delivery Completion', value: '60%', period: 'Current month' },
        { label: 'Course Signups', value: '-4% MoM', period: 'Current month' },
      ],
      summary: 'Online coding courses for college students. Buys AI SEO. Delivery has slipped twice and the client raised it.',
      readiness: { budget: 'yes', decisionMaker: 'unclear', relationship: 'strained', deliveryPerformance: 0.5, nextDecisionDate: null },
    }),
    client({
      id: 'cl_forgeline',
      country: 'Germany',
      hoursPerMonth: 6,
      name: 'Forgeline Sensors',
      website: 'https://example.com/demo/forgeline',
      industry: 'industrial',
      amId: 'am_kabir',
      status: 'active',
      onboardingDate: ago(90),
      monthlyRetainer: 60000,
      performanceNotes: '2/2 high-authority EU trade guest posts live; domain rating rose from 42 to 45.',
      trackerMetrics: [
        { label: 'Domain Rating', value: '45 (+3)', period: 'Current month' },
        { label: 'B2B RFQs', value: '14', period: 'Current month' },
      ],
      summary: 'Industrial temperature sensors, exporting to Europe. Buys guest posts. Budget is locked until the next financial year.',
      readiness: { budget: 'no', decisionMaker: 'yes', relationship: 'strong', deliveryPerformance: 0.9, nextDecisionDate: null },
    }),
    client({
      id: 'cl_carewell',
      country: 'India',
      hoursPerMonth: 12,
      name: 'CareWell Clinics',
      website: 'https://example.com/demo/carewell',
      industry: 'health',
      amId: 'am_riya',
      status: 'active',
      onboardingDate: ago(180),
      monthlyRetainer: 110000,
      performanceNotes: '25/25 review responses delivered; clinic appointment bookings up 22% across 5 existing locations.',
      trackerMetrics: [
        { label: 'Clinic Bookings', value: '+22% MoM', period: 'Current month' },
        { label: 'Google Rating', value: '4.7 ★', period: 'Current month' },
      ],
      summary: 'Chain of family clinics. Buys Scrub. Opening three new branches and wants patients to find them on Google Maps.',
      readiness: { budget: 'yes', decisionMaker: 'unclear', relationship: 'strong', deliveryPerformance: 0.8, nextDecisionDate: ahead(30) },
    }),
  ];

  const clientServices: ClientService[] = [
    { id: 'cs_f1', clientId: 'cl_fintrail', serviceId: 'ai_seo', monthlyUnits: 10, deliveredMonthly: 12, monthlyFee: 85000, scopeDetails: '10 AI-cited articles + schema optimization / mo', upsellTarget: 'Upselling +6 pillar pages', startDate: ago(200), renewalDate: ahead(25) },
    { id: 'cs_f2', clientId: 'cl_fintrail', serviceId: 'reddify', monthlyUnits: 30, deliveredMonthly: 30, monthlyFee: 60000, scopeDetails: '15 Reddit threads + 15 comments / mo', upsellTarget: 'Upselling +15 threads & +15 comments / mo', startDate: ago(140), renewalDate: ahead(25) },
    { id: 'cs_l1', clientId: 'cl_littlenest', serviceId: 'scrub', monthlyUnits: 20, deliveredMonthly: 18, monthlyFee: 85000, scopeDetails: '20 marketplace reputation & review audits / mo', upsellTarget: 'Upselling Reviews + YouTube creator package', startDate: ago(120), renewalDate: ahead(140) },
    { id: 'cs_e1', clientId: 'cl_learnleap', serviceId: 'ai_seo', monthlyUnits: 15, deliveredMonthly: 9, monthlyFee: 95000, scopeDetails: '15 SEO articles / mo (recovery sprint active)', upsellTarget: 'Hold upsell until delivery hits 100%', startDate: ago(260), renewalDate: ahead(50) },
    { id: 'cs_g1', clientId: 'cl_forgeline', serviceId: 'guest_posts', monthlyUnits: 2, deliveredMonthly: 2, monthlyFee: 60000, scopeDetails: '2 EU industrial trade guest posts / mo', upsellTarget: 'Upselling AI SEO for Q1 FY budget', startDate: ago(90), renewalDate: ahead(200) },
    { id: 'cs_c1', clientId: 'cl_carewell', serviceId: 'scrub', monthlyUnits: 25, deliveredMonthly: 25, monthlyFee: 110000, scopeDetails: '25 clinic reputation responses / mo across 5 locations', upsellTarget: 'Upselling Local SEO + Reviews for 3 new branches', startDate: ago(180), renewalDate: ahead(95) },
  ];

  const comp = (id: string, clientId: string, name: string, status: Competitor['status'] = 'approved'): Competitor => ({
    id,
    clientId,
    name,
    website: `https://example.com/demo/${id}`,
    status,
    demo: true,
  });
  const competitors: Competitor[] = [
    comp('co_paysprout', 'cl_fintrail', 'PaySprout'),
    comp('co_kuberly', 'cl_fintrail', 'Kuberly'),
    comp('co_niveshnow', 'cl_fintrail', 'NiveshNow'),
    comp('co_cuddlecart', 'cl_littlenest', 'CuddleCart'),
    comp('co_tinyroots', 'cl_littlenest', 'TinyRoots'),
    comp('co_bloombabe', 'cl_littlenest', 'BloomBabe'),
    comp('co_codecraft', 'cl_learnleap', 'CodeCraft School'),
    comp('co_skillhive', 'cl_learnleap', 'SkillHive'),
    comp('co_bytecamp', 'cl_learnleap', 'ByteCamp'),
    comp('co_thermocore', 'cl_forgeline', 'ThermoCore'),
    comp('co_axial', 'cl_forgeline', 'Axial Instruments'),
    comp('co_pyrotech', 'cl_forgeline', 'PyroTech'),
    comp('co_medinest', 'cl_carewell', 'MediNest Clinics'),
    comp('co_healright', 'cl_carewell', 'HealRight'),
    comp('co_cityhealth', 'cl_carewell', 'CityHealth Centres'),
    comp('co_sugg_fin', 'cl_fintrail', 'WealthWiz', 'suggested'),
  ];

  let ai = 0;
  const act = (clientId: string, competitorId: string | null, platform: Platform, monthlyCount: number, quality: Quality, daysAgo = 6): Activity => ({
    id: `ac_${++ai}`,
    clientId,
    competitorId,
    platform,
    monthlyCount,
    windowDays: 90,
    sourceUrl: `https://example.com/demo/source/${competitorId ?? clientId}/${platform}`,
    capturedAt: addDays(now, -daysAgo).toISOString(),
    quality,
    demo: true,
  });
  const activities: Activity[] = [
    // Fintrail: Reddit, AI answers, YouTube
    act('cl_fintrail', 'co_paysprout', 'reddit', 140, 'verified'),
    act('cl_fintrail', 'co_kuberly', 'reddit', 120, 'verified'),
    act('cl_fintrail', 'co_niveshnow', 'reddit', 95, 'verified'),
    act('cl_fintrail', null, 'reddit', 34, 'verified'),
    act('cl_fintrail', 'co_paysprout', 'ai_answers', 31, 'estimated'),
    act('cl_fintrail', 'co_kuberly', 'ai_answers', 28, 'estimated'),
    act('cl_fintrail', 'co_niveshnow', 'ai_answers', 22, 'estimated'),
    act('cl_fintrail', 'co_paysprout', 'youtube', 6, 'verified'),
    act('cl_fintrail', 'co_kuberly', 'youtube', 4, 'verified'),
    act('cl_fintrail', 'co_niveshnow', 'youtube', 3, 'verified'),
    act('cl_fintrail', null, 'youtube', 0, 'verified'),
    // Little Nest: YouTube, Instagram, reviews
    act('cl_littlenest', 'co_cuddlecart', 'youtube', 14, 'verified'),
    act('cl_littlenest', 'co_tinyroots', 'youtube', 10, 'verified'),
    act('cl_littlenest', 'co_bloombabe', 'youtube', 8, 'verified'),
    act('cl_littlenest', null, 'youtube', 1, 'verified'),
    act('cl_littlenest', 'co_cuddlecart', 'instagram', 30, 'estimated'),
    act('cl_littlenest', 'co_tinyroots', 'instagram', 24, 'estimated'),
    act('cl_littlenest', 'co_bloombabe', 'instagram', 20, 'estimated'),
    act('cl_littlenest', null, 'instagram', 8, 'estimated'),
    act('cl_littlenest', 'co_cuddlecart', 'reviews', 120, 'verified'),
    act('cl_littlenest', 'co_tinyroots', 'reviews', 90, 'verified'),
    act('cl_littlenest', 'co_bloombabe', 'reviews', 60, 'verified', 41),
    // LearnLeap: Reddit, YouTube
    act('cl_learnleap', 'co_codecraft', 'reddit', 200, 'verified'),
    act('cl_learnleap', 'co_skillhive', 'reddit', 160, 'verified'),
    act('cl_learnleap', 'co_bytecamp', 'reddit', 180, 'verified'),
    act('cl_learnleap', null, 'reddit', 15, 'verified'),
    act('cl_learnleap', 'co_codecraft', 'youtube', 20, 'verified'),
    act('cl_learnleap', 'co_skillhive', 'youtube', 12, 'verified'),
    act('cl_learnleap', 'co_bytecamp', 'youtube', 16, 'verified'),
    act('cl_learnleap', null, 'youtube', 6, 'verified'),
    // Forgeline: press, LinkedIn, guest posts
    act('cl_forgeline', 'co_thermocore', 'press', 3, 'estimated'),
    act('cl_forgeline', 'co_axial', 'press', 2, 'verified'),
    act('cl_forgeline', 'co_pyrotech', 'press', 2, 'verified'),
    act('cl_forgeline', null, 'press', 0, 'verified'),
    act('cl_forgeline', 'co_thermocore', 'linkedin', 22, 'estimated'),
    act('cl_forgeline', 'co_axial', 'linkedin', 18, 'estimated'),
    act('cl_forgeline', 'co_pyrotech', 'linkedin', 15, 'estimated'),
    act('cl_forgeline', null, 'linkedin', 4, 'estimated'),
    act('cl_forgeline', 'co_thermocore', 'guest_posts', 5, 'estimated'),
    act('cl_forgeline', 'co_axial', 'guest_posts', 4, 'estimated'),
    act('cl_forgeline', 'co_pyrotech', 'guest_posts', 3, 'estimated'),
    // CareWell: maps, reviews
    act('cl_carewell', 'co_medinest', 'maps', 60, 'verified'),
    act('cl_carewell', 'co_healright', 'maps', 45, 'verified'),
    act('cl_carewell', 'co_cityhealth', 'maps', 40, 'verified'),
    act('cl_carewell', null, 'maps', 12, 'verified'),
    act('cl_carewell', 'co_medinest', 'reviews', 30, 'verified'),
    act('cl_carewell', 'co_healright', 'reviews', 22, 'verified'),
    act('cl_carewell', 'co_cityhealth', 'reviews', 20, 'verified'),
  ];

  const moms: Mom[] = [];
  const insights: MomInsight[] = [];
  let ii = 0;
  const mom = (
    id: string,
    clientId: string,
    daysAgo: number,
    title: string,
    text: string,
    ins: [MomInsight['type'], string | null, string, number, boolean?][],
  ) => {
    moms.push({ id, clientId, date: ago(daysAgo), title, text, source: 'call_assistant', demo: true });
    for (const [type, serviceId, quote, confidence, resolved] of ins)
      insights.push({ id: `in_${++ii}`, momId: id, clientId, type, serviceId, quote, date: ago(daysAgo), confidence, resolved });
  };

  mom('mo_f1', 'cl_fintrail', 10, 'Monthly review: Reddit and AI search',
    'Attendees: Fintrail marketing head, CFO, Riya (AM).\n- Reviewed last month: 30 Reddit threads and comments delivered, AI answer share up from 9 to 12 prompts.\n- Client: "We need more Reddit threads like the ones our competitors run every week."\n- Client: "Our brand barely shows up when people ask on Reddit which app to use."\n- CFO confirmed budget is approved for growth work this quarter.\n- Next: AM to share an expansion proposal before renewal.',
    [
      ['request', 'reddify', 'We need more Reddit threads like the ones our competitors run every week.', 0.95],
      ['problem', 'reddify', 'Our brand barely shows up when people ask on Reddit which app to use.', 0.9],
      ['budget_hint', null, 'Budget is approved for growth work this quarter.', 0.85],
      ['decision_maker', null, 'CFO joined the call and confirmed budget.', 0.8],
    ]);
  mom('mo_f2', 'cl_fintrail', 22, 'Pricing follow-up',
    'Attendees: Fintrail marketing head, Riya (AM).\n- Client asked what 50 more Reddit threads a month would cost.\n- Client asked if we make explainer videos for YouTube.\n- Happy with AI SEO reporting.',
    [
      ['pricing_question', 'reddify', 'What would 50 more threads a month cost?', 0.9],
      ['question', 'youtube', 'Do you also make short explainer videos for YouTube?', 0.7],
      ['praise', 'ai_seo', 'Happy with the AI search reports.', 0.8],
    ]);
  mom('mo_f3', 'cl_fintrail', 48, 'Quarterly business review',
    'Attendees: Fintrail founders, Riya (AM), Arjun (Lead).\n- Goal for next quarter: show up in more AI answers for "best investing app".\n- Renewal talk planned for next month.',
    [
      ['goal', 'ai_seo', 'Show up in more AI answers for best investing app.', 0.85],
      ['renewal_talk', null, 'Renewal talk planned for next month.', 0.8],
    ]);

  mom('mo_l1', 'cl_littlenest', 35, 'Monthly review: reviews and ratings',
    'Attendees: Little Nest brand manager, Riya (AM).\n- 18 new reviews delivered, average rating 4.4.\n- Client asked: "Do you also make product demo videos for YouTube?"\n- Client said parents watch videos before buying.\n- Budget for new channels is not decided yet.',
    [
      ['question', 'youtube', 'Do you also make product demo videos for YouTube?', 0.9],
      ['problem', 'youtube', 'Parents watch videos before buying and we have almost none.', 0.8],
      ['budget_hint', null, 'Budget for new channels is not decided yet.', 0.7],
    ]);
  mom('mo_l2', 'cl_littlenest', 50, 'Instagram discussion',
    'Attendees: Little Nest founder, Riya (AM).\n- Founder is considering Instagram support next year.\n- Wants more reviews on marketplaces.',
    [
      ['considered', 'instagram', 'Thinking about Instagram support next year.', 0.75],
      ['request', 'scrub', 'We want more reviews on marketplaces.', 0.7],
    ]);

  mom('mo_e1', 'cl_learnleap', 15, 'Escalation call',
    'Attendees: LearnLeap COO, Kabir (AM), Arjun (Lead).\n- COO: "Reports came late twice this month."\n- Agreed a fixed reporting date. Issue still open.\n- Students compare courses on YouTube.',
    [
      ['complaint', 'ai_seo', 'Reports came late twice this month.', 0.95, false],
      ['problem', 'youtube', 'Students compare courses on YouTube and we are not there.', 0.7],
    ]);
  mom('mo_e2', 'cl_learnleap', 40, 'Reddit proposal discussion',
    'Attendees: LearnLeap marketing lead, Kabir (AM).\n- Reddit proposal shared.\n- Client: "Not ready for Reddit right now, maybe next quarter."',
    [['declined', 'reddify', 'Not ready for Reddit right now, maybe next quarter.', 0.9]]);

  mom('mo_g1', 'cl_forgeline', 20, 'Monthly review: guest posts',
    'Attendees: Forgeline export head, Kabir (AM).\n- 2 guest posts delivered on industry sites.\n- Goal: be seen as the go-to brand for buyers in Germany.\n- Asked how press releases would work for a new product launch.\n- Budget locked until April.',
    [
      ['goal', 'linkedin', 'We want to be seen as the go-to brand for buyers in Germany.', 0.8],
      ['question', 'press', 'How would press releases work for our new product launch?', 0.8],
      ['budget_hint', null, 'Budget is locked until April.', 0.9],
    ]);
  mom('mo_g2', 'cl_forgeline', 75, 'Onboarding follow-up',
    'Attendees: Forgeline export head, Kabir (AM).\n- Happy with the guest post quality.',
    [['praise', 'guest_posts', 'Happy with the guest post quality.', 0.8]]);

  mom('mo_c1', 'cl_carewell', 5, 'New branches planning',
    'Attendees: CareWell operations head, Riya (AM).\n- Three new branches open next month.\n- Client: "Can you help our three new branches show up on Google Maps?"\n- Final call sits with the founder.',
    [
      ['request', 'footfall', 'Can you help our three new branches show up on Google Maps?', 0.95],
      ['decision_maker', null, 'Final call sits with the founder.', 0.7],
    ]);
  mom('mo_c2', 'cl_carewell', 12, 'Monthly review: reviews',
    'Attendees: CareWell operations head, Riya (AM).\n- 25 reviews delivered.\n- Client asked about the cost of more Google reviews for the new branches.\n- Patients cannot find the new branches on Maps.',
    [
      ['pricing_question', 'footfall', 'How much would it cost to get more Google reviews for our new branches?', 0.9],
      ['problem', 'footfall', 'Patients cannot find the new branches on Maps.', 0.85],
    ]);

  const fit: FitJudgement[] = [
    { clientId: 'cl_fintrail', serviceId: 'reddify', score: 0.9, reason: 'Investing questions are asked and answered on Reddit every day.', demo: true },
    { clientId: 'cl_fintrail', serviceId: 'youtube', score: 0.6, reason: 'Short explainers help, but app installs mainly come from search and Reddit.', demo: true },
    { clientId: 'cl_littlenest', serviceId: 'youtube', score: 0.9, reason: 'Parents watch product demos before buying baby products.', demo: true },
    { clientId: 'cl_littlenest', serviceId: 'instagram', score: 0.85, reason: 'Parent communities discover brands on Instagram.', demo: true },
    { clientId: 'cl_learnleap', serviceId: 'reddify', score: 0.85, reason: 'Students ask for course reviews on Reddit.', demo: true },
    { clientId: 'cl_learnleap', serviceId: 'youtube', score: 0.9, reason: 'Course buyers compare free lessons on YouTube.', demo: true },
    { clientId: 'cl_forgeline', serviceId: 'press', score: 0.8, reason: 'Trade press reaches export buyers for a product launch.', demo: true },
    { clientId: 'cl_forgeline', serviceId: 'linkedin', score: 0.85, reason: 'B2B buyers in Germany research suppliers on LinkedIn.', demo: true },
    { clientId: 'cl_carewell', serviceId: 'footfall', score: 0.95, reason: 'New clinic branches depend on Maps visibility and reviews.', demo: true },
  ];

  const user = (id: string, email: string, name: string, role: UserAccount['role'], amId: string | null, status: UserAccount['status'] = 'approved'): UserAccount => ({
    id, email, name, role, status, amId, requestedAt: ago(20), decidedAt: status === 'pending' ? null : ago(19), decidedBy: status === 'pending' ? null : 'system', demo: true,
  });
  const users: UserAccount[] = [
    user('us_admin', 'admin.demo@example.com', 'Cortex Admin', 'Admin', null),
    user('us_riya', 'riya.demo@example.com', 'Riya Kapoor', 'AM', 'am_riya'),
    user('us_kabir', 'kabir.demo@example.com', 'Kabir Mehta', 'AM', 'am_kabir'),
    user('us_arjun', 'arjun.demo@example.com', 'Arjun Rao', 'Lead', 'lead_arjun'),
    user('us_bd', 'bd.demo@example.com', 'Neel Shah', 'BD', null),
    { ...user('us_meera', 'meera.demo@example.com', 'Meera Iyer', 'AM', null, 'pending'), requestedAt: ago(1) },
  ];

  const base: AppState = {
    schema: 1,
    services: defaultServices(),
    ams,
    clients,
    clientServices,
    moms,
    insights,
    competitors,
    activities,
    fit,
    config: defaultConfig(nowIso),
    configHistory: [],
    pitches: [],
    users,
    reports: [],
    rankHistory: {},
    audit: [{ id: 'au_seed', at: nowIso, actor: 'system', action: 'seed', detail: 'DEMO data loaded' }],
  };
  base.reports = clients.map((c) => templateNarrative(base, c.id, now, 'demo', `rp_${c.id}`));
  return base;
}

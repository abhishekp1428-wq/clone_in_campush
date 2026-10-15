export type ExecutiveRole = "ceo" | "coo" | "cfo" | "cmo" | "ciso" | "admin";

export interface ExecutiveRoleMeta {
  id: ExecutiveRole;
  title: string;
  badge: string;
  tagline: string;
  color: string;
  glow: string;
}

export const EXECUTIVE_ROLES: Record<ExecutiveRole, ExecutiveRoleMeta> = {
  ceo: {
    id: "ceo",
    title: "Chief Executive Officer",
    badge: "Strategic Command",
    tagline: "High-level campus adoption, student relationship velocity, and North Star metrics.",
    color: "from-rose-500 to-pink-600",
    glow: "rgba(244, 63, 94, 0.25)",
  },
  coo: {
    id: "coo",
    title: "Chief Operating Officer",
    badge: "Operations & Trust",
    tagline: "Moderation throughput, Median Time to Resolution (MTTR), and campus coverage.",
    color: "from-amber-500 to-orange-600",
    glow: "rgba(245, 158, 11, 0.25)",
  },
  cfo: {
    id: "cfo",
    title: "Chief Financial Officer",
    badge: "Capital & Revenue",
    tagline: "Razorpay subscription health, MRR growth, and unit economics.",
    color: "from-emerald-500 to-teal-600",
    glow: "rgba(16, 185, 129, 0.25)",
  },
  cmo: {
    id: "cmo",
    title: "Chief Marketing Officer",
    badge: "Growth & Virality",
    tagline: "Campus penetration, 4-stage onboarding conversion funnels, and viral loop coefficients.",
    color: "from-indigo-500 to-purple-600",
    glow: "rgba(139, 92, 246, 0.25)",
  },
  ciso: {
    id: "ciso",
    title: "Chief Information Security Officer",
    badge: "Zero-Trust & Safety",
    tagline: "Cryptographic auditing, field decryption trails, and authentication anomaly mitigation.",
    color: "from-cyan-500 to-blue-600",
    glow: "rgba(6, 182, 212, 0.25)",
  },
  admin: {
    id: "admin",
    title: "Super Administrator",
    badge: "System Governance",
    tagline: "Institutional policy enforcement, user sanctions, entitlement overrides, and college registry.",
    color: "from-rose-600 to-red-700",
    glow: "rgba(225, 29, 72, 0.25)",
  },
};

export interface MetricItem {
  id: string;
  label: string;
  value: string;
  delta: string;
  isPositive: boolean;
  subtext: string;
  sparkline: number[];
}

export interface ModerationCase {
  id: string;
  subjectType: "confession" | "photo" | "profile" | "message";
  reason: "harassment" | "inappropriate" | "doxxing" | "fake_or_spam";
  reportsCount: number;
  authorMasked: string;
  snippet: string;
  createdAt: string;
  autoHidden: boolean;
  severity: "critical" | "high" | "medium";
}

export interface SecurityEvent {
  id: string;
  action: string;
  actor: string;
  ip: string;
  target: string;
  status: "success" | "warning" | "blocked";
  timestamp: string;
  details: string;
}

export interface RazorpayTransaction {
  id: string;
  orderId: string;
  amount: string;
  plan: string;
  method: string;
  campus: string;
  status: "captured" | "processing" | "refunded";
  timestamp: string;
}

export interface CampusPenetration {
  name: string;
  code: string;
  enrolled: number;
  totalStudents: number;
  penetrationRate: number;
  matchesToday: number;
  growth: string;
}

export const INITIAL_MODERATION_CASES: ModerationCase[] = [
  {
    id: "case_0982",
    subjectType: "confession",
    reason: "doxxing",
    reportsCount: 4,
    authorMasked: "Anonymous Student #418",
    snippet: "Revealing hostel room numbers and phone info on the public wall...",
    createdAt: "4 mins ago",
    autoHidden: true,
    severity: "critical",
  },
  {
    id: "case_0981",
    subjectType: "photo",
    reason: "inappropriate",
    reportsCount: 3,
    authorMasked: "User @k****23",
    snippet: "Flagged by AWS Rekognition Moderation (Explicit Content confidence 89%)",
    createdAt: "12 mins ago",
    autoHidden: true,
    severity: "high",
  },
  {
    id: "case_0979",
    subjectType: "message",
    reason: "harassment",
    reportsCount: 2,
    authorMasked: "User @r****_m",
    snippet: "Reported in Duo Room #D-8120 for persistent hostile language",
    createdAt: "22 mins ago",
    autoHidden: false,
    severity: "medium",
  },
  {
    id: "case_0975",
    subjectType: "profile",
    reason: "fake_or_spam",
    reportsCount: 3,
    authorMasked: "User @d****_99",
    snippet: "Suspected celebrity impersonation without campus domain email match",
    createdAt: "45 mins ago",
    autoHidden: true,
    severity: "medium",
  },
];

export const INITIAL_SECURITY_EVENTS: SecurityEvent[] = [
  {
    id: "sec_8841",
    action: "EMERGENCY_DECRYPTION_AUDIT",
    actor: "ciso_ops@campuscrush.internal",
    ip: "10.0.4.12",
    target: "confession_c9102",
    status: "warning",
    timestamp: "Just now",
    details: "Moderator accessed encrypted author identifier following court order subpoena.",
  },
  {
    id: "sec_8840",
    action: "LIVENESS_SPOOF_REJECTED",
    actor: "system_rekognition",
    ip: "103.21.144.92",
    target: "session_reg_9921",
    status: "blocked",
    timestamp: "2 mins ago",
    details: "Anti-spoof score 0.04 (Printed photo presentation attack detected).",
  },
  {
    id: "sec_8839",
    action: "ADMIN_MFA_AUTHENTICATED",
    actor: "cfo_finance@campuscrush.internal",
    ip: "10.0.1.88",
    target: "admin_portal",
    status: "success",
    timestamp: "7 mins ago",
    details: "TOTP hardware key verified. Session TTL set to 30 mins idle timeout.",
  },
  {
    id: "sec_8838",
    action: "BRUTE_FORCE_RATE_LIMITED",
    actor: "anonymous_gateway",
    ip: "185.220.101.5",
    target: "/v1/auth/email/otp",
    status: "blocked",
    timestamp: "18 mins ago",
    details: "Redis sliding window blocked IP after 5 failed verification attempts in 60s.",
  },
];

export const INITIAL_TRANSACTIONS: RazorpayTransaction[] = [
  {
    id: "pay_Rzp90214",
    orderId: "order_Crush_9918",
    amount: "₹99.00",
    plan: "Campus Crush Pro (Monthly)",
    method: "UPI (Google Pay)",
    campus: "IIT Bombay",
    status: "captured",
    timestamp: "1 min ago",
  },
  {
    id: "pay_Rzp90213",
    orderId: "order_Crush_9917",
    amount: "₹29.00",
    plan: "Weekly Plus Pack",
    method: "UPI (PhonePe)",
    campus: "BITS Pilani",
    status: "captured",
    timestamp: "3 mins ago",
  },
  {
    id: "pay_Rzp90212",
    orderId: "order_Crush_9916",
    amount: "₹99.00",
    plan: "Campus Crush Pro (Monthly)",
    method: "Card (HDFC Visa)",
    campus: "Delhi University",
    status: "captured",
    timestamp: "8 mins ago",
  },
  {
    id: "pay_Rzp90211",
    orderId: "order_Crush_9915",
    amount: "₹29.00",
    plan: "Weekly Plus Pack",
    method: "Paytm UPI",
    campus: "NIT Trichy",
    status: "captured",
    timestamp: "14 mins ago",
  },
];

export const CAMPUS_PENETRATION_DATA: CampusPenetration[] = [
  {
    name: "IIT Bombay",
    code: "IITB",
    enrolled: 4820,
    totalStudents: 12000,
    penetrationRate: 40.1,
    matchesToday: 642,
    growth: "+18.4%",
  },
  {
    name: "BITS Pilani",
    code: "BITS-P",
    enrolled: 3410,
    totalStudents: 8500,
    penetrationRate: 40.1,
    matchesToday: 498,
    growth: "+22.1%",
  },
  {
    name: "Delhi University (North)",
    code: "DU-NC",
    enrolled: 6950,
    totalStudents: 22000,
    penetrationRate: 31.5,
    matchesToday: 914,
    growth: "+27.8%",
  },
  {
    name: "IIT Delhi",
    code: "IITD",
    enrolled: 3120,
    totalStudents: 11000,
    penetrationRate: 28.3,
    matchesToday: 412,
    growth: "+14.6%",
  },
  {
    name: "NIT Trichy",
    code: "NITT",
    enrolled: 2480,
    totalStudents: 7200,
    penetrationRate: 34.4,
    matchesToday: 310,
    growth: "+11.9%",
  },
];

export type SubjectType =
  | 'Assamese'
  | 'English'
  | 'Mathematics'
  | 'General Science'
  | 'Social Science'
  | 'Other Subjects';

export type ClassLevel =
  | 'Class 9'
  | 'Class 10'
  | 'HSLC 2027'
  | string;

export type ThemeAccentPreset = 'crimson' | 'royal' | 'emerald' | 'indigo';

export type MediumType = 'Assamese Medium' | 'English Medium' | 'Both Mediums';

export type ProductCategory = 'Normal' | 'Premium' | 'Budget Friendly';

export type ProductTag =
  | 'Important Questions'
  | 'Previous Year Questions'
  | 'Complete Syllabus'
  | 'Chapter-wise Notes'
  | 'Model Question Papers'
  | 'Revision Notes'
  | 'Practice Sets';

export interface ProductPdfEntry {
  id: string;
  name: string;
  driveUrl: string;
}

export type PYQExamType = 'HSLC' | 'Half Yearly' | 'Pre-Final';

export interface Product {
  id: string;
  title: string;
  slug: string;
  shortDescription: string;
  description: string;
  subject: SubjectType | string;
  classLevel: ClassLevel | string;
  examTarget: string;
  medium: MediumType | string;
  category: ProductCategory;
  tags: string[];
  chapters: string[];
  coverImagePath: string;
  pdfStoragePath?: string;
  pdfFileName?: string;
  driveFileLink?: string; // Google Drive share/view/preview link
  pdfList?: ProductPdfEntry[]; // Multiple Google Drive PDF links under one product
  fileType: string;
  fileSizeBytes?: number;
  fileSizeLabel?: string;
  freeCategory?: string; // e.g. Notes, Important Questions, PYQ, Model Paper, Formula Sheet
  pageCount?: number;
  originalPricePaise: number; // Stored in paise (e.g. 19900 = ₹199)
  sellingPricePaise: number;  // Stored in paise (e.g. 9900 = ₹99, 0 for Free)
  isFree?: boolean;           // True if product is a Free PDF note
  pyqType?: 'HSLC' | 'Half Yearly' | 'Pre-Final' | string; // Type of Previous Year Paper
  pyqYear?: number | string;                               // Year of Question Paper (e.g. 2026, 2025, 2024)
  featured: boolean;
  published: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FreeNote {
  id: string;
  title: string;
  slug: string;
  shortDescription?: string;
  description?: string;
  subject: string;
  chapterTopic?: string;
  chapters?: string[];
  classLevel: string;
  examTarget?: string;
  medium: string;
  coverImagePath: string;
  driveFileLink: string;
  fileType: string;
  fileSizeBytes?: number;
  fileSizeLabel?: string;
  freeCategory?: string;
  pageCount?: number;
  pdfFileName?: string;
  isFree: true;
  featured?: boolean;
  published: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  phoneNumber: string;
  role?: 'student' | 'admin';
  createdAt?: string;
  updatedAt?: string;
  status?: 'active' | 'suspended' | 'blocked';
  isVerified?: boolean;
  emailVerified?: boolean;
  verifiedAt?: string | null;
  verifiedBy?: string | null;
  suspendedAt?: string | null;
  suspendedBy?: string | null;
  suspendedReason?: string | null;
  blockedAt?: string | null;
  blockedBy?: string | null;
  blockedReason?: string | null;
  restoredAt?: string | null;
  restoredBy?: string | null;
  lastLoginAt?: string;
  // Admin-created account & first-login security flags (never stores password)
  mustChangePassword?: boolean;
  createdByAdmin?: boolean;
  createdByAdminEmail?: string;
  passwordChangedAt?: string;
}

export type OrderStatus = 'pending' | 'paid' | 'failed' | 'refunded' | 'manually_approved';

export interface Order {
  id: string;
  uid: string;
  studentName: string;
  studentEmail: string;
  studentPhone: string;
  productId: string;
  productTitleSnapshot: string;
  amountPaise: number;
  currency: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  razorpaySignature?: string;
  status: OrderStatus;
  createdAt: string;
  updatedAt?: string;
  verifiedAt?: string;
  failedAt?: string;
  refundStatus?: string;
  failureReason?: string;
  isArchived?: boolean;
  archivedAt?: string;
  archiveReason?: string;
  lastVerifiedWithRazorpayAt?: string;
  razorpayStatusSnapshot?: string;
  // Manual Payment Approval audit fields
  approvedByAdminEmail?: string;
  approvedByAdminUid?: string;
  approvedByRole?: 'super_admin' | 'staff_admin';
  paymentReference?: string;
  approvedAt?: string;
  approvalRemark?: string;
  approvalMethod?: 'razorpay_automatic' | 'admin_manual';
}

export interface ReconcileAndCleanupResult {
  totalPendingExamined: number;
  recoveredPaidCount: number;
  markedFailedCount: number;
  skippedUncertainCount: number;
  archivedFailedCount: number;
  details: string[];
}

export interface Purchase {
  id: string;
  uid: string;
  productId: string;
  orderId: string;
  razorpayOrderId?: string;
  razorpayPaymentId?: string;
  paymentStatus?: 'PAID' | 'PENDING' | 'FAILED';
  productTitle: string;
  coverImagePath: string;
  driveFileLink?: string;
  pdfStoragePath?: string;
  pdfList?: ProductPdfEntry[];
  entitlementStatus: 'active' | 'revoked';
  purchasedAt: string;
  createdAt: string;
  // Audit fields
  approvalMethod?: 'razorpay_automatic' | 'admin_manual';
  approvedByAdminUid?: string;
  approvedByAdminEmail?: string;
  approvedByRole?: 'super_admin' | 'staff_admin';
  amountPaise?: number;
  paymentReference?: string;
  approvedAt?: string;
  approvalRemark?: string;
  revokedAt?: string;
  revokedBy?: string;
  revokeReason?: string;
}

export interface PromotionalBanner {
  enabled: boolean;
  title: string;
  subtitle: string;
  badgeText?: string;
  imageUrl?: string;
  ctaText?: string;
  destinationUrl?: string;
}

export interface SocialLinks {
  whatsapp?: string;
  whatsappEnabled?: boolean;
  telegram?: string;
  telegramEnabled?: boolean;
  youtube?: string;
  youtubeEnabled?: boolean;
  instagram?: string;
  instagramEnabled?: boolean;
  website?: string;
  websiteEnabled?: boolean;
  email?: string;
  emailEnabled?: boolean;
  supportPhone?: string;
  supportPhoneEnabled?: boolean;
}

export interface AppLogoSettings {
  imageUrl?: string;
  text?: string;
  highlightText?: string;
  subtitle?: string;
  iconPreset?: 'graduation' | 'book' | 'sparkles' | 'award' | 'school';
  showImageOnly?: boolean;
}

export interface CountdownSettings {
  mode: 'manual' | 'auto';
  daysLeft: number;
  targetDate: string;
  label?: string;
}

export interface AppPublicSettings {
  logo?: AppLogoSettings;
  banner: PromotionalBanner;
  social: SocialLinks;
  countdown?: CountdownSettings;
  examYear?: string;
  examBoardLabel?: string;
  themePreset?: ThemeAccentPreset;
  announcement?: string;
  brandTagline?: string;
  youtubeChannelId?: string;
  updatedAt?: string;
}

export type HomepageMediaContentType = 'youtube' | 'google_drive';

export interface HomepageMediaItem {
  id: string;
  title: string;
  contentType: HomepageMediaContentType;
  contentUrl: string;
  videoId?: string;
  thumbnailUrl: string;
  publishedAt?: string;
  displayOrder: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface YouTubeFeedVideo {
  videoId: string;
  title: string;
  contentUrl: string;
  thumbnailUrl: string;
  publishedAt: string;
}

export interface HomepageCarouselSlide {
  id: string;
  title: string;
  contentType: HomepageMediaContentType;
  contentUrl: string;
  videoId?: string;
  thumbnailUrl: string;
  publishedAt?: string;
  displayOrder: number;
  source: 'auto_youtube' | 'manual_admin';
  driveKind?: 'pdf' | 'video' | 'document' | 'file';
}

export type AppUserRole = 'super_admin' | 'staff_admin' | 'student';

export interface StaffAccount {
  uid: string;
  displayName: string;
  email: string;
  phoneNumber?: string;
  role: 'staff_admin';
  active: boolean;
  mustChangePassword?: boolean;
  createdByUid?: string;
  createdByEmail?: string;
  passwordChangedAt?: string;
  removedAt?: string;
  removedBy?: string;
  createdAt: string;
  updatedAt: string;
}

export type StaffActivityAction =
  | 'student_created'
  | 'manual_purchase_granted'
  | 'manual_purchase_revoked'
  | 'whatsapp_shared';

export interface StaffActivityLog {
  id: string;
  staffUid: string;
  staffEmail: string;
  staffName?: string;
  action: StaffActivityAction;
  studentUid?: string;
  studentEmail?: string;
  studentName?: string;
  productIds?: string[];
  productTitles?: string[];
  amountPaise?: number;
  paymentReference?: string;
  remark?: string;
  createdAt: string;
}

export interface DailySalesPoint {
  dateKey: string;
  label: string;
  count: number;
  amountPaise: number;
  amountRupees: number;
}

export interface StaffSalesSummary {
  totalOrders14d: number;
  totalRevenuePaise14d: number;
  totalRevenueRupees14d: number;
  todayOrders: number;
  todayRevenueRupees: number;
  allTimeOrders: number;
  allTimeRevenueRupees: number;
  dailyBreakdown: DailySalesPoint[];
}


